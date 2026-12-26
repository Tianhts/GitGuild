use gitguild_core::mission::MISSION_FILENAME;
use gitguild_core::pipeline::{AuditContext, PipelineExecutionResult};
use gitguild_core::schema::{AgentId, Status};
use serde_json::json;
use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

const MAX_REPLAY_BYTES: usize = 1024 * 1024;

pub fn new_run_id() -> String {
    let time = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default();
    format!("run-{}-{}", time.as_nanos(), std::process::id())
}

pub fn destination(path: &Path, target: &Path) -> io::Result<PathBuf> {
    let destination = resolve(path)?;
    let workspace = Path::new(env!("CARGO_MANIFEST_DIR"));
    let public = resolve(&workspace.join("../../public")).ok();
    if destination.starts_with(target)
        || public.is_some_and(|public| destination.starts_with(public))
    {
        return Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            "Direktori output harus di luar target audit dan public/",
        ));
    }
    Ok(destination)
}

fn resolve(path: &Path) -> io::Result<PathBuf> {
    let mut missing = Vec::new();
    let mut ancestor = path;
    let mut resolved = loop {
        match fs::canonicalize(ancestor) {
            Ok(found) => break found,
            Err(error) if error.kind() == io::ErrorKind::NotFound => {
                let Some(name) = ancestor.file_name() else {
                    return Err(error);
                };
                missing.push(name);
                let Some(parent) = ancestor.parent() else {
                    return Err(error);
                };
                ancestor = parent;
            }
            Err(error) => return Err(error),
        }
    };
    resolved.extend(missing.into_iter().rev());
    Ok(resolved)
}

pub fn replay_bytes(result: &PipelineExecutionResult) -> io::Result<Vec<u8>> {
    let mut replay = Vec::new();
    for event in &result.events {
        serde_json::to_writer(&mut replay, event)?;
        replay.write_all(b"\n")?;
    }
    if replay.len() > MAX_REPLAY_BYTES {
        return Err(io::Error::new(
            io::ErrorKind::InvalidData,
            "Ukuran replay melebihi batas impor browser 1 MiB",
        ));
    }
    Ok(replay)
}

pub fn write_run(
    destination: &Path,
    ctx: &AuditContext<'_>,
    result: &PipelineExecutionResult,
) -> io::Result<()> {
    let replay = replay_bytes(result)?;

    fs::create_dir_all(destination)?;
    let staging = destination.join(format!(".{}-tmp", ctx.run_id));
    let published = destination.join(ctx.run_id);
    fs::create_dir(&staging)?;

    let write_artifacts = || -> io::Result<()> {
        let synthesis = result
            .events
            .iter()
            .find(|event| event.agent_id == AgentId::GapAnalyst && event.status == Status::Success)
            .map(|event| event.payload.clone())
            .unwrap_or_else(|| json!(result.synthesis));
        let state = json!({
            "schema_version": "2.0",
            "run_id": ctx.run_id,
            "repo": ctx.repo,
            "metrics": result.profiler_metrics,
            "stack": result.profiler_metrics.stack.detected_frameworks,
            "security": result.sentry_report,
            "market": result.market_report,
            "synthesis": synthesis,
            "mission": result.mission,
        });
        fs::write(staging.join("events.jsonl"), &replay)?;
        fs::write(
            staging.join("analysis_state.json"),
            serde_json::to_vec_pretty(&state)?,
        )?;
        fs::write(staging.join(MISSION_FILENAME), &result.mission_markdown)?;
        if published.exists() {
            return Err(io::Error::new(
                io::ErrorKind::AlreadyExists,
                "Direktori run sudah ada",
            ));
        }
        fs::rename(&staging, &published)
    };

    if let Err(error) = write_artifacts() {
        let _ = fs::remove_dir_all(&staging);
        return Err(error);
    }
    Ok(())
}
