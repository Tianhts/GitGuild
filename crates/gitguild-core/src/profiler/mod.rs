use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
pub struct StackEvidence {
    pub primary_language: String,
    pub detected_frameworks: Vec<String>,
    pub manifest_files: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
pub struct ProfilerMetrics {
    pub total_files_analyzed: usize,
    pub total_nloc: usize,
    pub avg_ccn: f64,
    pub p90_ccn: f64,
    pub max_ccn: usize,
    pub high_ccn_count: usize,
    pub has_ci: bool,
    pub has_tests: bool,
    pub stack: StackEvidence,
}

pub struct CodeProfiler;

impl CodeProfiler {
    /// Menghitung NLOC (Non-comment, non-empty lines of code)
    pub fn count_nloc(content: &str) -> usize {
        content
            .lines()
            .map(|l| l.trim())
            .filter(|l| {
                !l.is_empty()
                    && !l.starts_with("//")
                    && !l.starts_with('#')
                    && !l.starts_with("/*")
                    && !l.starts_with('*')
            })
            .count()
    }

    /// Menghitung kompleksitas siklomatik dasar berdasarkan titik percabangan
    pub fn analyze_complexity(content: &str) -> Vec<usize> {
        let mut complexities = Vec::new();
        let mut current_ccn = 1usize;
        let mut in_function = false;

        let branch_keywords = [
            "if ", "else if ", "match ", "switch ", "case ", "for ", "while ", "catch ", "except ",
            "&&", "||", " ? ",
        ];

        for line in content.lines() {
            let trimmed = line.trim();

            // Deteksi fungsi sederhana lintas bahasa (fn, def, function)
            if trimmed.starts_with("fn ")
                || trimmed.starts_with("pub fn ")
                || trimmed.starts_with("def ")
                || trimmed.starts_with("function ")
                || (trimmed.contains("(") && trimmed.ends_with("{") && !trimmed.starts_with("if"))
            {
                if in_function {
                    complexities.push(current_ccn);
                }
                in_function = true;
                current_ccn = 1;
                continue;
            }

            if in_function {
                for kw in &branch_keywords {
                    if trimmed.contains(kw) {
                        current_ccn += 1;
                    }
                }
                if trimmed == "}" {
                    complexities.push(current_ccn);
                    current_ccn = 1;
                    in_function = false;
                }
            }
        }

        if in_function {
            complexities.push(current_ccn);
        }

        if complexities.is_empty() {
            vec![1]
        } else {
            complexities
        }
    }

    /// Menghitung persentil 90 (p90) dengan interpolasi linier pada data terurut
    pub fn calculate_p90(mut values: Vec<usize>) -> f64 {
        if values.is_empty() {
            return 1.0;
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
}
