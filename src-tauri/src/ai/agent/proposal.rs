//! ProposalManager + Confirmation Ticket (ADR-030; Phase 7-F/7-G/7-H).
//!
//! A Proposal is a user-visible *intent to mutate*. It never mutates on creation.
//! A Confirmation Ticket is created only when the user accepts, is one-shot, and
//! expires after [`TICKET_TTL_MS`]. Execution re-reads preconditions (TOCTOU guard)
//! and fails closed on mismatch / expiry / reuse.

use std::collections::BTreeMap;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::ai::tool::types::RiskTier;

/// Default confirmation ticket TTL (ADR-030 open question tuned to 5 minutes).
pub const TICKET_TTL_MS: i128 = 5 * 60 * 1000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ProposalStatus {
    Pending,
    Accepted,
    Rejected,
    Expired,
    Executed,
    Failed,
    Conflict,
}

impl ProposalStatus {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Pending => "pending",
            Self::Accepted => "accepted",
            Self::Rejected => "rejected",
            Self::Expired => "expired",
            Self::Executed => "executed",
            Self::Failed => "failed",
            Self::Conflict => "conflict",
        }
    }
}

/// Preconditions re-checked at execution time (TOCTOU guard).
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Preconditions {
    pub entity_kind: Option<String>,
    pub entity_id: Option<String>,
    pub project_id: Option<String>,
    /// Row `updated_at` must match before mutation.
    pub expected_updated_at: Option<String>,
    /// `sha256` of the chapter body before edit (ADR-031 protected content).
    pub expected_content_hash: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Ticket {
    pub ticket_id: String,
    pub proposal_id: String,
    pub args_hash: String,
    pub expires_at_ms: i128,
    pub one_shot: bool,
    pub used: bool,
    /// Extra-gated confirmation for DANGER (ADR-030 / 7-H).
    pub strong: bool,
}

/// Server-side proposal record. Never sent to the model.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Proposal {
    pub proposal_id: String,
    pub task_id: String,
    pub call_id: String,
    pub tool_id: String,
    pub risk_tier: RiskTier,
    pub arguments: Value,
    pub args_hash: String,
    pub project_id: Option<String>,
    pub human_summary: String,
    pub preview: Option<Value>,
    pub preconditions: Preconditions,
    pub status: ProposalStatus,
    pub created_at_ms: i128,
    pub ticket: Option<Ticket>,
}

/// Frontend-facing proposal summary (no ticket internals, no full args required).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ProposalView {
    pub proposal_id: String,
    pub tool_id: String,
    pub risk_tier: RiskTier,
    pub human_summary: String,
    pub project_id: Option<String>,
    pub preview: Option<Value>,
    pub status: ProposalStatus,
    pub requires_strong_confirm: bool,
    pub expires_at_ms: Option<i128>,
}

impl Proposal {
    pub fn view(&self) -> ProposalView {
        ProposalView {
            proposal_id: self.proposal_id.clone(),
            tool_id: self.tool_id.clone(),
            risk_tier: self.risk_tier,
            human_summary: self.human_summary.clone(),
            project_id: self.project_id.clone(),
            preview: self.preview.clone(),
            status: self.status,
            requires_strong_confirm: self.risk_tier == RiskTier::Danger,
            expires_at_ms: self.ticket.as_ref().map(|t| t.expires_at_ms),
        }
    }

    /// Mark accepted + mint a one-shot ticket bound to the canonical args hash.
    pub fn accept(&mut self, strong: bool) -> Ticket {
        let ticket = Ticket {
            ticket_id: Uuid::new_v4().to_string(),
            proposal_id: self.proposal_id.clone(),
            args_hash: self.args_hash.clone(),
            expires_at_ms: now_ms() + TICKET_TTL_MS,
            one_shot: true,
            used: false,
            strong,
        };
        self.status = ProposalStatus::Accepted;
        self.ticket = Some(ticket.clone());
        ticket
    }

    /// Validate an accept-time ticket. Returns a stable error reason on failure.
    pub fn validate_ticket(&self) -> Result<(), &'static str> {
        let Some(ticket) = self.ticket.as_ref() else {
            return Err("NO_TICKET");
        };
        if ticket.used {
            return Err("TICKET_ALREADY_USED");
        }
        if now_ms() > ticket.expires_at_ms {
            return Err("TICKET_EXPIRED");
        }
        // Recompute from the live arguments: detects any post-accept tampering
        // even if the stored `args_hash` field is unchanged (TOCTOU guard).
        if ticket.args_hash != args_hash(&self.arguments) {
            return Err("ARGS_CHANGED");
        }
        Ok(())
    }

    pub fn mark_used(&mut self) {
        if let Some(ticket) = self.ticket.as_mut() {
            ticket.used = true;
        }
    }

    pub fn is_expired(&self) -> bool {
        match self.ticket.as_ref() {
            Some(ticket) => now_ms() > ticket.expires_at_ms,
            None => false,
        }
    }
}

