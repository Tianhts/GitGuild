use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
pub struct LanguageBenchmark {
    pub benchmark_skills: Vec<String>,
    pub critical_threshold: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
pub struct MarketMatchReport {
    pub target_role: String,
    pub benchmark_skills: Vec<String>,
    pub detected_skills: Vec<String>,
    pub missing_critical_skills: Vec<String>,
    pub match_percentage: f64,
}

pub struct MarketRadar {
    benchmarks: HashMap<String, LanguageBenchmark>,
}

impl MarketRadar {
    /// Inisialisasi MarketRadar dari string JSON (bebas I/O langsung)
    pub fn new_from_json(json_content: &str) -> Result<Self, String> {
        let benchmarks: HashMap<String, LanguageBenchmark> = serde_json::from_str(json_content)
            .map_err(|e| format!("Gagal mem-parsing data benchmark pasar: {}", e))?;
        Ok(Self { benchmarks })
    }

    /// Evaluasi dependensi yang teramati terhadap standar pasar
    pub fn evaluate(&self, primary_language: &str, observed_deps: &[String]) -> MarketMatchReport {
        let default_bench = LanguageBenchmark {
            benchmark_skills: vec![
                "Docker".into(),
                "CI/CD Actions".into(),
                "Unit Testing".into(),
            ],
            critical_threshold: vec!["Docker".into(), "CI/CD Actions".into()],
        };

        let bench = self
            .benchmarks
            .get(primary_language)
            .unwrap_or(&default_bench);

        let mut detected = Vec::new();
        let mut missing_critical = Vec::new();

        let lower_deps: Vec<String> = observed_deps.iter().map(|d| d.to_lowercase()).collect();

        for skill in &bench.benchmark_skills {
            let skill_lower = skill.to_lowercase();
            if lower_deps
                .iter()
                .any(|d| d.contains(&skill_lower) || skill_lower.contains(d))
            {
                detected.push(skill.clone());
            }
        }

        for crit in &bench.critical_threshold {
            let crit_lower = crit.to_lowercase();
            if !lower_deps
                .iter()
                .any(|d| d.contains(&crit_lower) || crit_lower.contains(d))
            {
                missing_critical.push(crit.clone());
            }
        }

        let match_percentage = if !bench.benchmark_skills.is_empty() {
            (detected.len() as f64 / bench.benchmark_skills.len() as f64) * 100.0
        } else {
            0.0
        };

        MarketMatchReport {
            target_role: format!("Cloud-Native {} Engineer", primary_language),
            benchmark_skills: bench.benchmark_skills.clone(),
            detected_skills: detected,
            missing_critical_skills: missing_critical,
            match_percentage: (match_percentage * 10.0).round() / 10.0,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_market_radar_matching() {
        let mock_json = r#"{
            "Rust": {
                "benchmark_skills": ["Docker", "Tokio", "PostgreSQL"],
                "critical_threshold": ["Docker", "Tokio"]
            }
        }"#;

        let radar = MarketRadar::new_from_json(mock_json).unwrap();
        let report = radar.evaluate("Rust", &["tokio".to_string()]);

        assert_eq!(report.detected_skills, vec!["Tokio"]);
        assert_eq!(report.missing_critical_skills, vec!["Docker"]);
        assert_eq!(report.match_percentage, 33.3);
    }
}
