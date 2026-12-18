use crate::market::{MarketMatchReport, MarketRadar};
use crate::mission::{MissionArchitect, MissionBlueprint};
use crate::profiler::{CodeProfiler, ProfilerMetrics};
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
    pub skipped_files: usize,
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
            event_id: format!("{}:{seq}", self.run_id),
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

        emitter.emit(
            AgentId::Profiler,
            Stage::StaticAudit,
            Status::Working,
            100,
            "Menghitung metrik pada berkas sumber yang terbaca...".into(),
            json!({}),
        );
        let profiler_metrics = CodeProfiler::profile(ctx.scanned_files, ctx.has_ci, ctx.has_tests);
        emitter.emit(
            AgentId::Profiler,
            Stage::StaticAudit,
            Status::Success,
            220,
            format!(
                "{} NLOC dari {} file sumber",
                profiler_metrics.total_nloc, profiler_metrics.total_files_analyzed
            ),
            json!(profiler_metrics),
        );

        emitter.emit(
            AgentId::SecuritySentry,
            Stage::SecurityScan,
            Status::Working,
            120,
            "Memindai pola credential pada file yang terbaca...".into(),
            json!({}),
        );
        let sentry_report = SecuritySentry::default().report(
            ctx.scanned_files,
            ctx.has_gitignore,
            ctx.has_license,
            ctx.skipped_files,
        );
        emitter.emit(
            AgentId::SecuritySentry,
            Stage::SecurityScan,
            Status::Success,
            180,
            format!(
                "{} temuan pola credential dalam cakupan audit",
                sentry_report.total_findings
            ),
            json!(sentry_report),
        );

        emitter.emit(
            AgentId::MarketRadar,
            Stage::MarketMatch,
            Status::Working,
            150,
            "Mencocokkan bukti stack dengan snapshot lokal...".into(),
            json!({}),
        );
        let stack = &profiler_metrics.stack;
        let market_report = self
            .market_radar
            .evaluate(&stack.primary_language, &stack.detected_frameworks);
        emitter.emit(
            AgentId::MarketRadar,
            Stage::MarketMatch,
            Status::Success,
            210,
            format!(
                "{} bukti teknologi cocok dengan snapshot {} deskripsi",
                market_report.detected_in_code.len(),
                market_report.sample_size
            ),
            json!(market_report),
        );

        emitter.emit(
            AgentId::GapAnalyst,
            Stage::Synthesis,
            Status::Working,
            180,
            "Menentukan prioritas dari bukti audit dan snapshot...".into(),
            json!({}),
        );
        let synthesis = self
            .gap_analyst
            .analyze(&profiler_metrics, &sentry_report, &market_report);
        emitter.emit(
            AgentId::GapAnalyst,
            Stage::Synthesis,
            Status::Success,
            250,
            format!(
                "Prioritas utama: {:?} ({} celah teridentifikasi)",
                synthesis.primary_priority,
                synthesis.rule_based_gaps.len()
            ),
            json!(synthesis),
        );

        emitter.emit(
            AgentId::MissionArchitect,
            Stage::MissionGen,
            Status::Working,
            140,
            "Menyusun cetak biru MISSION_CHALLENGE.md...".into(),
            json!({}),
        );
        let mut mission =
            self.mission_architect
                .design_mission(ctx.repo, &synthesis, ctx.scanned_files);
        mission
            .generated_markdown
            .push_str(&format!("\n\nRun audit `{}`\n", ctx.run_id));
        emitter.emit(
            AgentId::MissionArchitect,
            Stage::MissionGen,
            Status::Success,
            280,
            format!(
                "Misi siap: {} ({} langkah)",
                mission.title,
                mission.steps.len()
            ),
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
