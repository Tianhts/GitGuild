use crate::market::MarketMatchReport;
use crate::profiler::ProfilerMetrics;
use crate::schema::Priority;
use crate::sentry::SentryReport;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
pub struct GapSynthesis {
    pub primary_priority: Priority,
    pub rule_based_strengths: Vec<String>,
    pub rule_based_gaps: Vec<String>,
    pub summary_narrative: String,
    pub generation_mode: String,
}

pub struct GapAnalyst;

impl GapAnalyst {
    pub fn new() -> Self {
        Self::default()
    }

    /// Mensintesis seluruh bukti fisik kode menjadi kesimpulan objektif
    pub fn analyze(
        &self,
        profiler: &ProfilerMetrics,
        sentry: &SentryReport,
        market: &MarketMatchReport,
    ) -> GapSynthesis {
        let mut strengths = Vec::new();
        let mut gaps = Vec::new();
        let mut primary_priority = Priority::Maintenance;

        // 1. Evaluasi Keamanan (Prioritas Tertinggi)
        if sentry.total_findings > 0 {
            primary_priority = Priority::Security;
            gaps.push(format!("Ditemukan {} potensi kebocoran credential di file repositori.", sentry.total_findings));
        } else {
            strengths.push("Kebersihan credential terjaga (0 token/kunci terdeteksi).".to_string());
        }

        if !sentry.has_gitignore {
            gaps.push("Berkas .gitignore tidak ditemukan di root repositori.".to_string());
        } else {
            strengths.push("Berkas .gitignore terkonfigurasi aktif.".to_string());
        }

        // 2. Evaluasi Pengujian & Kompleksitas
        if !profiler.has_tests && primary_priority == Priority::Maintenance {
            primary_priority = Priority::Tests;
            gaps.push("Tidak ada folder atau berkas unit test yang terdeteksi.".to_string());
        } else if profiler.has_tests {
            strengths.push("Disiplin pengujian terdeteksi (folder tests/ terkonfigurasi).".to_string());
        }

        if profiler.p90_ccn > 15.0 && primary_priority == Priority::Maintenance {
            primary_priority = Priority::Complexity;
            gaps.push(format!("Ambang p90 CCN tinggi ({:.1}) - potensi fungsi berbelit/spaghetti.", profiler.p90_ccn));
        } else if profiler.p90_ccn <= 10.0 {
            strengths.push(format!("Modularitas kode sehat (p90 CCN: {:.1} <= 10.0).", profiler.p90_ccn));
        }

        // 3. Evaluasi CI & Stack
        if !profiler.has_ci && primary_priority == Priority::Maintenance {
            primary_priority = Priority::Ci;
            gaps.push("Automasi CI/CD (.github/workflows) belum terkonfigurasi.".to_string());
        } else if profiler.has_ci {
            strengths.push("Automasi CI/CD aktif terkonfigurasi.".to_string());
        }

        if !market.missing_critical_skills.is_empty() && primary_priority == Priority::Maintenance {
            primary_priority = Priority::Stack;
            gaps.push(format!("Kebutuhan pasar industri belum terbukti di kode: {}.", market.missing_critical_skills.join(", ")));
        }

        let summary = format!(
            "Analisis berbasis bukti fisik: {} kekuatan terkonfirmasi, {} area kesenjangan pasar teridentifikasi.",
            strengths.len(),
            gaps.len()
        );

        GapSynthesis {
            primary_priority,
            rule_based_strengths: strengths,
            rule_based_gaps: gaps,
            summary_narrative: summary,
            generation_mode: "deterministic-template".to_string(),
        }
    }
}