/// In-memory proposal store keyed by `proposal_id`.
#[derive(Debug, Default)]
pub struct ProposalManager {
    proposals: BTreeMap<String, Proposal>,
}

impl ProposalManager {
    pub fn insert(&mut self, proposal: Proposal) {
        self.proposals
            .insert(proposal.proposal_id.clone(), proposal);
    }

    pub fn get(&self, proposal_id: &str) -> Option<&Proposal> {
        self.proposals.get(proposal_id)
    }

    pub fn get_mut(&mut self, proposal_id: &str) -> Option<&mut Proposal> {
        self.proposals.get_mut(proposal_id)
    }

    pub fn take(&mut self, proposal_id: &str) -> Option<Proposal> {
        self.proposals.remove(proposal_id)
    }

    /// Drop proposals older than the ticket TTL that are still pending.
    pub fn prune_expired(&mut self) {
        let cutoff = now_ms() - TICKET_TTL_MS;
        self.proposals.retain(|_, proposal| {
            !(proposal.status == ProposalStatus::Pending && proposal.created_at_ms < cutoff)
        });
    }
}

/// Current unix time in milliseconds.
pub fn now_ms() -> i128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i128)
        .unwrap_or(0)
}

/// Canonical JSON: recursively sorted object keys, compact separators.
pub fn canonical_json(value: &Value) -> String {
    match value {
        Value::Object(map) => {
            let mut keys: Vec<&String> = map.keys().collect();
            keys.sort();
            let mut out = String::from("{");
            for (index, key) in keys.into_iter().enumerate() {
                if index > 0 {
                    out.push(',');
                }
                out.push_str(&serde_json::to_string(key).unwrap_or_default());
                out.push(':');
                let value = map.get(key).expect("key came from this map");
                out.push_str(&canonical_json(value));
            }
            out.push('}');
            out
        }
        Value::Array(items) => {
            let mut out = String::from("[");
            for (index, item) in items.iter().enumerate() {
                if index > 0 {
                    out.push(',');
                }
                out.push_str(&canonical_json(item));
            }
            out.push(']');
            out
        }
        other => serde_json::to_string(other).unwrap_or_default(),
    }
}

pub fn sha256_hex(input: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(input.as_bytes());
    let digest = hasher.finalize();
    let mut out = String::with_capacity(digest.len() * 2);
    for byte in digest {
        out.push_str(&format!("{byte:02x}"));
    }
    out
}

/// Stable hash of canonicalized arguments used to bind a ticket to a proposal.
pub fn args_hash(arguments: &Value) -> String {
    sha256_hex(&canonical_json(arguments))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn canonical_json_sorts_keys() {
        let a = json!({"b": 2, "a": 1});
        let b = json!({"a": 1, "b": 2});
        assert_eq!(canonical_json(&a), canonical_json(&b));
        assert_eq!(args_hash(&a), args_hash(&b));
    }

    #[test]
    fn sha256_is_stable() {
        assert_eq!(sha256_hex("hello"), sha256_hex("hello"));
        assert_ne!(sha256_hex("hello"), sha256_hex("world"));
    }

    fn sample_proposal() -> Proposal {
        let args = json!({"project_id": "p1", "name": "x"});
        Proposal {
            proposal_id: "prop1".into(),
            task_id: "task1".into(),
            call_id: "call1".into(),
            tool_id: "create_tag".into(),
            risk_tier: RiskTier::Write,
            args_hash: args_hash(&args),
            arguments: args,
            project_id: Some("p1".into()),
            human_summary: "Create tag".into(),
            preview: None,
            preconditions: Preconditions::default(),
            status: ProposalStatus::Pending,
            created_at_ms: now_ms(),
            ticket: None,
        }
    }

    #[test]
    fn accept_mints_one_shot_ticket() {
        let mut proposal = sample_proposal();
        let ticket = proposal.accept(false);
        assert!(ticket.one_shot);
        assert!(!ticket.used);
        assert_eq!(proposal.status, ProposalStatus::Accepted);
        assert!(proposal.validate_ticket().is_ok());
        proposal.mark_used();
        assert_eq!(proposal.validate_ticket(), Err("TICKET_ALREADY_USED"));
    }

    #[test]
    fn expired_ticket_rejected() {
        let mut proposal = sample_proposal();
        proposal.accept(false);
        if let Some(ticket) = proposal.ticket.as_mut() {
            ticket.expires_at_ms = now_ms() - 1;
        }
        assert_eq!(proposal.validate_ticket(), Err("TICKET_EXPIRED"));
    }

    #[test]
    fn arg_change_breaks_ticket() {
        let mut proposal = sample_proposal();
        proposal.accept(false);
        proposal.arguments = json!({"project_id": "p1", "name": "y"});
        assert_eq!(proposal.validate_ticket(), Err("ARGS_CHANGED"));
    }
}
