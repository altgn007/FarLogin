//! Small helpers for reading information about the host system.

/// Full hostname as reported by the OS.
pub fn hostname() -> String {
    gethostname::gethostname().to_string_lossy().into_owned()
}

/// Hostname without the domain part (`edge01.example.com` → `edge01`).
/// Used as the default device ID because dots are not allowed in a NATS subject token.
pub fn short_hostname() -> String {
    let full = hostname();
    full.split('.').next().unwrap_or_default().to_owned()
}

/// Seconds since the system booted (Linux only; `None` elsewhere).
pub fn uptime_secs() -> Option<u64> {
    let text = std::fs::read_to_string("/proc/uptime").ok()?;
    parse_proc_uptime(&text)
}

/// Human-readable OS name, e.g. "Debian GNU/Linux 13 (trixie)" (Linux only).
pub fn os_pretty_name() -> Option<String> {
    let text = std::fs::read_to_string("/etc/os-release").ok()?;
    parse_os_release_pretty_name(&text)
}

/// `/proc/uptime` looks like `"12345.67 54321.00"`: uptime and idle time in seconds.
fn parse_proc_uptime(text: &str) -> Option<u64> {
    let uptime: f64 = text.split_whitespace().next()?.parse().ok()?;
    Some(uptime as u64)
}

/// Extracts `PRETTY_NAME` from the `KEY=value` lines of `/etc/os-release`.
fn parse_os_release_pretty_name(text: &str) -> Option<String> {
    text.lines()
        .find_map(|line| line.strip_prefix("PRETTY_NAME="))
        .map(|value| value.trim_matches('"').to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_proc_uptime() {
        assert_eq!(parse_proc_uptime("3600.99 7000.10\n"), Some(3600));
        assert_eq!(parse_proc_uptime("garbage"), None);
        assert_eq!(parse_proc_uptime(""), None);
    }

    #[test]
    fn parses_os_release_pretty_name() {
        let text =
            "NAME=\"Debian GNU/Linux\"\nPRETTY_NAME=\"Debian GNU/Linux 13 (trixie)\"\nID=debian\n";
        assert_eq!(
            parse_os_release_pretty_name(text).as_deref(),
            Some("Debian GNU/Linux 13 (trixie)")
        );
        assert_eq!(parse_os_release_pretty_name("ID=debian"), None);
    }
}
