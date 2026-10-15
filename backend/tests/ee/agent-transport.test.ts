/**
 * Track 2 brique 3 Part B (ee/agent) — the cert agent drives the transport: an installed certificate on a backend
 * linked to a service sets its https junctions to strict bridging against the certificate's name (public roots),
 * only after the probe checks it, never over a manual setting, never on a service whose https backends are not all
 * the agent's; what the agent set is removed once no installed deployment covers it.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

type Row = Record<string, any>;
const db = { deployments: [] as Row[], junctions: [] as Row[], updates: [] as Row[] };
jest.unstable_mockModule('../../src/config/database.js', () => ({ default: {
  agentDeployment: { findMany: async () => db.deployments },
  serviceBackend: {
    findMany: async (a: { where: Row }) => db.junctions.filter((j) => (a.where.verifyByAgent ? j.verifyByAgent : j.serviceId === a.where.serviceId && j.protocol === a.where.protocol)),
    updateMany: async (a: { where: { id: { in: string[] } }; data: Row }) => {
      db.updates.push(a);
      for (const j of db.junctions) if (a.where.id.in.includes(j.id)) Object.assign(j, a.data);
      return { count: a.where.id.in.length };
    },
  },
} }));
jest.unstable_mockModule('../../src/routes/services/crud.js', () => ({ autoApplyForService: async () => 1 }));

const { syncAgentTransport, agentServerName } = await import('../../src/ee/agent/agentTransport.js');

const ok = { reachable: true, speaksTls: true, chainValid: true, answersClear: false, expectedName: 'x', issuer: "Let's Encrypt", notAfter: null, sans: [], verifyError: null, error: null };
const dep = (over: Row = {}) => ({ names: ['nas.example.net'], serviceId: 's1', consumer: { backendId: 'b1' }, ...over });
const junction = (over: Row = {}) => ({ id: 'j1', serviceId: 's1', port: 8443, protocol: 'https', backendId: 'b1', verifyServerName: null, verifyAnchorId: null, verifyByAgent: false, backend: { host: '10.0.0.5' }, ...over });
let probe: jest.Mock<(...a: any[]) => Promise<typeof ok>>; let apply: jest.Mock<(...a: any[]) => Promise<number>>;
const deps = () => ({ probe, apply });

beforeEach(() => { db.deployments = [dep()]; db.junctions = [junction()]; db.updates = []; probe = jest.fn(async () => ok); apply = jest.fn(async () => 1); });

describe('agent drives the transport', () => {
  it('installed certificate → the service verifies the backend against its name (public roots), probed first, then applied', async () => {
    const run = await syncAgentTransport(deps());
    expect(probe).toHaveBeenCalledWith({ host: '10.0.0.5', port: 8443, expectedName: 'nas.example.net' });
    expect(db.junctions[0]).toMatchObject({ verifyServerName: 'nas.example.net', verifyAnchorId: null, verifyByAgent: true });
    expect([run.applied, apply.mock.calls.map((c) => c[0])]).toEqual([['s1'], ['s1']]);
  });
  it('idempotent: already set by the agent → no probe, no write, no apply', async () => {
    db.junctions = [junction({ verifyServerName: 'nas.example.net', verifyByAgent: true })];
    await syncAgentTransport(deps());
    expect([probe.mock.calls.length, db.updates.length, apply.mock.calls.length]).toEqual([0, 0, 0]);
  });
  it('the probe fails against that name (or the backend is down) → nothing applied, a reason given', async () => {
    probe = jest.fn(async () => ({ ...ok, chainValid: false }));
    const run = await syncAgentTransport(deps());
    expect(db.junctions[0].verifyByAgent).toBe(false);
    expect(run.skipped[0].reason).toMatch(/does not pass verification/);
  });
  it('a manual verification is never overridden; mixed https backends are left alone (one transport per service)', async () => {
    db.junctions = [junction({ verifyServerName: 'manual.internal', verifyAnchorId: 'anc' })];
    expect((await syncAgentTransport(deps())).skipped[0].reason).toMatch(/manual verification/);
    expect(db.junctions[0]).toMatchObject({ verifyServerName: 'manual.internal', verifyByAgent: false });
    db.junctions = [junction(), junction({ id: 'j2', backendId: 'b2', backend: { host: '10.0.0.6' } })];
    expect((await syncAgentTransport(deps())).skipped[0].reason).toMatch(/other than the agent/);
    expect(db.updates).toHaveLength(0);
  });
  it('still http → no automatic protocol flip; only wildcard names → no concrete server name', async () => {
    db.junctions = [junction({ protocol: 'http' })];
    await syncAgentTransport(deps());
    expect(probe).not.toHaveBeenCalled();
    db.junctions = [junction()]; db.deployments = [dep({ names: ['*.example.net'] })];
    expect((await syncAgentTransport(deps())).skipped[0].reason).toMatch(/wildcard/);
    expect(agentServerName(['*.example.net', 'www.example.net'])).toBe('www.example.net');
  });
  it('the agent goes away (no installed deployment) → what it set is removed, the service re-applied; a manual setting stays', async () => {
    db.deployments = [];
    db.junctions = [junction({ verifyServerName: 'nas.example.net', verifyByAgent: true }), junction({ id: 'j9', serviceId: 's9', verifyServerName: 'mine.internal' })];
    const run = await syncAgentTransport(deps());
    expect(db.junctions[0]).toMatchObject({ verifyServerName: null, verifyByAgent: false });
    expect(db.junctions[1].verifyServerName).toBe('mine.internal');
    expect([run.removed, apply.mock.calls.map((c) => c[0])]).toEqual([['s1'], ['s1']]);
  });
  it('a failing probe never removes what the agent already set (point-in-time: an outage is not a posture)', async () => {
    db.deployments = [dep({ names: ['new.example.net'] })];
    db.junctions = [junction({ verifyServerName: 'nas.example.net', verifyByAgent: true })];
    probe = jest.fn(async () => ({ ...ok, reachable: false, speaksTls: false, chainValid: null }));
    await syncAgentTransport(deps());
    expect(db.junctions[0]).toMatchObject({ verifyServerName: 'nas.example.net', verifyByAgent: true });
  });
});
