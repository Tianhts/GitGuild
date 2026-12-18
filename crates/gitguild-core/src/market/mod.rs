use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeSet, HashMap};

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
pub struct LanguageBenchmark {
    pub benchmark_skills: Vec<String>,
    pub critical_threshold: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum SnapshotKind {
    Illustrative,
    Curated,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
pub struct SkillDemand {
    pub skill: String,
    pub count: usize,
    pub percentage: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
pub struct MarketMatchReport {
    pub snapshot_date: Option<String>,
    pub snapshot_kind: Option<SnapshotKind>,
    #[serde(default)]
    pub source: String,
    #[serde(default)]
    pub sample_size: usize,
    pub benchmark_skills: Vec<String>,
    #[serde(alias = "detected_skills")]
    pub detected_in_code: Vec<String>,
    #[serde(alias = "missing_critical_skills")]
    pub missing_market_skills: Vec<String>,
    #[serde(default)]
    pub skill_demand: Vec<SkillDemand>,
    pub match_percentage: f64,
}

#[derive(Deserialize)]
struct JobSnapshot {
    snapshot_date: String,
    snapshot_kind: SnapshotKind,
    source: String,
    sample_size: usize,
    jobs: Vec<Job>,
}

#[derive(Deserialize)]
struct Job {
    text: String,
    source_url: Option<String>,
}

struct SnapshotDemand {
    date: String,
    kind: SnapshotKind,
    sample_size: usize,
    rows: Vec<SkillDemand>,
}

enum MarketSource {
    Snapshot(SnapshotDemand),
    Benchmark(HashMap<String, LanguageBenchmark>),
}

pub struct MarketRadar {
    source: MarketSource,
}

struct SkillPattern {
    name: &'static str,
    aliases: &'static [&'static [&'static str]],
}

const SKILLS: &[SkillPattern] = &[
    SkillPattern {
        name: "CI/CD",
        aliases: &[
            &["ci", "cd"],
            &["continuous", "integration"],
            &["github", "actions"],
            &["gitlab", "ci"],
        ],
    },
    SkillPattern {
        name: "Docker",
        aliases: &[&["docker"], &["dockerfile"]],
    },
    SkillPattern {
        name: "Go",
        aliases: &[
            &["golang"],
            &["go", "mod"],
            &["go", "services"],
            &["go", "developer"],
        ],
    },
    SkillPattern {
        name: "Node.js",
        aliases: &[&["node", "js"], &["nodejs"]],
    },
    SkillPattern {
        name: "PostgreSQL",
        aliases: &[&["postgresql"], &["postgres"], &["psycopg"], &["psycopg2"]],
    },
    SkillPattern {
        name: "Python",
        aliases: &[&["python"]],
    },
    SkillPattern {
        name: "Redis",
        aliases: &[&["redis"]],
    },
    SkillPattern {
        name: "Rust",
        aliases: &[&["rust"]],
    },
    SkillPattern {
        name: "Tokio",
        aliases: &[&["tokio"]],
    },
    SkillPattern {
        name: "TypeScript",
        aliases: &[&["typescript"]],
    },
    SkillPattern {
        name: "Unit Testing",
        aliases: &[
            &["unit", "tests"],
            &["unit", "testing"],
            &["unit", "test"],
            &["pytest"],
        ],
    },
    SkillPattern {
        name: "gRPC",
        aliases: &[&["grpc"]],
    },
];

pub(crate) fn detect_skills(text: &str) -> Vec<String> {
    let tokens: Vec<_> = text
        .split(|ch: char| !ch.is_alphanumeric())
        .filter(|token| !token.is_empty())
        .map(str::to_lowercase)
        .collect();
    SKILLS
        .iter()
        .filter(|pattern| {
            text.trim().eq_ignore_ascii_case(pattern.name)
                || pattern.aliases.iter().any(|alias| {
                    tokens
                        .windows(alias.len())
                        .any(|window| window.iter().map(String::as_str).eq(alias.iter().copied()))
                })
        })
        .map(|pattern| pattern.name.to_string())
        .collect()
}

impl MarketRadar {
    pub fn new_from_json(json_content: &str) -> Result<Self, String> {
        let parsed: serde_json::Value = serde_json::from_str(json_content)
            .map_err(|_| "JSON snapshot pasar tidak valid.".to_string())?;
        let object = parsed
            .as_object()
            .ok_or_else(|| "Snapshot pasar harus berupa objek JSON.".to_string())?;
        let snapshot_fields = [
            "jobs",
            "snapshot_date",
            "snapshot_kind",
            "sample_size",
            "source",
        ];
        let source = if snapshot_fields
            .iter()
            .any(|field| object.contains_key(*field))
        {
            let snapshot: JobSnapshot = serde_json::from_value(parsed)
                .map_err(|_| "Field snapshot pasar tidak valid.".to_string())?;
            MarketSource::Snapshot(SnapshotDemand::new(snapshot)?)
        } else {
            let benchmarks = serde_json::from_value(parsed)
                .map_err(|_| "Format benchmark per bahasa tidak valid.".to_string())?;
            MarketSource::Benchmark(benchmarks)
        };
        Ok(Self { source })
    }

    pub fn evaluate(&self, primary_language: &str, observed_deps: &[String]) -> MarketMatchReport {
        let observed: BTreeSet<_> = observed_deps
            .iter()
            .flat_map(|term| detect_skills(term))
            .collect();
        match &self.source {
            MarketSource::Snapshot(snapshot) => snapshot.report(&observed),
            MarketSource::Benchmark(benchmarks) => {
                let default = LanguageBenchmark {
                    benchmark_skills: vec!["Docker".into(), "CI/CD".into(), "Unit Testing".into()],
                    critical_threshold: vec!["Docker".into(), "CI/CD".into()],
                };
                let benchmark = benchmarks.get(primary_language).unwrap_or(&default);
                let benchmark_skills = known_skills(&benchmark.benchmark_skills);
                let detected_in_code = matching_skills(&benchmark_skills, &observed);
                let missing_market_skills =
                    missing_skills(&known_skills(&benchmark.critical_threshold), &observed);
                MarketMatchReport {
                    snapshot_date: None,
                    snapshot_kind: None,
                    source: "Benchmark statis per bahasa".to_string(),
                    sample_size: 0,
                    match_percentage: percent(detected_in_code.len(), benchmark_skills.len()),
                    benchmark_skills,
                    detected_in_code,
                    missing_market_skills,
                    skill_demand: Vec::new(),
                }
            }
        }
    }
}

impl SnapshotDemand {
    fn new(snapshot: JobSnapshot) -> Result<Self, String> {
        if !valid_date(&snapshot.snapshot_date) || snapshot.source.trim().is_empty() {
            return Err("Tanggal atau sumber snapshot pasar tidak valid.".to_string());
        }
        if snapshot.sample_size == 0 || snapshot.sample_size != snapshot.jobs.len() {
            return Err("Ukuran sampel harus positif dan sama dengan jumlah lowongan.".to_string());
        }
        if snapshot.jobs.iter().any(|job| {
            job.text.trim().is_empty()
                || (snapshot.snapshot_kind == SnapshotKind::Curated
                    && !job.source_url.as_deref().is_some_and(valid_source_url))
        }) {
            return Err(
                "Lowongan harus memiliki teks dan sumber HTTPS untuk data terkurasi.".into(),
            );
        }

        let mut counts = HashMap::new();
        for job in snapshot.jobs {
            for skill in detect_skills(&job.text) {
                *counts.entry(skill).or_insert(0) += 1;
            }
        }
        let mut rows: Vec<_> = counts
            .into_iter()
            .map(|(skill, count)| SkillDemand {
                skill,
                count,
                percentage: percent(count, snapshot.sample_size),
            })
            .collect();
        rows.sort_unstable_by(|a, b| b.count.cmp(&a.count).then_with(|| a.skill.cmp(&b.skill)));

        Ok(Self {
            date: snapshot.snapshot_date,
            kind: snapshot.snapshot_kind,
            sample_size: snapshot.sample_size,
            rows,
        })
    }

    fn report(&self, observed: &BTreeSet<String>) -> MarketMatchReport {
        let benchmark_skills: Vec<_> = self.rows.iter().map(|row| row.skill.clone()).collect();
        let detected_in_code = matching_skills(&benchmark_skills, observed);
        let missing_market_skills = missing_skills(&benchmark_skills, observed);
        let source = match self.kind {
            SnapshotKind::Illustrative => "Snapshot lowongan ilustratif",
            SnapshotKind::Curated => "Snapshot lowongan terkurasi",
        };
        MarketMatchReport {
            snapshot_date: Some(self.date.clone()),
            snapshot_kind: Some(self.kind),
            source: source.to_string(),
            sample_size: self.sample_size,
            match_percentage: percent(detected_in_code.len(), benchmark_skills.len()),
            benchmark_skills,
            detected_in_code,
            missing_market_skills,
            skill_demand: self.rows.clone(),
        }
    }
}

fn known_skills(terms: &[String]) -> Vec<String> {
    let skills: BTreeSet<_> = terms.iter().flat_map(|term| detect_skills(term)).collect();
    skills.into_iter().collect()
}

fn matching_skills(benchmark: &[String], observed: &BTreeSet<String>) -> Vec<String> {
    benchmark
        .iter()
        .filter(|skill| observed.contains(*skill))
        .cloned()
        .collect()
}

fn missing_skills(benchmark: &[String], observed: &BTreeSet<String>) -> Vec<String> {
    benchmark
        .iter()
        .filter(|skill| !observed.contains(*skill))
        .cloned()
        .collect()
}

fn percent(count: usize, total: usize) -> f64 {
    if total == 0 {
        return 0.0;
    }
    (count as f64 / total as f64 * 1000.0).round() / 10.0
}

fn valid_date(date: &str) -> bool {
    if date.len() != 10 {
        return false;
    }
    let digits =
        |part: &str, len| part.len() == len && part.bytes().all(|byte| byte.is_ascii_digit());
    let parts: Vec<_> = date.split('-').collect();
    let [year, month, day] = parts.as_slice() else {
        return false;
    };
    if !digits(year, 4) || !digits(month, 2) || !digits(day, 2) {
        return false;
    }
    let year: u16 = year.parse().unwrap_or_default();
    let leap = year.is_multiple_of(4) && (!year.is_multiple_of(100) || year.is_multiple_of(400));
    let days = match *month {
        "01" | "03" | "05" | "07" | "08" | "10" | "12" => 31,
        "04" | "06" | "09" | "11" => 30,
        "02" if leap => 29,
        "02" => 28,
        _ => return false,
    };
    year > 0 && (1..=days).contains(&day.parse::<u8>().unwrap_or_default())
}

fn valid_source_url(url: &str) -> bool {
    url.strip_prefix("https://")
        .and_then(|rest| rest.split(['/', '?', '#']).next())
        .is_some_and(|host| {
            !host.is_empty() && !host.contains('@') && !url.chars().any(char::is_whitespace)
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn snapshot_counts_jobs_and_keeps_illustrative_kind() {
        let snapshot = include_str!("../../../../data/hn_jobs_snapshot.json");
        let radar = MarketRadar::new_from_json(snapshot).unwrap();
        let report = radar.evaluate("Rust", &["postgres".into(), "rediscover".into()]);
        assert_eq!(report.snapshot_kind, Some(SnapshotKind::Illustrative));
        assert_eq!(report.snapshot_date.as_deref(), Some("2026-11-28"));
        assert_eq!(report.sample_size, 8);
        assert_eq!(report.detected_in_code, ["PostgreSQL"]);
        let docker = report
            .skill_demand
            .iter()
            .find(|row| row.skill == "Docker")
            .unwrap();
        assert_eq!(docker.count, 5);
        assert_eq!(docker.percentage, 62.5);

        let repeated = r#"{"snapshot_date":"2024-02-29","snapshot_kind":"illustrative","source":"test","sample_size":1,"jobs":[{"text":"Redis, redis, and a Redis service."}]}"#;
        let report = MarketRadar::new_from_json(repeated)
            .unwrap()
            .evaluate("Rust", &[]);
        assert_eq!(report.skill_demand[0].count, 1);
    }

    #[test]
    fn invalid_snapshot_metadata_and_curated_source_are_rejected() {
        let good = r#"{"snapshot_date":"2024-02-29","snapshot_kind":"curated","source":"test","sample_size":1,"jobs":[{"text":"Redis","source_url":"https://example.invalid/jobs/1"}]}"#;
        assert!(MarketRadar::new_from_json(good).is_ok());
        assert!(MarketRadar::new_from_json(&good.replace("2024", "2023")).is_err());
        assert!(MarketRadar::new_from_json(&good.replace("https://", "http://")).is_err());
        assert!(MarketRadar::new_from_json(
            &good.replace("\"sample_size\":1", "\"sample_size\":2")
        )
        .is_err());
    }

    #[test]
    fn legacy_benchmark_has_no_job_sample() {
        let benchmark = r#"{"Rust":{"benchmark_skills":["Docker","Tokio","PostgreSQL"],"critical_threshold":["Docker","Tokio"]}}"#;
        let radar = MarketRadar::new_from_json(benchmark).unwrap();
        let report = radar.evaluate("Rust", &["tokio".into()]);
        assert_eq!(report.detected_in_code, ["Tokio"]);
        assert_eq!(report.missing_market_skills, ["Docker"]);
        assert_eq!(report.match_percentage, 33.3);
        assert_eq!(report.sample_size, 0);
        assert!(report.skill_demand.is_empty());
    }
}
