//! NATS subject names used by the agent.
//!
//! Keeping them in one place makes the protocol easy to review and keeps the
//! agent in sync with the server (see the subject table in the root README).

/// Agent → server: periodic device status.
pub fn heartbeat(device_id: &str) -> String {
    format!("fl.dev.{device_id}.heartbeat")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_heartbeat_subject() {
        assert_eq!(heartbeat("edge-01"), "fl.dev.edge-01.heartbeat");
    }
}
