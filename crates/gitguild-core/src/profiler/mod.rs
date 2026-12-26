use crate::market::detect_skills;
use regex::Regex;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;
use std::sync::OnceLock;

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
pub struct StackEvidence {
    pub primary_language: String,
    #[serde(rename = "stack")]
    pub detected_frameworks: Vec<String>,
    pub manifest_files: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
pub struct ProfilerMetrics {
    pub total_files_analyzed: usize,
    pub total_functions: usize,
    pub total_nloc: usize,
    pub avg_ccn: f64,
    pub p90_ccn: f64,
    pub max_ccn: usize,
    #[serde(rename = "high_complexity_funcs")]
    pub high_ccn_count: usize,
    pub has_ci: bool,
    pub has_tests: bool,
    #[serde(flatten)]
    pub stack: StackEvidence,
}

pub struct CodeProfiler;

impl CodeProfiler {
    pub fn profile(files: &[(String, String)], has_ci: bool, has_tests: bool) -> ProfilerMetrics {
        let mut languages = BTreeMap::new();
        let mut skills = BTreeSet::new();
        let mut manifests = BTreeSet::new();
        let mut complexities = Vec::new();
        let mut total_nloc = 0;
        let mut source_files = 0;

        for (path, content) in files {
            if let Some(language) = Self::source_language(path) {
                source_files += 1;
                total_nloc += Self::count_nloc(content);
                *languages.entry(language).or_insert(0) += 1;
                if !matches!(language, "HTML" | "CSS") {
                    complexities.extend(Self::analyze_complexity(content));
                }
            }
            Self::record_manifest(path, content, &mut skills, &mut manifests);
        }

        skills.extend(languages.keys().map(|language| (*language).to_owned()));
        let primary_language = languages
            .into_iter()
            .max_by_key(|(language, count)| (*count, std::cmp::Reverse(*language)))
            .map_or("Tidak teridentifikasi", |(language, _)| language)
            .to_owned();
        if has_ci {
            skills.insert("CI/CD".to_owned());
        }
        if has_tests {
            skills.insert("Unit Testing".to_owned());
        }

        let total_functions = complexities.len();
        let avg_ccn = if total_functions == 0 {
            0.0
        } else {
            complexities.iter().sum::<usize>() as f64 / total_functions as f64
        };
        let high_ccn_count = complexities.iter().filter(|&&ccn| ccn > 15).count();
        let max_ccn = complexities.iter().copied().max().unwrap_or(0);

        ProfilerMetrics {
            total_files_analyzed: source_files,
            total_functions,
            total_nloc,
            avg_ccn: (avg_ccn * 100.0).round() / 100.0,
            p90_ccn: (Self::calculate_p90(complexities) * 100.0).round() / 100.0,
            max_ccn,
            high_ccn_count,
            has_ci,
            has_tests,
            stack: StackEvidence {
                primary_language,
                detected_frameworks: skills.into_iter().collect(),
                manifest_files: manifests.into_iter().collect(),
            },
        }
    }

    fn source_language(path: &str) -> Option<&'static str> {
        match Path::new(path)
            .extension()?
            .to_str()?
            .to_ascii_lowercase()
            .as_str()
        {
            "rs" => Some("Rust"),
            "py" => Some("Python"),
            "js" | "jsx" | "mjs" | "cjs" => Some("JavaScript"),
            "ts" | "tsx" | "mts" | "cts" => Some("TypeScript"),
            "go" => Some("Go"),
            "html" => Some("HTML"),
            "css" => Some("CSS"),
            _ => None,
        }
    }

    fn record_manifest(
        path: &str,
        content: &str,
        skills: &mut BTreeSet<String>,
        manifests: &mut BTreeSet<String>,
    ) {
        let name = path.rsplit('/').next().unwrap_or(path);
        let stack = match name {
            "Dockerfile"
            | "compose.yaml"
            | "compose.yml"
            | "docker-compose.yaml"
            | "docker-compose.yml" => "Docker",
            "Cargo.toml" => "Rust",
            "package.json" => {
                if let Ok(manifest) = serde_json::from_str::<serde_json::Value>(content) {
                    for section in [
                        "dependencies",
                        "devDependencies",
                        "peerDependencies",
                        "optionalDependencies",
                    ] {
                        if let Some(dependencies) = manifest[section].as_object() {
                            for name in dependencies.keys() {
                                skills.extend(detect_skills(name));
                            }
                        }
                    }
                }
                "Node.js"
            }
            "requirements.txt" => {
                for requirement in content.lines().map(str::trim) {
                    let name = requirement
                        .split(|ch: char| {
                            !ch.is_ascii_alphanumeric() && !matches!(ch, '_' | '-' | '.')
                        })
                        .next()
                        .unwrap_or_default();
                    if name.starts_with(|ch: char| ch.is_ascii_alphanumeric()) {
                        skills.extend(detect_skills(name));
                    }
                }
                "Python"
            }
            "go.mod" => {
                for dependency in content.lines().filter_map(|line| {
                    let declaration = line.split_once("//").map_or(line, |(line, _)| line).trim();
                    let fields = declaration.strip_prefix("require ").unwrap_or(declaration);
                    let (module, version) = fields.split_once(char::is_whitespace)?;
                    version.trim_start().starts_with('v').then_some(module)
                }) {
                    skills.extend(detect_skills(dependency));
                }
                "Go"
            }
            _ => return,
        };
        skills.insert(stack.to_owned());
        manifests.insert(name.to_owned());
    }

