use crate::market::{MarketMatchReport, MarketRadar};
use crate::mission::{MissionArchitect, MissionBlueprint};
use crate::profiler::{CodeProfiler, ProfilerMetrics, StackEvidence};
use crate::schema::{AgentEvent, AgentId, Stage, Status};
use crate::sentry::{SecuritySentry, SentryReport};
use crate::synthesis::{GapAnalyst, GapSynthesis};
use serde_json::json;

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

    /// Menjalankan seluruh 5 meja kerja secara deterministik dan mengumpulkan 10 baris event
    pub fn execute(
        &self,
        run_id: &str,
        repo: &str,
        scanned_files: &[(String, String)], // (relative_path, content)
        has_ci: bool,
        has_tests: bool,
        has_gitignore: bool,
        has_license: bool,
    ) -> PipelineExecutionResult {
        let mut events = Vec::new();

        // ----------------------------------------------------
        // MEJA 1: THE PROFILER
        // ----------------------------------------------------
        let mut total_nloc = 0;
        let mut complexities = Vec::new();
        let mut manifest_files: Vec<String> = Vec::new();
        let mut detected_frameworks: Vec<String> = Vec::new();

        for (path, content) in scanned_files {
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
            total_files_analyzed: scanned_files.len(),
            total_nloc,
            avg_ccn: (avg_ccn * 10.0).round() / 10.0,
            p90_ccn: (p90_ccn * 10.0).round() / 10.0,
            max_ccn,
            high_ccn_count,
            has_ci,
            has_tests,
            stack: StackEvidence {
                primary_language: primary_lang.clone(),
                detected_frameworks: detected_frameworks.clone(),
                manifest_files,
            },
        };

        events.push(AgentEvent::new(
            run_id.into(), repo.into(), "evt-01".into(), 100, AgentId::Profiler, 1,
            Stage::StaticAudit, Status::Working,
            format!("Membedah {} berkas sumber kode...", scanned_files.len()),
            json!({}),
        ));
        events.push(AgentEvent::new(
            run_id.into(), repo.into(), "evt-02".into(), 220, AgentId::Profiler, 1,
            Stage::StaticAudit, Status::Success,
            format!("{} NLOC (p90 CCN: {:.1}) | CI: {} | Test: {}",
                profiler_metrics.total_nloc, profiler_metrics.p90_ccn,
                if has_ci { "Ada ✓" } else { "Nol ✗" },
                if has_tests { "Ada ✓" } else { "Nol ✗" }
            ),
            json!(profiler_metrics),
        ));

        // ----------------------------------------------------
        // MEJA 2: SECURITY SENTRY
        // ----------------------------------------------------
        let sentry = SecuritySentry::default();
        let mut findings = Vec::new();
        for (path, content) in scanned_files {
            findings.extend(sentry.scan_file_content(path, content));
        }

        let sentry_report = SentryReport {
            total_findings: findings.len(),
            has_gitignore,
            has_license,
            history_scanned: false,
            findings: findings.into_iter().take(10).collect(),
        };

        events.push(AgentEvent::new(
            run_id.into(), repo.into(), "evt-03".into(), 120, AgentId::SecuritySentry, 2,
            Stage::SecurityScan, Status::Working,
            "Memindai potensi kebocoran credential & audit lisensi...".into(),
            json!({}),
        ));
        events.push(AgentEvent::new(
            run_id.into(), repo.into(), "evt-04".into(), 180, AgentId::SecuritySentry, 2,
            Stage::SecurityScan, Status::Success,
            format!(".gitignore: {} | Lisensi: {} | Credential: {}",
                if has_gitignore { "Ada" } else { "Nol" },
                if has_license { "Ada" } else { "Nol" },
                if sentry_report.total_findings == 0 { "Aman ✓" } else { "Ada Temuan!" }
            ),
            json!(sentry_report),
        ));

        // ----------------------------------------------------
        // MEJA 3: MARKET RADAR
        // ----------------------------------------------------
        let market_report = self.market_radar.evaluate(&primary_lang, &detected_frameworks);

        events.push(AgentEvent::new(
            run_id.into(), repo.into(), "evt-05".into(), 150, AgentId::MarketRadar, 3,
            Stage::MarketMatch, Status::Working,
            format!("Mencocokkan dependensi ke standar lowongan {}...", market_report.target_role),
            json!({}),
        ));
        events.push(AgentEvent::new(
            run_id.into(), repo.into(), "evt-06".into(), 210, AgentId::MarketRadar, 3,
            Stage::MarketMatch, Status::Success,
            format!("Kesesuaian pasar: {:.0}% | Celah: {}",
                market_report.match_percentage,
                if market_report.missing_critical_skills.is_empty() { "Nol ✓".into() } else { market_report.missing_critical_skills.join(", ") }
            ),
            json!(market_report),
        ));

        // ----------------------------------------------------
        // MEJA 4: GAP ANALYST
        // ----------------------------------------------------
        let synthesis = self.gap_analyst.analyze(&profiler_metrics, &sentry_report, &market_report);

        events.push(AgentEvent::new(
            run_id.into(), repo.into(), "evt-07".into(), 180, AgentId::GapAnalyst, 4,
            Stage::Synthesis, Status::Working,
            "Mensintesis kesenjangan bukti empiris vs target industri...".into(),
            json!({}),
        ));
        events.push(AgentEvent::new(
            run_id.into(), repo.into(), "evt-08".into(), 250, AgentId::GapAnalyst, 4,
            Stage::Synthesis, Status::Success,
            format!("Prioritas utama: {:?} ({} celah teridentifikasi)", synthesis.primary_priority, synthesis.rule_based_gaps.len()),
            json!(synthesis),
        ));

        // ----------------------------------------------------
        // MEJA 5: MISSION ARCHITECT
        // ----------------------------------------------------
        let mission = self.mission_architect.design_mission(repo, &synthesis);

        events.push(AgentEvent::new(
            run_id.into(), repo.into(), "evt-09".into(), 140, AgentId::MissionArchitect, 5,
            Stage::MissionGen, Status::Working,
            "Menyusun cetak biru MISSION_CHALLENGE.md...".into(),
            json!({}),
        ));
        events.push(AgentEvent::new(
            run_id.into(), repo.into(), "evt-10".into(), 280, AgentId::MissionArchitect, 5,
            Stage::MissionGen, Status::Success,
            format!("Misi siap: {} ({} langkah)", mission.title, mission.steps.len()),
            json!(mission),
        ));

        let mission_md = mission.generated_markdown.clone();

        PipelineExecutionResult {
            events,
            mission_markdown: mission_md,
            profiler_metrics,
            sentry_report,
            market_report,
            synthesis,
            mission,
        }
    }
}