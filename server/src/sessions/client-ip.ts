import type { IncomingMessage } from 'node:http';

/**
 * The client's IP address for the audit log.
 *
 * Behind a reverse proxy (nginx in docker compose) the TCP peer is the proxy, and
 * the real client is in `X-Forwarded-For`. That header is only trusted when
 * `trustProxy` is set: anyone talking to the server directly could send a fake
 * one. nginx *appends* the address it saw, so the last entry is the one the
 * proxy vouches for; earlier entries come from the client and may be forged.
 */
export function clientIp(request: IncomingMessage, trustProxy: boolean): string | null {
  const forwarded = request.headers['x-forwarded-for'];
  const header = Array.isArray(forwarded) ? forwarded.join(',') : forwarded;
  const fromProxy = trustProxy ? header?.split(',').at(-1)?.trim() : undefined;
  const ip = fromProxy || request.socket.remoteAddress;
  // Show IPv4 clients of a dual-stack socket as plain IPv4 ("::ffff:1.2.3.4" → "1.2.3.4").
  return ip ? ip.replace(/^::ffff:/, '') : null;
}
