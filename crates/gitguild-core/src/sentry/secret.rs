use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use std::fmt;

#[derive(Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(transparent)]
pub struct MaskedSecret(String);

impl MaskedSecret {
    pub fn new(raw_secret: &str) -> Self {
        let trimmed = raw_secret.trim();
        let masked = if trimmed.len() <= 4 {
            "****".to_string()
        } else {
            let prefix: String = trimmed.chars().take(4).collect();
            format!("{}****", prefix)
        };
        Self(masked)
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl fmt::Debug for MaskedSecret {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "MaskedSecret({})", self.0)
    }
}

impl fmt::Display for MaskedSecret {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.0)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_secret_is_masked() {
        let secret = MaskedSecret::new("sk-proj-1234567890abcdef");
        assert_eq!(secret.as_str(), "sk-p****");
        assert_eq!(format!("{}", secret), "sk-p****");
    }
}
