use crate::market::{MarketMatchReport, MarketRadar};
use crate::mission::{MissionArchitect, MissionBlueprint};
use crate::profiler::{CodeProfiler, ProfilerMetrics, StackEvidence};
use crate::schema::{AgentEvent, AgentId, Stage, Status};
use crate::sentry::{SecuritySentry, SentryReport};
use crate::synthesis::{GapAnalyst, GapSynthesis};
use serde_json::json;
use std::time::{SystemTime, UNIX_EPOCH};

pub struct AuditContext<'a> {
    pub run_id: &'a str,
    pub repo: &'a str,
    pub scanned_files: &'a [(String, String)],
    pub has_ci: bool,
    pub has_tests: bool,
    pub has_gitignore: bool,
    pub has_license: bool,
}

struct EventEmitter<'a> {
    run_id: &'a str,
    repo: &'a str,
    events: Vec<AgentEvent<serde_json::Value>>,
}

impl<'a> EventEmitter<'a> {
    fn new(run_id: &'a str, repo: &'a str) -> Self {
        Self {
            run_id,
            repo,
            events: Vec::with_capacity(10),
        }
    }

    fn emit(
        &mut self,
        agent_id: AgentId,
        stage: Stage,
        status: Status,
        duration_ms: u64,
        bubble_text: String,
        payload: serde_json::Value,
    ) {
        let seq = self.events.len() + 1;
        let ts = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs() as i64;
        let desk_id = agent_id.desk_id();

        self.events.push(AgentEvent {
            schema_version: "2.0".to_string(),
            run_id: self.run_id.to_string(),
            repo: self.repo.to_string(),
            event_id: format!("evt-{:02}", seq),
            ts,
            duration_ms,
            agent_id,
            desk_id,
            stage,
            status,
            bubble_text,
            payload,
        });
    }
}

pub struct PipelineExecutionResult {
    pub events: Vec<AgentEvent<serde_json::Value>>,
    pub mission_markdown: String,
    pub profiler_metrics: ProfilerMetrics,
    pub sentry_report: SentryReport,
    pub market_report: MarketMatchReport,
    pub synthesis: GapSynthesis,
    pub mission: MissionBlueprint,
}

pub struct AuditPipeline {
    market_radar: MarketRadar,
    gap_analyst: GapAnalyst,
    mission_architect: MissionArchitect,
}

impl AuditPipeline {
    pub fn new(snapshot_json: &str) -> Result<Self, String> {
        let market_radar = MarketRadar::new_from_json(snapshot_json)?;
        Ok(Self {
            market_radar,
            gap_analyst: GapAnalyst::new(),
            mission_architect: MissionArchitect::new(),
        })
    }

