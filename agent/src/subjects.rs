//! NATS subject names used by the agent (see `docs/protocol.md`).
//!
//! Every subject a device uses starts with `fl.dev.<deviceId>.`, so a single
//! permission rule (`fl.dev.<deviceId>.>`) can confine a device to its own
//! traffic. Session subjects are nested under the device for the same reason:
//! a device must never be able to read keystrokes of another device's session.

/// Agent → server: periodic device status.
pub fn heartbeat(device_id: &str) -> String {
    format!("fl.dev.{device_id}.heartbeat")
}

/// Server → agent (request/reply): open a terminal session.
pub fn session_open(device_id: &str) -> String {
    format!("fl.dev.{device_id}.sess.open")
}

/// Prefix of all subjects belonging to one session:
/// `<prefix>.in`, `.resize`, `.close` (server → agent) and `.out`, `.exit` (agent → server).
pub fn session_prefix(device_id: &str, session_id: &str) -> String {
    format!("fl.dev.{device_id}.sess.{session_id}")
}

/// Whether `token` can be used as one token of a subject: non-empty, at most
/// 64 characters, no `.` separator, no `*` / `>` wildcards, no whitespace.
pub fn is_valid_token(token: &str) -> bool {
    (1..=64).contains(&token.len())
        && token
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_subjects() {
        assert_eq!(heartbeat("edge-01"), "fl.dev.edge-01.heartbeat");
        assert_eq!(session_open("edge-01"), "fl.dev.edge-01.sess.open");
        assert_eq!(session_prefix("edge-01", "s1"), "fl.dev.edge-01.sess.s1");
    }

    #[test]
    fn validates_tokens() {
        for bad in ["", "a.b", "dev*", "dev>", "has space", &"x".repeat(65)] {
            assert!(!is_valid_token(bad), "{bad:?} should be rejected");
        }
        assert!(is_valid_token("edge-gateway_01"));
    }
}
