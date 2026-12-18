use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use std::fmt;

#[derive(Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub enum MaskedSecret {
    #[serde(rename = "[REDACTED]")]
    Redacted,
}

impl MaskedSecret {
    pub fn new(_raw_secret: &str) -> Self {
        Self::Redacted
    }

    pub fn as_str(&self) -> &str {
        "[REDACTED]"
    }
}

impl fmt::Debug for MaskedSecret {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "MaskedSecret({})", self.as_str())
    }
}

impl fmt::Display for MaskedSecret {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_secret_is_masked() {
        let secret = MaskedSecret::new("sk-proj-1234567890abcdef");
        assert_eq!(secret.as_str(), "[REDACTED]");
        assert_eq!(format!("{}", secret), "[REDACTED]");
        assert_eq!(serde_json::to_value(secret).unwrap(), "[REDACTED]");
        assert!(serde_json::from_str::<MaskedSecret>(r#""tainted""#).is_err());
    }
}