    pub fn execute(&self, ctx: &AuditContext<'_>) -> PipelineExecutionResult {
        let mut emitter = EventEmitter::new(ctx.run_id, ctx.repo);

        let mut total_nloc = 0;
        let mut complexities = Vec::new();
        let mut manifest_files: Vec<String> = Vec::new();
        let mut detected_frameworks: Vec<String> = Vec::new();

        for (path, content) in ctx.scanned_files {
            if path == "Cargo.toml" { manifest_files.push("Cargo.toml".into()); detected_frameworks.push("Rust".into()); }
            if path == "package.json" { manifest_files.push("package.json".into()); detected_frameworks.push("Node.js".into()); }
            if path == "requirements.txt" { manifest_files.push("requirements.txt".into()); detected_frameworks.push("Python".into()); }
            if path == "go.mod" { manifest_files.push("go.mod".into()); detected_frameworks.push("Go".into()); }

            total_nloc += CodeProfiler::count_nloc(content);
            complexities.extend(CodeProfiler::analyze_complexity(content));
        }

        let p90_ccn = CodeProfiler::calculate_p90(complexities.clone());
        let max_ccn = complexities.iter().copied().max().unwrap_or(1);
        let high_ccn_count = complexities.iter().filter(|&&c| c > 15).count();
        let avg_ccn = if !complexities.is_empty() {
            complexities.iter().sum::<usize>() as f64 / complexities.len() as f64
        } else {
            1.0
        };

        let primary_lang = detected_frameworks.first().cloned().unwrap_or_else(|| "Rust".into());

        let profiler_metrics = ProfilerMetrics {
            total_files_analyzed: ctx.scanned_files.len(),
            total_nloc,
            avg_ccn: (avg_ccn * 10.0).round() / 10.0,
            p90_ccn: (p90_ccn * 10.0).round() / 10.0,
            max_ccn,
            high_ccn_count,
            has_ci: ctx.has_ci,
            has_tests: ctx.has_tests,
            stack: StackEvidence {
                primary_language: primary_lang.clone(),
                detected_frameworks: detected_frameworks.clone(),
                manifest_files,
            },
        };

        // MEJA 1
        emitter.emit(
            AgentId::Profiler, Stage::StaticAudit, Status::Working, 100,
            format!("Membedah {} berkas sumber kode...", ctx.scanned_files.len()),
            json!({}),
        );
        emitter.emit(
            AgentId::Profiler, Stage::StaticAudit, Status::Success, 220,
            format!("{} NLOC (p90 CCN: {:.1}) | CI: {} | Test: {}",
                profiler_metrics.total_nloc, profiler_metrics.p90_ccn,
                if ctx.has_ci { "Ada ✓" } else { "Nol ✗" },
                if ctx.has_tests { "Ada ✓" } else { "Nol ✗" }
            ),
            json!(profiler_metrics),
        );

        // MEJA 2
        let sentry = SecuritySentry::default();
        let mut findings = Vec::new();
        for (path, content) in ctx.scanned_files {
            findings.extend(sentry.scan_file_content(path, content));
        }

        let sentry_report = SentryReport {
            total_findings: findings.len(),
            has_gitignore: ctx.has_gitignore,
            has_license: ctx.has_license,
            history_scanned: false,
            findings: findings.into_iter().take(10).collect(),
        };

        emitter.emit(
            AgentId::SecuritySentry, Stage::SecurityScan, Status::Working, 120,
            "Memindai potensi kebocoran credential & audit lisensi...".into(),
            json!({}),
        );
        emitter.emit(
            AgentId::SecuritySentry, Stage::SecurityScan, Status::Success, 180,
            format!(".gitignore: {} | Lisensi: {} | Credential: {}",
                if ctx.has_gitignore { "Ada" } else { "Nol" },
                if ctx.has_license { "Ada" } else { "Nol" },
                if sentry_report.total_findings == 0 { "Aman ✓" } else { "Ada Temuan!" }
            ),
            json!(sentry_report),
        );

        // MEJA 3
        let market_report = self.market_radar.evaluate(&primary_lang, &detected_frameworks);
        emitter.emit(
            AgentId::MarketRadar, Stage::MarketMatch, Status::Working, 150,
            format!("Mencocokkan dependensi ke standar lowongan {}...", market_report.target_role),
            json!({}),
        );
        emitter.emit(
            AgentId::MarketRadar, Stage::MarketMatch, Status::Success, 210,
            format!("Kesesuaian pasar: {:.0}% | Celah: {}",
                market_report.match_percentage,
                if market_report.missing_critical_skills.is_empty() { "Nol ✓".into() } else { market_report.missing_critical_skills.join(", ") }
            ),
            json!(market_report),
        );

        // MEJA 4
        let synthesis = self.gap_analyst.analyze(&profiler_metrics, &sentry_report, &market_report);
        emitter.emit(
            AgentId::GapAnalyst, Stage::Synthesis, Status::Working, 180,
            "Mensintesis kesenjangan bukti empiris vs target industri...".into(),
            json!({}),
        );
        emitter.emit(
            AgentId::GapAnalyst, Stage::Synthesis, Status::Success, 250,
            format!("Prioritas utama: {:?} ({} celah teridentifikasi)", synthesis.primary_priority, synthesis.rule_based_gaps.len()),
            json!(synthesis),
        );

        // MEJA 5
        let mission = self.mission_architect.design_mission(ctx.repo, &synthesis);
        emitter.emit(
            AgentId::MissionArchitect, Stage::MissionGen, Status::Working, 140,
            "Menyusun cetak biru MISSION_CHALLENGE.md...".into(),
            json!({}),
        );
        emitter.emit(
            AgentId::MissionArchitect, Stage::MissionGen, Status::Success, 280,
            format!("Misi siap: {} ({} langkah)", mission.title, mission.steps.len()),
            json!(mission),
        );

        let mission_md = mission.generated_markdown.clone();

        PipelineExecutionResult {
            events: emitter.events,
            mission_markdown: mission_md,
            profiler_metrics,
            sentry_report,
            market_report,
            synthesis,
            mission,
        }
    }
}