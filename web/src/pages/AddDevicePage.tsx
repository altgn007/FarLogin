import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router';
import { api } from '../api/client';
import type { Enrollment } from '../api/types';
import { CopyBlock } from '../components/CopyBlock';
import { formatDateTime } from '../lib/format';
import {
  binaryInstallCommand,
  DEVICE_ID_PATTERN,
  dockerInstallCommand,
} from '../lib/installCommand';

export function AddDevicePage() {
  const [deviceId, setDeviceId] = useState('');
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const valid = DEVICE_ID_PATTERN.test(deviceId);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!valid) return;
    setBusy(true);
    setError(null);
    try {
      setEnrollment(await api.createEnrollment(deviceId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the token');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="max-w-3xl">
      <Link to="/" className="text-sm text-zinc-400 hover:text-zinc-100">
        ← Devices
      </Link>
      <h1 className="mt-2 text-2xl font-semibold">Add device</h1>
      <p className="mt-1 text-sm text-zinc-400">
        Creates a one-time enrollment token. The agent uses it once to get its own NATS credentials;
        the device&apos;s private key never leaves the device.
      </p>

      {!enrollment ? (
        <form onSubmit={onSubmit} className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="block flex-1">
            <span className="text-sm text-zinc-400">Device ID</span>
            <input
              value={deviceId}
              onChange={(e) => setDeviceId(e.target.value.trim())}
              placeholder="edge-gateway-03"
              autoFocus
              className="mt-1 block w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-sm outline-none focus:border-emerald-500"
            />
            <span className="mt-1 block text-xs text-zinc-500">
              Letters, digits, “-” and “_”, up to 64 characters.
            </span>
          </label>
          <button
            type="submit"
            disabled={!valid || busy}
            className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-emerald-500 disabled:opacity-40 sm:mb-5"
          >
            {busy ? 'Creating…' : 'Create token'}
          </button>
        </form>
      ) : (
        <div className="mt-6 flex flex-col gap-4">
          <div className="rounded-lg border border-amber-900/60 bg-amber-950/30 px-4 py-3 text-sm text-amber-200">
            Copy the token now: it is shown only once and expires{' '}
            <strong>{formatDateTime(enrollment.expiresAt)}</strong>. It works for{' '}
            <span className="font-mono">{enrollment.deviceId}</span> only, and only once.
          </div>
          <CopyBlock label="Enrollment token" text={enrollment.token} />
          <CopyBlock
            label="Docker (next to the docker compose demo)"
            text={dockerInstallCommand(enrollment)}
          />
          <CopyBlock
            label="Linux device (flnode binary, with ca.pem copied to /etc/flnode)"
            text={binaryInstallCommand(enrollment)}
          />
          <p className="text-sm text-zinc-400">
            The device appears in the list after it enrolls and sends its first heartbeat.{' '}
            <button
              onClick={() => {
                setEnrollment(null);
                setDeviceId('');
              }}
              className="text-emerald-400 hover:underline"
            >
              Add another device
            </button>
          </p>
        </div>
      )}

      {error && (
        <p className="mt-4 rounded-md border border-red-900 bg-red-950/40 px-3 py-2 text-sm text-red-300">
          {error}
        </p>
      )}
    </section>
  );
}
