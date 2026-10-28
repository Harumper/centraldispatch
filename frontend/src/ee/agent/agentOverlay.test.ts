// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot UI-4c — the backend end of a selected domain's issuance path: its names served by an agent → the
 * agent under the domain with the lock; cd-certs → agent « key → » (agents are CENTRAL only — a legacy row
 * still marked isolated is drawn the same); no line from cd-certs when it is not on the canvas; nothing when no
 * agent serves it.
 */
import { describe, it, expect } from 'vitest';
import type { Node } from 'reactflow';
import { agentOverlay } from './agentOverlay';
import type { ManagedCertificate } from '../../services/certManagerApi';
import type { Agent } from './agentApi';

const t = (k: string, o?: Record<string, unknown>) => (o ? `${k}:${JSON.stringify(o)}` : k);
const domain = { id: 'domain-d1', type: 'domainBlockNode', position: { x: 500, y: 900 }, data: { id: 'd1', name: 'shop.example.net' } } as Node;
const cert = (consumerId: string, custody: 'CENTRAL' | 'ISOLATED', names = ['app.shop.example.net']) => ({ id: `c-${consumerId}`, names, challenge: 'DNS01', custody, owner: { kind: 'AGENT', consumerId, name: `agent:${consumerId}` } }) as unknown as ManagedCertificate;
const agents = [{ id: 'k1', name: 'agent:web-1', health: 'healthy', backend: { id: 'b1', name: 'web-1', host: 'h' } }] as unknown as Agent[];

describe('agentOverlay (lot UI-4c)', () => {
  it('a CENTRAL agent: drawn under the domain, the lock (key pushed), cd-certs → agent « key → » solid', () => {
    const o = agentOverlay(domain, [cert('k1', 'CENTRAL')], agents, true, t)!;
    expect(o.nodes).toEqual([expect.objectContaining({ id: 'agent-overlay-k1', type: 'overlayNode', position: { x: 500, y: 1160 }, selectable: false })]);
    expect(o.nodes[0].data).toMatchObject({ tone: 'agent', title: 'web-1', lock: 'canvas.lockCentral' });
    const issuance = o.edges.find((e) => e.id.endsWith('-issuance'))!;
    expect([issuance.source, issuance.label, issuance.style?.strokeDasharray]).toEqual(['cert-manager', 'canvas.pathCentral:{"challenge":"DNS-01"}', undefined]);
  });
  it('agents are CENTRAL only: no « no key » branch any more — even a legacy row marked isolated is drawn as CENTRAL', () => {
    const o = agentOverlay(domain, [cert('k2', 'ISOLATED')], [], true, t)!;
    expect(o.nodes[0].data.lock).toBe('canvas.lockCentral');
    const issuance = o.edges.find((e) => e.id.endsWith('-issuance'))!;
    expect([issuance.label, issuance.style?.strokeDasharray]).toEqual(['canvas.pathCentral:{"challenge":"DNS-01"}', undefined]);
  });
  it('no cd-certs on the canvas → no issuance line (the agent still shown); no agent for the domain → nothing', () => {
    expect(agentOverlay(domain, [cert('k1', 'CENTRAL')], agents, false, t)!.edges.map((e) => e.id)).toEqual(['agent-overlay-k1-served']);
    expect(agentOverlay(domain, [cert('k1', 'CENTRAL', ['api.other.net'])], agents, true, t)).toBeNull();
    expect(agentOverlay(domain, [{ ...cert('k1', 'CENTRAL'), owner: { kind: 'CD', consumerId: null, name: null } } as ManagedCertificate], agents, true, t)).toBeNull();
  });
});
