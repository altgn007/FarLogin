# Security model

FarLogin gives a browser a root shell on remote devices. A mistake here hands someone
else that shell, so this page lists what protects each hop, what was tested, and what
the prototype does **not** do yet.

```mermaid
flowchart LR
    B[Browser] -- "HTTPS / WSS<br/>JWT (8 h)" --> W[nginx]
    W --> S[Backend]
    S -- "TLS + backend creds<br/>pub/sub fl.>" --> N[(NATS)]
    A[FLNode agent] -- "TLS + device creds<br/>only fl.dev.&lt;id&gt;.…" --> N
    A -. "one-time enrollment<br/>HTTPS, verified with CA" .-> W
```

## Layers

### 1. Transport: TLS everywhere a device talks

- **NATS requires TLS** (`tls {}` block in [`nats.conf`](../deploy/nats/nats.conf)).
  A plain-text client is refused; the agent also sets `require_tls(true)` so a
  misconfigured URL can never fall back to plain text.
- Agents verify the server certificate against the FarLogin CA (`FL_CA_FILE`).
  Without it, the TLS handshake fails (`UnknownIssuer`) and the agent keeps retrying,
  which was tested.
- Enrollment (`POST /api/enroll`) runs over HTTPS on port 8443, verified with the same CA.
- The dev CA is created by the `setup` container ([`setup.sh`](../deploy/setup/setup.sh)).
  Its **private key is deleted right after signing** the server certificate, so even a
  leaked secrets volume cannot mint new certificates.

### 2. Device identity: NATS JWT + nkeys (operator mode)

- NATS runs in **operator mode**: it trusts the operator key, the operator signs the
  `FARLOGIN` account, and users must present a JWT signed by that account.
- Each device has its **own Ed25519 key pair (nkey), generated on the device**. The
  private key (seed) never leaves it; it proves possession at every connect by signing
  the server's nonce.
- The backend holds an **account signing key** (not the account's identity key) to issue
  device JWTs. A signing key can be rotated or revoked on the account without changing
  the account itself.

### 3. Authorization: a device can only touch its own subjects

Every device JWT carries these permissions ([`device-credentials.ts`](../server/src/nats/device-credentials.ts)):

| Permission | Subjects |
| ---------- | -------- |
| publish    | `fl.dev.<id>.heartbeat`, `fl.dev.<id>.sess.*.out`, `fl.dev.<id>.sess.*.exit` |
| subscribe  | `fl.dev.<id>.sess.>` |
| reply      | the reply inbox of a request it received, once, within 10 s (`resp`) |

Tested with a real device's credentials against the running stack:

| Attempt with `edge-gateway-01`'s creds                 | Result |
| ------------------------------------------------------- | ------ |
| Subscribe to `fl.dev.sensor-hub-02.sess.>` (spy on keystrokes) | `Permissions Violation` |
| Publish `fl.dev.sensor-hub-02.heartbeat` (impersonate)   | `Permissions Violation` |
| Request `fl.dev.sensor-hub-02.sess.open` (open a shell)  | `Permissions Violation` |
| Publish its own heartbeat                               | allowed |

A compromised device can therefore not reach any other device, and cannot open
sessions at all: only the backend user may publish `…sess.open`.

### 4. Enrollment: one-time, short-lived, bound to a device ID

1. An admin creates a token for a device ID in the UI ("Add device").
2. The server stores only **SHA-256(token)** with the device ID, creator and an expiry
   (default 1 h). The token is shown once.
3. The agent generates its key pair and sends `{token, deviceId, publicKey}`.
4. The server **claims the token in one conditional `UPDATE`**
   (`WHERE hash = ? AND device_id = ? AND used_at IS NULL AND expires_at > now()`),
   so two parallel requests cannot both win. The device row and its public key are
   written in the same transaction.
5. The server returns a JWT for that public key. The agent saves `.creds` with mode `0600`.

Every failure (unknown, used, expired token, wrong device ID, invalid key, key owned by
another device) returns the **same `401`**, so the endpoint does not reveal which part
was wrong. Enrollment is rate-limited (10/min per IP) and every attempt is audited.
The agent stops on a `401` instead of retrying, so a bad token does not flood the log.

### 5. Users: sign-in, tokens, rate limits, audit

- Passwords are hashed with **scrypt**; an unknown user is checked against a dummy hash
  so response time does not reveal which usernames exist.
- The API uses short-lived **HS256 JWTs** (`JWT_SECRET` ≥ 32 chars, 8 h by default).
- Sign-in is **rate-limited** (10/min per IP). Behind nginx, `TRUST_PROXY=true` makes the
  server use the client address nginx reports, not the proxy's.
- The **audit log** (`/audit` in the UI) records `auth.login`, `auth.login_failed`,
  `enrollment.created`, `enrollment.rejected` and `device.enrolled` with user, device and
  IP. Terminal sessions (who, which device, when, exit code) are in `/sessions`.

## Secrets

Nothing secret is in the repository. The `setup` container generates all keys and
certificates into a Docker volume on first start; each service mounts only the
subdirectory it needs (`volume.subpath`), read-only:

| Subdirectory | Contents | Used by |
| ------------ | -------- | ------- |
| `public/`    | CA certificate | agents |
| `nats/`      | server cert + key, resolver config (operator/account JWTs) | NATS |
| `web/`       | server cert + key | nginx |
| `server/`    | CA cert, backend creds, account public key, account signing key | backend |

`docker compose down -v` deletes the volume, and with it every key and enrolled device.

## Known limitations (prototype)

These are deliberate scope cuts, not oversights:

- **No revocation yet.** Device JWTs do not expire, and deleting a device does not cut
  its NATS access. The fix is to push a revocation for the device's public key to the
  account JWT (NATS supports this natively), or to issue short-lived JWTs that the agent
  renews.
- **Re-enrollment replaces the key** of an existing device ID, but the old JWT stays valid
  until revocation exists.
- **Browser token in `localStorage`** is readable by any script that runs on the page
  (XSS). An `HttpOnly`, `SameSite` session cookie would be safer; the strict React
  rendering and no third-party scripts limit the risk for now.
- **Single admin role.** Every signed-in user can reach every device; there is no RBAC
  or per-device access policy, and no MFA.
- **Self-signed dev CA.** Production would use a real PKI (or ACME for the web endpoint)
  and keep the account signing key in a KMS/HSM instead of a file.
- **Demo defaults.** Without a `.env`, the stack uses known passwords and two
  well-known demo enrollment tokens (`DEMO_ENROLLMENT_TOKENS`). Fine on your own
  machine, never on a network. Port 8080 serves plain HTTP for the local demo.
- **Shell as root.** The demo agents run as root inside their containers; on a real
  device the agent should run as a dedicated user, with the shell user configurable.
- **Session recording** (keystroke/output logs) is not implemented; only session
  metadata is audited.
