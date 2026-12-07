# One-shot container that creates development secrets (see setup.sh).
# nats-box ships nsc and nk; openssl is added for the TLS certificates.
FROM natsio/nats-box:latest
RUN apk add --no-cache openssl
COPY setup.sh /usr/local/bin/setup.sh
ENTRYPOINT ["sh", "/usr/local/bin/setup.sh"]
