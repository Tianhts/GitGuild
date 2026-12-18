pub mod secret;

use regex::Regex;
use schemars::JsonSchema;
use secret::MaskedSecret;
use serde::{Deserialize, Serialize};

const MAX_DETAILS: usize = 200;

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
pub struct SecurityFinding {
    #[serde(rename = "file")]
    pub file_path: String,
    #[serde(rename = "type")]
    pub rule_id: String,
    #[serde(rename = "masked")]
    pub masked_value: MaskedSecret,
    #[serde(rename = "line")]
    pub line_number: usize,
    pub severity: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
pub struct SentryReport {
    pub total_findings: usize,
    pub scanned: bool,
    pub scanned_files: usize,
    pub skipped_files: usize,
    pub scan_scope: String,
    pub tracked_files_only: bool,
    pub has_gitignore: bool,
    pub has_license: bool,
    pub history_scanned: bool,
    pub findings: Vec<SecurityFinding>,
    pub findings_truncated: bool,
    pub warnings: Vec<String>,
}

pub struct SecuritySentry {
    patterns: Vec<(&'static str, &'static str, Regex)>,
}

impl Default for SecuritySentry {
    fn default() -> Self {
        Self {
            patterns: vec![
                (
                    "github_token",
                    "high",
                    Regex::new(r"(?i)(gh[pousr]_[a-z0-9]{20,}|github_pat_[a-z0-9_]{20,})").unwrap(),
                ),
                (
                    "api_key",
                    "high",
                    Regex::new(r"(?i)sk-[a-z0-9_-]{20,}").unwrap(),
                ),
                (
                    "private_key",
                    "high",
                    Regex::new(r"(?i)-----BEGIN (?:[a-z0-9]+ )?PRIVATE KEY-----").unwrap(),
                ),
                (
                    "google_api_key",
                    "review",
                    Regex::new(r"(?i)AIza[a-z0-9_-]{30,}").unwrap(),
                ),
                (
                    "aws_access_key",
                    "review",
                    Regex::new(r"(?:AKIA|ASIA)[A-Z0-9]{16}").unwrap(),
                ),
            ],
        }
    }
}

impl SecuritySentry {
    pub fn is_sensitive_text(&self, text: &str) -> bool {
        self.patterns
            .iter()
            .any(|(_, _, regex)| regex.is_match(text))
    }

    pub fn scan_file_content(&self, file_path: &str, content: &str) -> Vec<SecurityFinding> {
        let file_path = self.safe_file_path(file_path);
        self.matches(content)
            .map(|(line, rule, severity)| Self::finding(&file_path, line, rule, severity))
            .collect()
    }

    pub fn report(
        &self,
        files: &[(String, String)],
        has_gitignore: bool,
        has_license: bool,
        skipped_files: usize,
    ) -> SentryReport {
        let mut total_findings = 0;
        let mut findings = Vec::new();
        for (path, content) in files {
            let file_path = self.safe_file_path(path);
            for (line, rule, severity) in self.matches(content) {
                total_findings += 1;
                if findings.len() < MAX_DETAILS {
                    findings.push(Self::finding(&file_path, line, rule, severity));
                }
            }
        }
        let findings_truncated = total_findings > findings.len();
        let mut warnings = Vec::new();
        if skipped_files > 0 {
            warnings.push(format!("{skipped_files} file dilewati oleh inventaris."));
        }
        if findings_truncated {
            warnings.push(format!("Detail dibatasi hingga {MAX_DETAILS} temuan."));
        }
        SentryReport {
            total_findings,
            scanned: !files.is_empty(),
            scanned_files: files.len(),
            skipped_files,
            scan_scope: "local_files".to_owned(),
            tracked_files_only: false,
            has_gitignore,
            has_license,
            history_scanned: false,
            findings,
            findings_truncated,
            warnings,
        }
    }

    fn matches<'a>(
        &'a self,
        content: &'a str,
    ) -> impl Iterator<Item = (usize, &'static str, &'static str)> + 'a {
        content.lines().enumerate().flat_map(move |(index, line)| {
            self.patterns
                .iter()
                .filter_map(move |(rule, severity, regex)| {
                    regex
                        .is_match(line)
                        .then_some((index + 1, *rule, *severity))
                })
        })
    }

    fn finding(file: &str, line: usize, rule: &str, severity: &str) -> SecurityFinding {
        SecurityFinding {
            file_path: file.to_owned(),
            rule_id: rule.to_owned(),
            masked_value: MaskedSecret::Redacted,
            line_number: line,
            severity: severity.to_owned(),
        }
    }

    fn safe_file_path(&self, path: &str) -> String {
        let relative = path.replace('\\', "/");
        if relative.len() > 512
            || relative.contains(':')
            || relative.chars().any(char::is_control)
            || relative
                .split('/')
                .any(|segment| matches!(segment, "" | "." | ".."))
            || self.is_sensitive_text(&relative)
        {
            "[REDACTED-PATH]".to_owned()
        } else {
            relative
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn report_redacts_paths_and_bounds_details_without_losing_total() {
        let synthetic_name = format!("ghp_{}", "Z".repeat(36));
        let content = "-----BEGIN PRIVATE KEY-----\n".repeat(MAX_DETAILS + 1);
        let report =
            SecuritySentry::default().report(&[(synthetic_name.clone(), content)], true, false, 1);
        assert_eq!(report.total_findings, MAX_DETAILS + 1);
        assert!(report.findings_truncated);
        assert_eq!(report.findings.len(), MAX_DETAILS);
        let json = serde_json::to_value(&report).unwrap();
        assert_eq!(json["findings"][0]["file"], "[REDACTED-PATH]");
        assert_eq!(json["findings"][0]["masked"], "[REDACTED]");
        assert_eq!(json["findings"][0]["line"], 1);
        assert!(!json.to_string().contains(&synthetic_name));
    }
}
