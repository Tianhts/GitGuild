use crate::market::{MarketMatchReport, SnapshotKind};
use crate::profiler::ProfilerMetrics;
use crate::schema::Priority;
use crate::sentry::SentryReport;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
pub struct GapSynthesis {
    #[serde(rename = "priority", alias = "primary_priority")]
    pub primary_priority: Priority,
    #[serde(rename = "strengths", alias = "rule_based_strengths")]
    pub rule_based_strengths: Vec<String>,
    #[serde(rename = "observed_gaps", alias = "rule_based_gaps")]
    pub rule_based_gaps: Vec<String>,
    #[serde(rename = "actionable_mission", alias = "summary_narrative")]
    pub summary_narrative: String,
    pub generation_mode: String,
}

#[derive(Default)]
pub struct GapAnalyst;

impl GapAnalyst {
    pub fn new() -> Self {
        Self
    }

    pub fn analyze(
        &self,
        profiler: &ProfilerMetrics,
        sentry: &SentryReport,
        market: &MarketMatchReport,
    ) -> GapSynthesis {
        let mut strengths = Vec::new();
        let mut gaps = Vec::new();
        let has_findings = sentry.total_findings > 0;
        let has_source_evidence = sentry.scanned && profiler.total_files_analyzed > 0;
        let has_complex_functions = profiler.high_ccn_count > 0;
        let has_market_gaps = has_source_evidence
            && market.snapshot_kind == Some(SnapshotKind::Curated)
            && market.sample_size > 0
            && !market.missing_market_skills.is_empty();

        if has_findings {
            gaps.push(format!(
                "Ada {} pola atau file sensitif yang perlu ditinjau dalam cakupan audit.",
                sentry.total_findings
            ));
        }

        if sentry.has_gitignore {
            strengths.push("Berkas `.gitignore` ditemukan di root audit.".to_owned());
        } else if has_source_evidence {
            gaps.push("Berkas `.gitignore` belum ditemukan di root audit.".to_owned());
        }

        if has_source_evidence {
            if sentry.skipped_files > 0 {
                gaps.push("Sebagian file terlewati. Tinjau cakupan sebelum menindaklanjuti bukti yang belum ditemukan.".to_owned());
            }

            if profiler.has_tests {
                strengths.push("Nama berkas sumber mengindikasikan adanya pengujian.".to_owned());
            } else {
                gaps.push("Bukti berkas pengujian belum ditemukan dalam cakupan audit.".to_owned());
            }

            if has_complex_functions {
                gaps.push(format!(
                    "Estimasi menemukan {} fungsi dengan CCN di atas 15.",
                    profiler.high_ccn_count
                ));
            }

            if profiler.has_ci {
                strengths.push("Berkas konfigurasi CI ditemukan.".to_owned());
            } else {
                gaps.push("Berkas konfigurasi CI belum ditemukan dalam cakupan audit.".to_owned());
            }
        } else {
            gaps.push("Audit tidak memperoleh berkas sumber yang dapat dianalisis.".to_owned());
        }

        if has_market_gaps {
            gaps.push(format!(
                "Bukti untuk {} sinyal teknologi dalam snapshot belum ditemukan di repositori.",
                market.missing_market_skills.len()
            ));
        }

        let (primary_priority, mission) = if has_findings {
            (Priority::Security, "Tinjau temuan Sentry, rotasi credential yang terkonfirmasi terpapar, lalu pindai ulang.")
        } else if !has_source_evidence {
            (Priority::Maintenance, "Periksa branch dan cakupan file, lalu ulangi audit dengan berkas sumber yang dapat dibaca.")
        } else if !profiler.has_tests {
            (Priority::Tests, "Periksa suite yang sudah tersedia dan lengkapi pengujian satu fungsi inti bila cakupannya belum cukup.")
        } else if has_complex_functions {
            (Priority::Complexity, "Pilih satu fungsi berkompleksitas tinggi dan pecah tanggung jawabnya dengan perlindungan tes regresi.")
        } else if !profiler.has_ci {
            (
                Priority::Ci,
                "Otomatiskan suite pengujian proyek di CI dan verifikasi hasil satu run.",
            )
        } else if has_market_gaps {
            (Priority::Stack, "Tinjau satu sinyal snapshot yang relevan dengan kebutuhan repositori dan catat keputusan evaluasinya.")
        } else {
            (Priority::Maintenance, "Dokumentasikan perintah pengujian proyek dan jadwalkan audit ulang dengan cakupan yang sama.")
        };

        GapSynthesis {
            primary_priority,
            rule_based_strengths: strengths,
            rule_based_gaps: gaps,
            summary_narrative: mission.to_owned(),
            generation_mode: "template".to_owned(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{profiler::CodeProfiler, sentry::SecuritySentry};

    fn market_snapshot(kind: SnapshotKind) -> MarketMatchReport {
        MarketMatchReport {
            snapshot_date: Some("2026-12-01".into()),
            snapshot_kind: Some(kind),
            source: "Snapshot uji".into(),
            sample_size: 2,
            benchmark_skills: vec!["Rust".into(), "PostgreSQL".into()],
            detected_in_code: vec!["Rust".into()],
            missing_market_skills: vec!["PostgreSQL".into()],
            skill_demand: Vec::new(),
            match_percentage: 50.0,
        }
    }

    #[test]
    fn only_curated_market_evidence_can_drive_stack_priority() {
        let files = [("src/lib.rs".into(), "pub fn count() -> usize { 1 }".into())];
        let profiler = CodeProfiler::profile(&files, true, true);
        let sentry = SecuritySentry::default().report(&files, true, true, 0);
        let illustrative = GapAnalyst::new().analyze(
            &profiler,
            &sentry,
            &market_snapshot(SnapshotKind::Illustrative),
        );
        let curated =
            GapAnalyst::new().analyze(&profiler, &sentry, &market_snapshot(SnapshotKind::Curated));
        assert_eq!(illustrative.primary_priority, Priority::Maintenance);
        assert!(illustrative.rule_based_gaps.is_empty());
        assert_eq!(curated.primary_priority, Priority::Stack);
    }

    #[test]
    fn empty_source_evidence_prompts_coverage_review() {
        let files = [("README.md".into(), "# Dokumentasi\n".into())];
        let profiler = CodeProfiler::profile(&files, false, false);
        let sentry = SecuritySentry::default().report(&files, false, false, 1);
        let result =
            GapAnalyst::new().analyze(&profiler, &sentry, &market_snapshot(SnapshotKind::Curated));
        assert_eq!(result.primary_priority, Priority::Maintenance);
        assert!(result.summary_narrative.contains("cakupan file"));
        assert_eq!(result.rule_based_gaps.len(), 1);
    }
}
