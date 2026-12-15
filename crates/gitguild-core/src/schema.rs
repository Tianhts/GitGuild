use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum AgentId {
    Profiler,
    SecuritySentry,
    #[serde(rename = "market_hunter", alias = "market_radar")]
    MarketRadar,
    GapAnalyst,
    MissionArchitect,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum Stage {
    StaticAudit,
    SecurityScan,
    MarketMatch,
    Synthesis,
    #[serde(rename = "MISSION_BLUEPRINT", alias = "MISSION_GEN")]
    MissionGen,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum Status {
    Working,
    Success,
    Error,
    Idle,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Priority {
    Security,
    Tests,
    Complexity,
    Ci,
    Stack,
    Maintenance,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
pub struct AgentEvent<T> {
    pub schema_version: String,
    pub run_id: String,
    pub repo: String,
    pub event_id: String,
    pub ts: i64,
    pub duration_ms: u64,
    pub agent_id: AgentId,
    pub desk_id: u8,
    pub stage: Stage,
    pub status: Status,
    pub bubble_text: String,
    pub payload: T,
}

impl<T> AgentEvent<T> {
    pub fn new(
        run_id: String,
        repo: String,
        event_id: String,
        duration_ms: u64,
        agent_id: AgentId,
        desk_id: u8,
        stage: Stage,
        status: Status,
        bubble_text: String,
        payload: T,
    ) -> Self {
        let ts = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs() as i64;

        Self {
            schema_version: "2.0".to_string(),
            run_id,
            repo,
            event_id,
            ts,
            duration_ms,
            agent_id,
            desk_id,
            stage,
            status,
            bubble_text,
            payload,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{AgentId, Stage};
    use serde_json::json;

    #[test]
    fn replay_uses_the_v2_market_id_and_mission_stage() {
        assert_eq!(
            serde_json::to_value(AgentId::MarketRadar).unwrap(),
            json!("market_hunter")
        );
        assert_eq!(
            serde_json::to_value(Stage::MissionGen).unwrap(),
            json!("MISSION_BLUEPRINT")
        );
        assert_eq!(
            serde_json::from_value::<AgentId>(json!("market_radar")).unwrap(),
            AgentId::MarketRadar
        );
        assert_eq!(
            serde_json::from_value::<Stage>(json!("MISSION_GEN")).unwrap(),
            Stage::MissionGen
        );
    }
}
