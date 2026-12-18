use serde_json::Value;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Command, Output};
use std::time::{SystemTime, UNIX_EPOCH};

struct Fixture(PathBuf);

impl Fixture {
    fn new() -> Self {
        let timestamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let path =
            std::env::temp_dir().join(format!("gitguild-test-{}-{timestamp}", std::process::id()));
        fs::create_dir(&path).unwrap();
        Self(path)
    }
}

impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn audit(target: &Path, output: &Path) -> Output {
    Command::new(env!("CARGO_BIN_EXE_gitguild-cli"))
        .args(["audit", "--repo-id", "fixture/office", "--path"])
        .arg(target)
        .arg("--output-dir")
        .arg(output)
        .output()
        .unwrap()
}

#[test]
fn local_audit_publishes_complete_v2_runs_with_redacted_evidence() {
    let fixture = Fixture::new();
    let target = fixture.0.join("source");
    let output = fixture.0.join("runs");
    fs::create_dir_all(target.join(".github/workflows")).unwrap();
    fs::write(
        target.join(".github/workflows/fixture.yml"),
        "name: Fixture\n",
    )
    .unwrap();
    let marker = "-----BEGIN PRIVATE KEY-----";
    fs::write(
        target.join("main.rs"),
        format!("fn main() {{}}\n// Synthetic marker {marker}\n"),
    )
    .unwrap();

    let invalid_output = target.join("private-runs");
    assert!(!audit(&target, &invalid_output).status.success());
    assert!(!invalid_output.exists());

    for _ in 0..2 {
        let run = audit(&target, &output);
        assert!(
            run.status.success(),
            "{}",
            String::from_utf8_lossy(&run.stderr)
        );
    }

    let runs = fs::read_dir(output)
        .unwrap()
        .collect::<Result<Vec<_>, _>>()
        .unwrap();
    assert_eq!(runs.len(), 2);
    for run in runs {
        let run_dir = run.path();
        let replay = fs::read_to_string(run_dir.join("events.jsonl")).unwrap();
        let state = fs::read_to_string(run_dir.join("analysis_state.json")).unwrap();
        let markdown = fs::read_to_string(run_dir.join("MISSION_CHALLENGE.md")).unwrap();
        for artifact in [&replay, &state, &markdown] {
            assert!(!artifact.contains(marker));
        }

        let events: Vec<Value> = replay
            .lines()
            .map(|line| serde_json::from_str(line).unwrap())
            .collect();
        assert_eq!(events.len(), 10);
        let state: Value = serde_json::from_str(&state).unwrap();
        for (index, agent) in [
            "profiler",
            "security_sentry",
            "market_hunter",
            "gap_analyst",
            "mission_architect",
        ]
        .iter()
        .enumerate()
        {
            let working = &events[index * 2];
            let success = &events[index * 2 + 1];
            for event in [working, success] {
                assert_eq!(event["agent_id"], *agent);
                assert_eq!(event["desk_id"], index + 1);
                assert_eq!(event["run_id"], state["run_id"]);
                assert_eq!(event["repo"], "fixture/office");
            }
            assert_eq!(working["status"], "WORKING");
            assert_eq!(success["status"], "SUCCESS");
        }
        assert_eq!(events[1]["payload"]["total_nloc"], 1);
        assert_eq!(events[1]["payload"]["has_ci"], true);
        assert!(events[1]["payload"]["stack"].is_array());
        assert_eq!(events[3]["payload"]["total_findings"], 1);
        assert_eq!(events[3]["payload"]["findings"][0]["masked"], "[REDACTED]");
        assert_eq!(events[5]["payload"]["sample_size"], 8);
        assert_eq!(events[7]["payload"]["priority"], "security");
        assert_eq!(events[9]["payload"]["markdown"], markdown);
        assert_eq!(state["mission"], events[9]["payload"]);
    }
}
