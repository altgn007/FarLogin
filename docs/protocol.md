# FarLogin protocols

1. [NATS: server ↔ device](#subjects)
2. [WebSocket: browser ↔ server](#browser--server-websocket)
3. [Enrollment: device → server (HTTPS)](#enrollment-device--server-https)

All traffic between the backend and a device (FLNode agent) goes through NATS.
Every subject used by a device starts with `fl.dev.<deviceId>.`, so one permission
rule set confines a device to its own traffic (see [security.md](security.md#3-authorization-a-device-can-only-touch-its-own-subjects)).
Session subjects are nested under the device for the same reason: no device can
subscribe to another device's keystrokes or output.

`<deviceId>` and `<sessionId>` are single subject tokens: 1–64 characters from `[A-Za-z0-9_-]`.

## Subjects

| Subject                                   | Direction        | Payload                                         |
| ----------------------------------------- | ---------------- | ----------------------------------------------- |
| `fl.dev.<deviceId>.heartbeat`             | agent → server   | JSON [heartbeat](#heartbeat)                    |
| `fl.dev.<deviceId>.sess.open`             | server → agent   | request/reply, JSON [open](#open-a-session)     |
| `fl.dev.<deviceId>.sess.<sessionId>.in`   | server → agent   | raw bytes (keyboard input)                      |
| `fl.dev.<deviceId>.sess.<sessionId>.out`  | agent → server   | raw bytes (terminal output)                     |
| `fl.dev.<deviceId>.sess.<sessionId>.resize` | server → agent | JSON `{"cols": 132, "rows": 40}`                |
| `fl.dev.<deviceId>.sess.<sessionId>.close`  | server → agent | empty — terminates the shell                    |
| `fl.dev.<deviceId>.sess.<sessionId>.exit`   | agent → server | JSON `{"code": 0}` — shell has exited           |

Terminal data is sent as raw bytes (no JSON/base64 wrapping): it is the hot path,
and NATS payloads are binary-safe.

## Heartbeat

Published every `heartbeat_interval_secs` (default 10 s):

```json
{
  "device_id": "edge-gateway-01",
  "hostname": "edge-gateway-01",
  "os": "linux",
  "os_version": "Debian GNU/Linux 13 (trixie)",
  "arch": "x86_64",
  "uptime_secs": 821,
  "agent_version": "0.1.0",
  "sent_at_ms": 1796639054534
}
```

## Open a session

The **server** chooses the session ID. Request:

```json
{ "session_id": "3f2a9c1e", "cols": 80, "rows": 24 }
```

`cols`/`rows` are optional (default 80×24, max 1000). Reply:

```json
{ "ok": true }
{ "ok": false, "error": "too many concurrent sessions (max 4)" }
```

If no agent is listening, NATS answers immediately with *no responders* — the device is offline.

### Ordering rules

1. The server subscribes to `.out` and `.exit` **before** sending the open request,
   so the first prompt is not lost.
2. The agent subscribes to `.in`/`.resize`/`.close` **before** replying `ok`,
   so input sent right after the reply is not lost.
3. The agent uses one wildcard subscription (`…sess.<sessionId>.*`) for all control
   messages, which preserves their order (e.g. typed input arrives before a close).

## Sequence

```mermaid
sequenceDiagram
    participant S as Server
    participant N as NATS
    participant A as FLNode agent
    S->>N: SUB fl.dev.D.sess.S.out / .exit
    S->>N: REQ fl.dev.D.sess.open {session_id: S}
    N->>A: open request
    A->>A: spawn shell in PTY, SUB fl.dev.D.sess.S.*
    A-->>S: {"ok": true}
    S->>A: .in  "ls\r"
    A->>S: .out "file1 file2 ..."
    S->>A: .close
    A->>S: .exit {"code": 1}
```

## Browser ↔ server (WebSocket)

Endpoint: `ws://<host>/ws/terminal`. Binary frames carry raw terminal bytes in both
directions; text frames carry JSON control messages.

Browsers cannot set an `Authorization` header on a WebSocket, and a token in the URL
would end up in access logs, so the JWT travels in the **first message**:

| Direction        | Frame  | Message                                                                 |
| ---------------- | ------ | ----------------------------------------------------------------------- |
| browser → server | text   | `{"type":"open","token":"<jwt>","deviceId":"edge-gateway-01","cols":120,"rows":32}` — must come within 10 s |
| server → browser | text   | `{"type":"opened","sessionId":"<uuid>"}`                                |
| browser → server | binary | keyboard input                                                          |
| browser → server | text   | `{"type":"resize","cols":132,"rows":40}`                                |
| server → browser | binary | terminal output                                                         |
| server → browser | text   | `{"type":"exit","code":0}`, then the server closes with code 1000       |
| server → browser | text   | `{"type":"error","message":"..."}`, then the server closes with a code below |

Closing the WebSocket ends the shell on the device.

| Close code | Meaning                                  |
| ---------- | ---------------------------------------- |
| 1000       | Shell exited normally                    |
| 4400       | Malformed or missing open message        |
| 4401       | Invalid or expired token                 |
| 4404       | Unknown, offline or refusing device      |
| 4500       | Internal server error                    |

Every session is recorded in the `TerminalSession` table (user, device, client IP,
start, end, exit code) and listed by `GET /api/sessions`.

## Enrollment: device → server (HTTPS)

A device without credentials enrolls once. The admin creates a token with
`POST /api/enrollments {"deviceId"}` (signed in); the agent then calls:

```http
POST /api/enroll
Content-Type: application/json

{ "token": "flt_…", "deviceId": "edge-gateway-03", "publicKey": "UB…" }
```

`publicKey` is the agent's freshly generated NATS user public key. The answer:

```json
{ "deviceId": "edge-gateway-03", "jwt": "eyJ0eXAiOiJKV1Qi…", "natsUrl": "tls://nats:4222" }
```

The agent combines the JWT with its private seed into a standard `.creds` file and
connects to NATS with it. Any failure is a plain `401`; too many attempts get `429`.
