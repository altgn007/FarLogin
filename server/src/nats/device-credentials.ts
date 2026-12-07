import { encodeUser } from '@nats-io/jwt';
import { fromPublic, fromSeed, type KeyPair } from '@nats-io/nkeys';

/** Response permissions are a JWT duration, in nanoseconds. */
const REPLY_WINDOW_NS = 10 * 1_000_000_000;

/**
 * NATS permissions of a device: it may only talk on its own subjects.
 *
 * - publish: its heartbeat and the output/exit of its own sessions
 * - subscribe: open requests and session input for itself
 * - `resp`: it may answer the requests it receives (the open request's reply
 *   inbox), once, within 10 s, without a general right to publish to inboxes
 *
 * Everything else, including other devices' subjects, is denied by NATS.
 */
export function devicePermissions(deviceId: string) {
  const prefix = `fl.dev.${deviceId}`;
  return {
    pub: { allow: [`${prefix}.heartbeat`, `${prefix}.sess.*.out`, `${prefix}.sess.*.exit`] },
    sub: { allow: [`${prefix}.sess.>`] },
    resp: { max: 1, ttl: REPLY_WINDOW_NS },
  };
}

/** Loads the account signing key (an "SA..." seed) from its file contents. */
export function loadSigningKey(seed: string): KeyPair {
  const signer = fromSeed(new TextEncoder().encode(seed.trim()));
  if (!signer.getPublicKey().startsWith('A')) {
    throw new Error('NATS_ACCOUNT_SIGNING_KEY_FILE must contain an account seed (SA...)');
  }
  return signer;
}

/** Checks that `publicKey` is a well-formed NATS user public key ("U..."). */
export function isUserPublicKey(publicKey: string): boolean {
  try {
    return publicKey.startsWith('U') && fromPublic(publicKey).getPublicKey() === publicKey;
  } catch {
    return false;
  }
}

/**
 * Issues a user JWT for a device's own public key. The device keeps the
 * matching private key; the JWT alone is useless without it.
 */
export function issueDeviceJwt(
  deviceId: string,
  devicePublicKey: string,
  signer: KeyPair,
  accountPublicKey: string,
): Promise<string> {
  return encodeUser(deviceId, devicePublicKey, signer, {
    // Signed by a signing key, so NATS needs to know which account it belongs to.
    issuer_account: accountPublicKey,
    ...devicePermissions(deviceId),
  });
}
