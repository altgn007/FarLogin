import type { Msg } from '@nats-io/transport-node';
import type { NatsService } from '../nats/nats.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { DevicesService } from './devices.service.js';

/** Wires DevicesService to a fake NATS subscription and a fake device table. */
function setup(enrolled: string[]) {
  const updates: { where: { id: string }; data: Record<string, unknown> }[] = [];
  let deliver: (msg: Msg) => void = () => undefined;

  const prisma = {
    device: {
      updateMany: (args: { where: { id: string }; data: Record<string, unknown> }) => {
        updates.push(args);
        return Promise.resolve({ count: enrolled.includes(args.where.id) ? 1 : 0 });
      },
    },
  };
  const nats = {
    connection: {
      subscribe: (_subject: string, opts: { callback: (err: Error | null, msg: Msg) => void }) => {
        deliver = (msg) => opts.callback(null, msg);
      },
    },
  };
  const service = new DevicesService(
    prisma as unknown as PrismaService,
    nats as unknown as NatsService,
    { get: () => 30 } as never,
  );
  service.onModuleInit();

  const send = async (subject: string, payload: unknown) => {
    deliver({ subject, json: () => payload } as unknown as Msg);
    await new Promise((resolve) => setImmediate(resolve));
  };
  return { send, updates };
}

const heartbeat = (deviceId: string) => ({
  device_id: deviceId,
  hostname: deviceId,
  os: 'linux',
  arch: 'x86_64',
  agent_version: '0.1.0',
});

describe('DevicesService heartbeats', () => {
  it('updates only enrolled devices, stamped with the server time', async () => {
    const { send, updates } = setup(['dev-1']);
    const before = Date.now();

    await send('fl.dev.dev-1.heartbeat', heartbeat('dev-1'));

    expect(updates).toHaveLength(1);
    expect(updates[0].where).toEqual({ id: 'dev-1', enrolledAt: { not: null } });
    expect((updates[0].data.lastSeenAt as Date).getTime()).toBeGreaterThanOrEqual(before);
  });

  it('ignores a heartbeat whose payload names another device', async () => {
    const { send, updates } = setup(['dev-1', 'dev-2']);
    await send('fl.dev.dev-1.heartbeat', heartbeat('dev-2'));
    expect(updates).toHaveLength(0);
  });

  it('ignores malformed payloads', async () => {
    const { send, updates } = setup(['dev-1']);
    await send('fl.dev.dev-1.heartbeat', { nonsense: true });
    expect(updates).toHaveLength(0);
  });
});
