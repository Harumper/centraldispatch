// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * WAF list, form B — which domains can have a WAF, PURE and display only: the server stays the judge (setDomainWaf's
 * guards — WAF_NEEDS_INTERNAL_DISPATCHER, WAF_DOMAIN_TERMINATES, WAF_TERMINATION_CONFLICT — and validateTermination
 * the other way). This only SAYS ahead what it would refuse:
 *  - the WAF sits on the Master → internal Dispatcher hop (one container per Dispatcher): a domain served by a Master,
 *    by a Dispatcher without a Master, or by nothing has no such hop → « impossible » (structural);
 *  - a domain ending its TLS at its Dispatcher (wished or still active) → blocked « terminates » (ciphertext only);
 *  - the FIRST WAF domain of a Dispatcher that already terminates others → blocked « conflict » (the passthrough would
 *    bypass the container), with those domains named.
 * A domain whose WAF is already on stays editable (it can always be switched off).
 */
import type { Domain, TraefikInstance } from '../types/models';

type WafSide = Pick<Domain, 'id' | 'name' | 'wafEnabled' | 'tlsTermination' | 'tlsTerminationActive'>;
export const terminatesAtDispatcher = (d: Pick<Domain, 'tlsTermination' | 'tlsTerminationActive'>) => d.tlsTermination === 'DISPATCHER' || d.tlsTerminationActive === 'DISPATCHER';
/** The hop the WAF sits on: a Dispatcher behind a Master (the server's own guard). */
export const isInternalDispatcher = (i?: Pick<TraefikInstance, 'role' | 'parentId'> | null) => i?.role === 'DISPATCHER' && !!i.parentId;

/** `conflict`: the domains terminating on that Dispatcher — named (`with`) and identified (`withIds`, lot IA-2a B2: the fix links to THEM). */
export type WafBlock = { kind: 'terminates' } | { kind: 'conflict'; with: string[]; withIds: string[] };
export interface DispatcherDomains<D extends WafSide> { eligible: D[]; blocked: Array<{ domain: D; block: WafBlock }> }

/** An internal Dispatcher's domains: editable vs blocked (with the reason). */
export function classifyDispatcherDomains<D extends WafSide>(instance: Pick<TraefikInstance, 'wafEnabled'>, domains: readonly D[]): DispatcherDomains<D> {
  const terminatingDomains = domains.filter(terminatesAtDispatcher);
  const terminating = terminatingDomains.map((d) => d.name);
  const out: DispatcherDomains<D> = { eligible: [], blocked: [] };
  for (const d of domains) {
    if (d.wafEnabled) out.eligible.push(d);
    else if (terminatesAtDispatcher(d)) out.blocked.push({ domain: d, block: { kind: 'terminates' } });
    else if (!instance.wafEnabled && terminating.length > 0) out.blocked.push({ domain: d, block: { kind: 'conflict', with: terminating, withIds: terminatingDomains.map((d) => d.id) } });
    else out.eligible.push(d);
  }
  return out;
}

export type WafImpossible = { kind: 'servedByMaster' | 'standaloneDispatcher'; instance: string } | { kind: 'unassigned' };
/** A domain with no Master → internal Dispatcher hop, and why (null: it has one). */
export function wafImpossible(domain: Pick<Domain, 'traefikId'>, instances: readonly Pick<TraefikInstance, 'id' | 'name' | 'role' | 'parentId'>[]): WafImpossible | null {
  const owner = domain.traefikId ? instances.find((i) => i.id === domain.traefikId) : undefined;
  if (!owner) return domain.traefikId ? null : { kind: 'unassigned' }; // an owner the viewer cannot see: nothing to say
  if (isInternalDispatcher(owner)) return null;
  return { kind: owner.role === 'DISPATCHER' ? 'standaloneDispatcher' : 'servedByMaster', instance: owner.name };
}
