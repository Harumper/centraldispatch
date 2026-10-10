// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Master HA (lot 3) — the rolling order, edge and Docker mocked: HA off → the usual single swap,
 * untouched; HA on → replica 1: drain → (sessions drained) → maintenance → swap → the NEW container
 * answers /ping → its new address pushed → ready → UP; then each other replica the same way,
 * removed and re-cloned from the new Master. Never two replicas out at once.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

const calls: string[] = [];
let settings: Record<string, unknown> | null = null;
jest.unstable_mockModule('../../src/config/database.js', () => ({ default: { appSettings: { findUnique: async () => settings } } }));
jest.unstable_mockModule('../../src/ee/masterHa/haAdmin.js', () => ({
  setServerState: async (_s: string, server: string, state: string) => { calls.push(`${state} ${server}`); },
  setServerAddr: async (_s: string, server: string, ip: string) => { calls.push(`addr ${server} ${ip}`); },
  waitServer: async (_s: string, server: string) => { calls.push(`wait ${server}`); return true; },
}));
jest.unstable_mockModule('../../src/ee/masterHa/edge.js', () => ({ edgeAdminSocket: () => '/sock' }));
jest.unstable_mockModule('../../src/ee/masterHa/replicas.js', () => ({
  pingsInside: async (name: string) => { calls.push(`ping ${name}`); return true; },
  edgeIp: async (_m: string, name: string) => `10.0.0.${name.endsWith('-r2') ? 2 : 1}`,
  removeReplica: async (name: string) => { calls.push(`remove ${name}`); },
  cloneReplica: async (_m: string, name: string) => { calls.push(`clone ${name}`); },
}));
const rolling = await import('../../src/ee/masterHa/rolling.js');
const swap = jest.fn(async () => { calls.push('swap'); });
const emit = () => {};
const master = { role: 'MASTER', containerName: 'traefik-main' };

beforeEach(() => { calls.length = 0; swap.mockClear(); });

describe('rolling recreate', () => {
  it('HA off (or not a Master) → the usual single swap, nothing else', async () => {
    settings = { masterTlsSource: 'CD_FILES', masterReplicas: 1, masterEdgeSubnet: null };
    await rolling.haSwap(master, emit, swap);
    await rolling.haSwap({ ...master, role: 'DISPATCHER' }, emit, swap);
    expect(calls).toEqual(['swap', 'swap']);
  });
  it('HA on → one replica at a time: drain, maintenance, recreate, the NEW one pings, new address, ready', async () => {
    settings = { masterTlsSource: 'CD_FILES', masterReplicas: 2, masterEdgeSubnet: '172.30.0.0/16' };
    await rolling.haSwap(master, emit, swap);
    expect(calls.filter((c) => !c.startsWith('wait')).join(' | ')).toBe([
      'drain r1', 'maint r1', 'swap', 'ping traefik-main', 'addr r1 10.0.0.1', 'ready r1',
      'drain r2', 'maint r2', 'remove traefik-main-r2', 'clone traefik-main-r2', 'ping traefik-main-r2', 'addr r2 10.0.0.2', 'ready r2',
    ].join(' | '));
    expect(calls.indexOf('drain r2')).toBeGreaterThan(calls.lastIndexOf('wait r1')); // r2 leaves only once r1 is back UP
  });
});
