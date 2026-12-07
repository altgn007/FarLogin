# syntax=docker/dockerfile:1

# ---- Build stage ---------------------------------------------------------
FROM rust:1-slim-trixie AS build
WORKDIR /src
COPY Cargo.toml Cargo.lock ./
COPY src ./src
# Cache mounts keep the crate registry and build artifacts between builds,
# so rebuilding after a code change only recompiles FLNode itself.
RUN --mount=type=cache,target=/usr/local/cargo/registry \
    --mount=type=cache,target=/src/target \
    cargo build --release --locked && cp target/release/flnode /usr/local/bin/flnode

# ---- Runtime stage -------------------------------------------------------
# A plain Debian image plays the role of a "fake IoT device": it has a real
# shell and the usual tools (ls, top, ps) for the terminal demo.
FROM debian:trixie-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends procps nano less ca-certificates \
    && rm -rf /var/lib/apt/lists/*
COPY --from=build /usr/local/bin/flnode /usr/local/bin/flnode
ENTRYPOINT ["flnode"]
