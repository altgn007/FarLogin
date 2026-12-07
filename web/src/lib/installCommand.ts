import type { Enrollment } from '../api/types';

/** Same rule as the server and agent: the ID becomes a NATS subject token. */
export const DEVICE_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/** Wraps a value in single quotes for POSIX shells. */
export function shellQuote(value: string): string {
  return /^[A-Za-z0-9_./:@=-]+$/.test(value)
    ? value
    : `'${value.replaceAll("'", String.raw`'\''`)}'`;
}

/** Shell line continuation, so long commands stay readable. */
const LINE_BREAK = ' \\\n  ';

const env = (e: Enrollment, caFile: string) => [
  ['FL_DEVICE_ID', e.deviceId],
  ['FL_ENROLL_URL', e.enrollUrl],
  ['FL_ENROLL_TOKEN', e.token],
  ['FL_NATS_URL', e.natsUrl],
  ['FL_CA_FILE', caFile],
];

/**
 * Runs the agent in a container next to the docker compose demo: same network,
 * and the CA certificate comes straight from the demo's secrets volume.
 */
export function dockerInstallCommand(e: Enrollment): string {
  const lines = [
    `docker run -d --name ${shellQuote(`flnode-${e.deviceId}`)} --restart unless-stopped`,
    '--network farlogin_default',
    ...env(e, '/etc/flnode/ca/ca.pem').map(([k, v]) => `-e ${k}=${shellQuote(v)}`),
    `-v ${shellQuote(`flnode-${e.deviceId}`)}:/var/lib/flnode`,
    '--mount type=volume,src=farlogin_secrets,dst=/etc/flnode/ca,volume-subpath=public,readonly',
    'farlogin/flnode:dev',
  ];
  return lines.join(LINE_BREAK);
}

/** Runs the agent binary directly on a Linux device (ca.pem copied there first). */
export function binaryInstallCommand(e: Enrollment): string {
  const lines = [
    'sudo env',
    ...env(e, '/etc/flnode/ca.pem').map(([k, v]) => `${k}=${shellQuote(v)}`),
    'flnode',
  ];
  return lines.join(LINE_BREAK);
}
