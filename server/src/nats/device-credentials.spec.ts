import { decode } from '@nats-io/jwt';
import { createAccount, createUser } from '@nats-io/nkeys';
import {
  devicePermissions,
  isUserPublicKey,
  issueDeviceJwt,
  loadSigningKey,
} from './device-credentials.js';

const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

describe('device credentials', () => {
  it('scopes a device to its own subjects', () => {
    const perms = devicePermissions('dev-1');
    expect(perms.pub.allow).toEqual([
      'fl.dev.dev-1.heartbeat',
      'fl.dev.dev-1.sess.*.out',
      'fl.dev.dev-1.sess.*.exit',
    ]);
    expect(perms.sub.allow).toEqual(['fl.dev.dev-1.sess.>']);
    expect(perms.resp.max).toBe(1);
  });

  it('accepts only user public keys', () => {
    expect(isUserPublicKey(createUser().getPublicKey())).toBe(true);
    expect(isUserPublicKey(createAccount().getPublicKey())).toBe(false);
    expect(isUserPublicKey('UNOTAKEY')).toBe(false);
  });

  it('loads an account seed and rejects other seeds', () => {
    const account = createAccount();
    expect(loadSigningKey(`${text(account.getSeed())}\n`).getPublicKey()).toBe(
      account.getPublicKey(),
    );
    expect(() => loadSigningKey(text(createUser().getSeed()))).toThrow(/account seed/);
  });

  it('issues a JWT for the device key, signed by the signing key', async () => {
    const signer = createAccount();
    const account = createAccount().getPublicKey();
    const device = createUser().getPublicKey();

    const jwt = await issueDeviceJwt('dev-1', device, signer, account);
    const claims = decode<{ issuer_account: string; pub?: { allow: string[] } }>(jwt);

    expect(claims.sub).toBe(device);
    expect(claims.iss).toBe(signer.getPublicKey());
    expect(claims.name).toBe('dev-1');
    expect(claims.nats.issuer_account).toBe(account);
    expect(claims.nats.pub?.allow).toContain('fl.dev.dev-1.heartbeat');
  });
});
