// SPDX-License-Identifier: AGPL-3.0-or-later
/** WAF list form B — the server's guards said ahead (display only): impossible / terminates / first-domain conflict. */
import { describe, it, expect } from 'vitest';
import { classifyDispatcherDomains, wafImpossible, terminatesAtDispatcher } from './wafEligibility';

const d = (name: string, over: Record<string, unknown> = {}) => ({ id: name, name, wafEnabled: false, tlsTermination: 'MASTER', tlsTerminationActive: 'MASTER', ...over }) as never;

describe('wafEligibility', () => {
  it('a domain ending its TLS at the Dispatcher — wished OR still active — is blocked « terminates »', () => {
    expect(terminatesAtDispatcher({ tlsTermination: 'DISPATCHER', tlsTerminationActive: 'MASTER' })).toBe(true);
    expect(terminatesAtDispatcher({ tlsTermination: 'MASTER', tlsTerminationActive: 'DISPATCHER' })).toBe(true);
    const r = classifyDispatcherDomains({ wafEnabled: true }, [d('a'), d('b', { tlsTermination: 'DISPATCHER' })]);
    expect(r.eligible.map((x: { name: string }) => x.name)).toEqual(['a']);
    expect(r.blocked.map((b) => b.block.kind)).toEqual(['terminates']);
  });
  it('the « first domain » conflict (WAF_TERMINATION_CONFLICT): no WAF yet + a terminating domain → the others blocked, naming it; with a WAF already on → no conflict', () => {
    const doms = [d('a'), d('b', { tlsTerminationActive: 'DISPATCHER' })];
    const off = classifyDispatcherDomains({ wafEnabled: false }, doms);
    expect(off.eligible).toHaveLength(0);
    expect(off.blocked[0].block).toEqual({ kind: 'conflict', with: ['b'], withIds: ['b'] }); // lot IA-2a B2: the neighbours identified, the fix links to them
    expect(classifyDispatcherDomains({ wafEnabled: true }, doms).eligible).toHaveLength(1);
  });
  it('a domain whose WAF is already on stays editable (it can always be switched off)', () => {
    expect(classifyDispatcherDomains({ wafEnabled: true }, [d('a', { wafEnabled: true, tlsTermination: 'DISPATCHER' })]).eligible).toHaveLength(1);
  });
  it('impossible by construction: served by a Master, by a Dispatcher without a Master, by nothing; an internal Dispatcher → possible; an unseen owner → nothing said', () => {
    const inst = [{ id: 'm', name: 'master', role: 'MASTER', parentId: null }, { id: 's', name: 'solo', role: 'DISPATCHER', parentId: null }, { id: 'i', name: 'edge', role: 'DISPATCHER', parentId: 'm' }] as never[];
    expect(wafImpossible({ traefikId: 'm' }, inst)).toEqual({ kind: 'servedByMaster', instance: 'master' });
    expect(wafImpossible({ traefikId: 's' }, inst)).toEqual({ kind: 'standaloneDispatcher', instance: 'solo' });
    expect(wafImpossible({ traefikId: null }, inst)).toEqual({ kind: 'unassigned' });
    expect(wafImpossible({ traefikId: 'i' }, inst)).toBeNull();
    expect(wafImpossible({ traefikId: 'gone' }, inst)).toBeNull();
  });
});
