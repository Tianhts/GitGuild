use crate::market::MarketMatchReport;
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
        let has_complex_functions = profiler.high_ccn_count > 0;
        let has_market_gaps = market.sample_size > 0 && !market.missing_market_skills.is_empty();

        if has_findings {
            gaps.push(format!(
                "Ada {} pola atau file sensitif yang perlu ditinjau dalam cakupan audit.",
                sentry.total_findings
            ));
        }

        if sentry.has_gitignore {
            strengths.push("Berkas `.gitignore` ditemukan di root audit.".to_owned());
        } else {
            gaps.push("Berkas `.gitignore` tidak ditemukan di root audit.".to_owned());
        }

        if profiler.has_tests {
            strengths.push("Bukti berkas pengujian ditemukan.".to_owned());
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

        if has_market_gaps {
            gaps.push(format!(
                "Bukti untuk {} sinyal teknologi dalam snapshot belum ditemukan di repositori.",
                market.missing_market_skills.len()
            ));
        }

        let (primary_priority, mission) = if has_findings {
            (Priority::Security, "Tinjau temuan Sentry, rotasi credential yang terkonfirmasi terpapar, lalu pindai ulang.")
        } else if !profiler.has_tests {
            (Priority::Tests, "Tambahkan pengujian untuk satu fungsi inti dan verifikasi kasus normal serta batasnya.")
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
