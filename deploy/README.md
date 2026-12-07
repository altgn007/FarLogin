# deploy

Infrastructure for running FarLogin locally.

- `docker-compose.yml` — all services: NATS, PostgreSQL, the backend, the web UI (nginx, port 8080) and two demo agents ("fake IoT devices"). Included by the root `compose.yaml`.
- Settings can be overridden in a root `.env` file; see [`../.env.example`](../.env.example).
- `nats/nats.conf` — NATS server configuration.

## Run

From the repository root:

```bash
docker compose up -d --build
docker compose ps
```

NATS monitoring: <http://localhost:8222>

To use the NATS CLI without installing it, run it from the `nats-box` image on the same network:

```bash
docker run --rm -it --network farlogin_default natsio/nats-box nats -s nats://nats:4222 sub ">"
```