    /// Menghitung NLOC (Non-comment, non-empty lines of code)
    pub fn count_nloc(content: &str) -> usize {
        content
            .lines()
            .map(|l| l.trim())
            .filter(|l| {
                !l.is_empty()
                    && !l.starts_with("//")
                    && (!l.starts_with('#') || l.starts_with("#["))
                    && !l.starts_with("/*")
                    && !l.starts_with("<!--")
                    && !l.starts_with('*')
            })
            .count()
    }

    /// Estimasi CCN berdasarkan deklarasi fungsi dan penanda percabangan per baris.
    pub fn analyze_complexity(content: &str) -> Vec<usize> {
        let mut complexities = Vec::new();
        let mut active_function: Option<(usize, bool, usize)> = None;

        for line in content.lines() {
            let trimmed = line.trim();

            if trimmed.is_empty()
                || ["//", "#", "*"]
                    .iter()
                    .any(|prefix| trimmed.starts_with(prefix))
            {
                continue;
            }
            let indent = line.len() - line.trim_start().len();
            let declaration = trimmed.strip_prefix("export ").unwrap_or(trimmed);
            let declaration = declaration.strip_prefix("pub ").unwrap_or(declaration);
            let declaration = declaration.strip_prefix("async ").unwrap_or(declaration);
            let python = declaration.starts_with("def ");
            let function = python
                || ["fn ", "func ", "function ", "function* "]
                    .iter()
                    .any(|prefix| declaration.starts_with(prefix));

            if function && declaration.contains('(') && !declaration.ends_with(';') {
                if let Some((_, _, complexity)) = active_function.take() {
                    complexities.push(complexity);
                }
                let complexity = 1 + count_branches(declaration);
                if !python && declaration.contains('{') && declaration.ends_with('}') {
                    complexities.push(complexity);
                } else {
                    active_function = Some((indent, python, complexity));
                }
                continue;
            }

            if let Some((start, python, complexity)) = active_function.as_mut() {
                let ended = indent <= *start && (*python || trimmed.starts_with('}'));
                if ended {
                    complexities.push(*complexity);
                    active_function = None;
                } else {
                    *complexity += count_branches(trimmed);
                }
            }
        }

        if let Some((_, _, complexity)) = active_function {
            complexities.push(complexity);
        }
        complexities
    }

    /// Menghitung persentil 90 (p90) dengan interpolasi linier pada data terurut
    pub fn calculate_p90(mut values: Vec<usize>) -> f64 {
        if values.is_empty() {
            return 0.0;
        }
        values.sort_unstable();
        let n = values.len();
        if n == 1 {
            return values[0] as f64;
        }

        let rank = 0.90 * (n - 1) as f64;
        let lower_idx = rank.floor() as usize;
        let upper_idx = rank.ceil() as usize;
        let fraction = rank - lower_idx as f64;

        if lower_idx == upper_idx {
            values[lower_idx] as f64
        } else {
            values[lower_idx] as f64
                + fraction * (values[upper_idx] as f64 - values[lower_idx] as f64)
        }
    }
}

fn count_branches(line: &str) -> usize {
    static TOKENS: OnceLock<Regex> = OnceLock::new();
    let tokens = TOKENS.get_or_init(|| {
        // Consume quoted text and inline comments before looking for branch tokens.
        Regex::new(
            r#""(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|/\*.*?\*/|//.*|/\*.*|#.*|(?P<branch>\b(?:if|match|switch|case|for|while|catch|except)\b|&&|\|\|| \? )"#,
        )
        .expect("valid branch token regex")
    });
    tokens
        .captures_iter(line)
        .filter(|capture| capture.name("branch").is_some())
        .count()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_nloc_ignores_empty_and_comments() {
        let code = "fn main() {\n\n    // comment\n    println!(\"hi\");\n}";
        assert_eq!(CodeProfiler::count_nloc(code), 3);
    }

    #[test]
    fn test_p90_linear_interpolation() {
        let values = vec![1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
        let p90 = CodeProfiler::calculate_p90(values);
        assert!((p90 - 9.1).abs() < 1e-6);
    }

    #[test]
    fn complexity_ignores_quoted_keywords_and_inline_comments() {
        let code = r#"
fn check() {
    let label = "if for while &&";
    let r#if_suffix = label;
    if(true) { return; } // while && if false
    /* for if */ if(false) { return; }
}
"#;
        assert_eq!(CodeProfiler::analyze_complexity(code), vec![3]);
    }

    #[test]
    fn profile_counts_source_without_inventing_functions_and_serializes_stack() {
        let files = [
            (
                "src/settings.ts".to_owned(),
                "export const limit = 42;".to_owned(),
            ),
            ("README.md".to_owned(), "Deskripsi proyek".to_owned()),
            (
                "package.json".to_owned(),
                r#"{"dependencies":{"redis":"1.0"}}"#.to_owned(),
            ),
        ];
        let metrics = CodeProfiler::profile(&files, false, false);
        assert_eq!(metrics.total_files_analyzed, 1);
        assert_eq!(metrics.total_functions, 0);
        assert_eq!(metrics.max_ccn, 0);
        let payload = serde_json::to_value(metrics).unwrap();
        assert_eq!(payload["primary_language"], "TypeScript");
        assert_eq!(
            payload["stack"],
            serde_json::json!(["Node.js", "Redis", "TypeScript"])
        );
    }
}
