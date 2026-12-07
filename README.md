# FarLogin

[![CI](https://github.com/altgn007/FarLogin/actions/workflows/ci.yml/badge.svg)](https://github.com/altgn007/FarLogin/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

FarLogin opens a terminal in your browser on IoT and field devices that sit behind NAT or CGNAT, with no open ports, no VPN and no SSH server on the device.

![FarLogin demo: sign in, open a terminal on a device, add a new device, audit log](docs/assets/demo.gif)

## Quick start

```bash
docker compose up
```

Open **<http://localhost:8080>** and sign in as `admin` / `farlogin`. Pick a device and press
**Open terminal**.

That one command does the following, with nothing to install except Docker:

1. Generates a development CA, TLS certificates and NATS keys into a Docker volume.
2. Starts NATS with mandatory TLS and JWT authentication, PostgreSQL, the backend and the web UI.
3. Starts two demo agents (`edge-gateway-01`, `sensor-hub-02`) that act as IoT devices. On first
   start each one enrolls with a one-time token and receives NATS credentials that only cover
   its own subjects.

To add another device, press **+ Add device**. The UI shows a one-time token and a
ready-to-paste `docker run` command.

> The defaults (`admin` / `farlogin`, demo enrollment tokens) are for your own machine only.
> Before exposing the stack to a network, copy [`.env.example`](.env.example) to `.env` and
> change them.

## Why

Field devices are rarely reachable. They sit behind carrier-grade NAT, mobile routers and
firewalls you do not control. The usual workarounds each have a cost: port forwarding (an
open SSH port on the internet), a VPN on every device, or a vendor cloud.

FarLogin turns the connection around. The device makes **one outbound TLS connection** to
a message broker ([NATS](https://nats.io)) and keeps it open. When an operator opens a
terminal in the browser, keystrokes and output travel over that connection. The device
needs no inbound ports, no public IP and no SSH server.

## Architecture

```mermaid
flowchart LR
    subgraph Operator
        B["Browser<br/>React + xterm.js"]
    end
    subgraph Cloud["Server side (docker compose)"]
        W["nginx<br/>static UI, reverse proxy"]
        S["Backend<br/>NestJS"]
        DB[("PostgreSQL<br/>devices, sessions, audit")]
        N[("NATS<br/>TLS + JWT auth")]
    end
    subgraph Field["Field (behind NAT)"]
        A1["FLNode agent (Rust)<br/>edge-gateway-01"]
        A2["FLNode agent (Rust)<br/>sensor-hub-02"]
    end

    B -- "HTTPS: REST API<br/>WSS: terminal stream" --> W --> S
    S --- DB
    S -- "TLS, backend creds" --> N
    A1 -- "outbound TLS,<br/>device creds" --> N
    A2 -- "outbound TLS,<br/>device creds" --> N
    A1 -. "one-time enrollment (HTTPS)" .-> W
```

| Component | Role |
| --------- | ---- |
| [**FLNode**](agent/README.md) (`agent/`, Rust) | Runs on the device. Enrolls once, then keeps an outbound NATS connection, publishes heartbeats and runs shells in a PTY. One small binary, no listening ports. |
| [**Backend**](server/README.md) (`server/`, NestJS + PostgreSQL) | Sign-in, device registry, enrollment and NATS credential issuing, audit log, and the WebSocket ↔ NATS bridge for terminal sessions. |
| [**Web UI**](web/README.md) (`web/`, React + Vite + xterm.js) | Device list with live status, in-browser terminal, add device, session history, audit log. |
| **NATS** (`deploy/`) | Message broker between backend and devices; enforces TLS and per-device subject permissions. |

### Opening a terminal

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant S as Backend
    participant N as NATS
    participant A as FLNode (device)

    B->>S: WebSocket /ws/terminal<br/>{type: open, token, deviceId, cols, rows}
    S->>S: verify JWT, record session (audit)
    S->>N: request fl.dev.{id}.sess.open {session_id, cols, rows}
    N->>A: (outbound connection the device already holds)
    A->>A: spawn shell in a PTY
    A-->>S: reply {ok: true}
    S-->>B: {type: opened, sessionId}
    loop interactive session
        B->>S: keystrokes (binary frames)
        S->>N: fl.dev.{id}.sess.{sid}.in
        N->>A: input → PTY
        A->>N: fl.dev.{id}.sess.{sid}.out
        N->>S: output
        S-->>B: output (binary frames) → xterm.js
    end
    A->>N: fl.dev.{id}.sess.{sid}.exit {code}
    S-->>B: {type: exit, code}, session closed in the audit log
```

Every message a device can send or receive is under `fl.dev.<its id>.`, so one permission
rule set isolates devices from each other. The full wire protocol is in
[`docs/protocol.md`](docs/protocol.md).

## Security model

Each hop has its own protection; details, tested attacks and limits are in
[**docs/security.md**](docs/security.md).

- **Transport:** NATS refuses plain-text clients. Agents verify the server against the
  FarLogin CA and enroll over HTTPS. The dev CA's private key is deleted right after it signs.
- **Device identity:** every device generates its own Ed25519 key pair (NATS nkey). The
  private key never leaves the device. The backend signs a NATS user JWT for the public key
  with an account *signing* key.
- **Least privilege:** a device may only publish its own heartbeat and session output, and
  only subscribe to its own session subjects. Spying on, impersonating or opening a shell on
  another device is rejected by NATS. CI checks this on every push.
- **Enrollment:** tokens are one-time, short-lived and bound to a device ID. Only their
  SHA-256 hash is stored, and they are claimed atomically. Every failure returns the same
  `401` and the endpoint is rate-limited.
- **Users:** scrypt password hashing, short-lived JWTs, rate-limited sign-in, and an audit
  log of sign-ins, enrollments and terminal sessions.

**Known limitations:** no credential revocation yet, a single admin role, and the browser
token is kept in `localStorage`. See the [roadmap](#roadmap).

## Screenshots

| Devices | Terminal |
| ------- | -------- |
| ![Device list](docs/assets/screenshots/devices.png) | ![Terminal session](docs/assets/screenshots/terminal.png) |
| **Add device** (one-time token + install command) | **Audit log** |
| ![Add device](docs/assets/screenshots/add-device.png) | ![Audit log](docs/assets/screenshots/audit.png) |

## Other ways in

- Swagger UI: <http://localhost:3000/api/docs>
- The same UI over HTTPS: <https://localhost:8443> (self-signed dev CA)
- From a script, through the backend:
  `cd server && ADMIN_PASSWORD=farlogin node scripts/try-terminal.mjs edge-gateway-01 "uname -a"`
- Directly over NATS with `flterm`, see [`agent/`](agent/README.md#try-a-terminal-session-flterm)

## Development

| Path | Component | Checks |
| ---- | --------- | ------ |
| [`agent/`](agent/README.md) | FLNode agent (Rust, tokio, async-nats, portable-pty) | `cargo fmt --check`, `cargo clippy -- -D warnings`, `cargo test` |
| [`server/`](server/README.md) | Backend (NestJS 12, Prisma 7, PostgreSQL) | `npm run lint`, `npm run format:check`, `npm test`, `npm run test:e2e` |
| [`web/`](web/README.md) | Web UI (React 19, Vite 8, Tailwind 4, xterm.js) | `npm run lint`, `npm run format:check`, `npm test`, `npm run build` |
| [`deploy/`](deploy/README.md) | Docker Compose, NATS config, secret generation | `node deploy/smoke-test.mjs`, `sh deploy/check-permissions.sh` |

[GitHub Actions](.github/workflows/ci.yml) runs every check above on each push and pull
request. It then starts the whole stack with `docker compose` and runs two end-to-end
checks:

- **Smoke test:** sign-in, enrollment of both demo devices, a real terminal command with its
  exit code, and audit entries.
- **Permission test:** a device's credentials are denied on another device's subjects.

TypeScript is linted with [oxlint](https://oxc.rs) (type-aware) and formatted with Prettier;
oxlint came with the Nest and Vite scaffolds and runs in well under a second.

## Roadmap

- **Credential revocation:** push NATS revocations when a device is removed, or move to
  short-lived device JWTs that the agent renews.
- **Device management:** delete and rename devices, tags and groups, re-enrollment from the UI.
- **Access control:** roles, per-device or per-group permissions, MFA, SSO (OIDC).
- **Session recording:** store terminal output for playback and compliance.
- **Safer browser auth:** `HttpOnly` session cookie instead of `localStorage`.
- **Agent:** prebuilt binaries for ARM (Raspberry Pi), a systemd unit, a non-root shell user,
  and file transfer.
- **Scale:** NATS cluster or leaf nodes per region, more than one backend instance.

## License

[MIT](LICENSE)
