import { Link } from 'react-router';
import { api } from '../api/client';
import { StatusBadge } from '../components/StatusBadge';
import { formatDuration, timeAgo } from '../lib/format';
import { usePolling } from '../lib/usePolling';

const REFRESH_MS = 5000;

export function DevicesPage() {
  const { data: devices, error, loading } = usePolling(api.devices, REFRESH_MS);
  const onlineCount = devices?.filter((d) => d.online).length ?? 0;

  return (
    <section>
      <div className="mb-6 flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Devices</h1>
          <p className="mt-1 text-sm text-zinc-400">
            {devices ? `${onlineCount} of ${devices.length} online` : 'Loading…'}
          </p>
        </div>
        <Link
          to="/devices/new"
          className="rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-medium whitespace-nowrap text-white transition hover:bg-emerald-500"
        >
          + Add device
        </Link>
      </div>

      {error && (
        <p className="mb-4 rounded-md border border-red-900 bg-red-950/40 px-3 py-2 text-sm text-red-300">
          Could not load devices: {error.message}
        </p>
      )}

      {!loading && devices?.length === 0 && (
        <div className="rounded-xl border border-dashed border-zinc-800 p-10 text-center text-zinc-400">
          No devices yet. Use “Add device” to create an enrollment token for an FLNode agent.
        </div>
      )}

      {devices && devices.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-zinc-800">
          <table className="w-full text-left text-sm">
            <thead className="bg-zinc-900 text-xs tracking-wide text-zinc-400 uppercase">
              <tr>
                <th className="px-4 py-3 font-medium">Device</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="hidden px-4 py-3 font-medium md:table-cell">System</th>
                <th className="hidden px-4 py-3 font-medium lg:table-cell">Uptime</th>
                <th className="hidden px-4 py-3 font-medium sm:table-cell">Last seen</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800">
              {devices.map((device) => (
                <tr key={device.id} className="transition hover:bg-zinc-900/60">
                  <td className="px-4 py-3">
                    <Link
                      to={`/devices/${device.id}`}
                      className="font-medium whitespace-nowrap hover:text-emerald-400"
                    >
                      {device.id}
                    </Link>
                    <div className="font-mono text-xs text-zinc-500">
                      {device.hostname ?? 'waiting for first heartbeat'}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge online={device.online} />
                  </td>
                  <td className="hidden px-4 py-3 text-zinc-300 md:table-cell">
                    {device.osVersion ?? device.os ?? '—'}
                    {device.agentVersion && (
                      <div className="text-xs text-zinc-500">
                        {device.arch} · agent {device.agentVersion}
                      </div>
                    )}
                  </td>
                  <td className="hidden px-4 py-3 text-zinc-300 lg:table-cell">
                    {device.uptimeSecs != null ? formatDuration(device.uptimeSecs) : '—'}
                  </td>
                  <td className="hidden px-4 py-3 text-zinc-400 sm:table-cell">
                    {device.lastSeenAt ? timeAgo(device.lastSeenAt) : 'never'}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      to={`/devices/${device.id}`}
                      className="inline-flex items-center gap-1 rounded-md border border-zinc-700 px-3 py-1 font-mono text-xs whitespace-nowrap text-zinc-200 transition hover:border-emerald-500 hover:text-emerald-400"
                    >
                      &gt;_ Terminal
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
