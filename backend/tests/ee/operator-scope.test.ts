// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot T6a — the 1:1 rule (pure): a scoped operator manages the agent of a backend only with a FULL grant on it, no other
 * account's grant, every service on it exclusively in its perimeter, the existing agent's domains on its instances and,
 * for a domain-level action, the domain on its instances. Every refusal BY NAME; every condition alone refuses.
 */
import { describe, it, expect } from '@jest/globals';
import { exclusivityBlockers, type ExclusivityContext } from '../../src/ee/agent/operatorScope.js';

const ok = (): ExclusivityContext => ({
  userId: 'op', instanceIds: ['i1', 'i2'],
  backend: { grants: [{ userId: 'op', mode: 'FULL' }], services: [{ createdById: 'admin', routeInstanceIds: ['i1', 'i2'] }, { createdById: 'op', routeInstanceIds: [] }] },
  agent: { domainInstanceIds: ['i1'] }, domainInstanceId: 'i2',
});
const tweak = (fn: (c: ExclusivityContext) => void) => { const c = ok(); fn(c); return exclusivityBlockers(c); };

describe('lot T6a — the 1:1 rule (pure)', () => {
  it('exclusive: FULL, alone, every service and the agent on its instances, the domain too → allowed; no agent yet → allowed', () => {
    expect(exclusivityBlockers(ok())).toEqual([]);
    expect(tweak((c) => { c.agent = null; })).toEqual([]);
    expect(tweak((c) => { delete c.domainInstanceId; })).toEqual([]); // an agent-level action: no domain to check
    expect(tweak((c) => { c.backend.services = []; })).toEqual([]); // a host with no service yet (it created it: FULL grant)
  });

  it.each([
    ['NOT_FULL_GRANT', (c: ExclusivityContext) => { c.backend.grants = [{ userId: 'op', mode: 'PORT_SCOPED' }]; }],
    ['NOT_FULL_GRANT', (c: ExclusivityContext) => { c.backend.grants = [{ userId: 'op', mode: 'LOCKED' }]; }],
    ['SHARED_GRANT', (c: ExclusivityContext) => { c.backend.grants.push({ userId: 'other', mode: 'LOCKED' }); }],
    ['FOREIGN_SERVICE', (c: ExclusivityContext) => { c.backend.services[0].routeInstanceIds.push('i9'); }], // one route elsewhere
    ['FOREIGN_SERVICE', (c: ExclusivityContext) => { c.backend.services[0].routeInstanceIds.push(null); }], // a route of an unassigned domain
    ['FOREIGN_SERVICE', (c: ExclusivityContext) => { c.backend.services[1].createdById = 'other'; }], // route-less, someone else's
    ['FOREIGN_AGENT_DOMAIN', (c: ExclusivityContext) => { c.agent!.domainInstanceIds.push('i9'); }],
    ['FOREIGN_AGENT_DOMAIN', (c: ExclusivityContext) => { c.agent!.domainInstanceIds.push(null); }],
    ['FOREIGN_DOMAIN', (c: ExclusivityContext) => { c.domainInstanceId = 'i9'; }],
    ['FOREIGN_DOMAIN', (c: ExclusivityContext) => { c.domainInstanceId = null; }],
  ])('refused by name: %s', (code, fn) => {
    expect(tweak(fn)).toEqual([code]);
  });

  it('no grant at all, and every blocker named at once', () => {
    expect(tweak((c) => { c.backend.grants = [{ userId: 'other', mode: 'FULL' }]; c.domainInstanceId = 'i9'; })).toEqual(['NOT_FULL_GRANT', 'SHARED_GRANT', 'FOREIGN_DOMAIN']);
  });
});
