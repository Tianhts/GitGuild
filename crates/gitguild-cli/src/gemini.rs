use crate::publish;
use gitguild_core::pipeline::PipelineExecutionResult;
use gitguild_core::schema::{AgentId, Status};
use serde_json::Value;
use std::io::Write;
use std::path::Path;
use std::process::{Command, Stdio};

const FALLBACK: &str = "Adapter Gemini lokal tidak tersedia. Hasil aturan audit tetap tersedia.";

enum Explanation {
    Gemini(String),
    Template(String),
}

pub fn enrich(result: &mut PipelineExecutionResult, env_file: &Path) -> String {
    let explanation = request_explanation(result, env_file)
        .unwrap_or_else(|| Explanation::Template(FALLBACK.into()));
    let Some(event) = result
        .events
        .iter_mut()
        .find(|event| event.agent_id == AgentId::GapAnalyst && event.status == Status::Success)
    else {
        return FALLBACK.into();
    };

    match explanation {
        Explanation::Gemini(answer) => {
            event.payload["generation_mode"] = "gemini".into();
            event.payload["ai_explanation"] = answer.into();
            "Ringkasan Gemini tersedia pada hasil Gap Analyst.".into()
        }
        Explanation::Template(reason) => {
            event.payload["fallback_reason"] = reason.clone().into();
            reason
        }
    }
}

fn request_explanation(result: &PipelineExecutionResult, env_file: &Path) -> Option<Explanation> {
    let replay = publish::replay_bytes(result).ok()?;
    let script =
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../tools/local-audit/gemini-cli.js");
    let mut child = Command::new("node")
        .args([script.as_os_str(), env_file.as_os_str()])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .ok()?;

    let sent = child
        .stdin
        .take()
        .is_some_and(|mut input| input.write_all(&replay).is_ok());
    let output = child.wait_with_output().ok()?;
    if !sent || !output.status.success() || output.stdout.len() > 4096 {
        return None;
    }

    let reply: Value = serde_json::from_slice(&output.stdout).ok()?;
    match reply["generation_mode"].as_str()? {
        "gemini" => Some(Explanation::Gemini(
            reply["ai_explanation"].as_str()?.to_owned(),
        )),
        "template" => Some(Explanation::Template(
            reply["fallback_reason"].as_str()?.to_owned(),
        )),
        _ => None,
    }
}
