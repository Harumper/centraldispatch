// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Track 2 brique 4 — the WAF per domain: set a domain's WAF (on/off, mode, paranoia, exclusions) and reconcile its
 * Dispatcher's WAF container, which exists iff at least one of its domains has the WAF on (one container per
 * Dispatcher, a block per domain — wafHostRules). TraefikInstance.wafEnabled is DERIVED here (any domain on), the
 * flag the termination / drift logic reads. Guards (never a silent neutralization, Track 1):
 *  - a domain WAF only behind a Master, on an internal Dispatcher (the WAF sits on the Master → Dispatcher hop);
 *  - a domain ending its TLS at the Dispatcher cannot have a WAF (it would see ciphertext) — move it to the Master;
 *  - the first WAF domain of a Dispatcher that terminates other domains is refused (lot 2: wafEnableRefusal).
 */
import prisma from '../../config/database.js';
import type { Prisma } from '@prisma/client';
import { wafEnableRefusal } from '../traefik/dispatcherTls/consistencyGuards.js';
import { deploy, undeploy } from './wafContainerOps.js';

export interface DomainWafInput { wafEnabled?: boolean; wafMode?: 'BLOCK' | 'DETECT'; wafLevel?: 'LOW' | 'MEDIUM' | 'HIGH' | 'PARANOID'; wafExclusions?: unknown[] }
export interface WafReconcile { wanted: boolean; action: 'deployed' | 'undeployed' | 'none'; masterRoutingApplied?: boolean; error?: string }
export type DomainWafOutcome = { ok: true; reconcile: WafReconcile | null } | { ok: false; status: number; body: { error: string; code: string; domains?: string[] } };

/** The Dispatcher's WAF container follows its domains: deployed (re-generated) while one wants it, removed after the last. */
export async function reconcileDispatcherWaf(instanceId: string): Promise<WafReconcile> {
  const inst = await prisma.traefikInstance.findUnique({ where: { id: instanceId }, select: { role: true, wafEnabled: true, wafContainerName: true } });
  if (!inst || inst.role !== 'DISPATCHER') return { wanted: false, action: 'none' };
  const wanted = (await prisma.domain.count({ where: { traefikId: instanceId, wafEnabled: true } })) > 0;
  if (inst.wafEnabled !== wanted) await prisma.traefikInstance.update({ where: { id: instanceId }, data: { wafEnabled: wanted } });
  try {
    if (wanted) {
      const r = await deploy(instanceId); // (re)creates with the fresh per-domain rules, then flips the Master routing
      return { wanted, action: 'deployed', masterRoutingApplied: r.masterRoutingApplied, error: r.masterRoutingError };
    }
    if (inst.wafContainerName) { await undeploy(instanceId); return { wanted, action: 'undeployed' }; } // routing flipped back first
    return { wanted, action: 'none' };
  } catch (e) {
    console.error(`[DomainWaf] reconcile ${instanceId} failed:`, (e as Error).message);
    return { wanted, action: 'none', error: (e as Error).message };
  }
}

export async function setDomainWaf(domainId: string, input: DomainWafInput): Promise<DomainWafOutcome> {
  const domain = await prisma.domain.findUnique({
    where: { id: domainId },
    select: { wafEnabled: true, tlsTermination: true, tlsTerminationActive: true, traefik: { select: { id: true, role: true, parentId: true, wafEnabled: true } } },
  });
  if (!domain) return { ok: false, status: 404, body: { error: 'Domain not found', code: 'NOT_FOUND' } };
  const turningOn = input.wafEnabled === true && !domain.wafEnabled;
  const enabledAfter = input.wafEnabled ?? domain.wafEnabled;
  if (enabledAfter) {
    const t = domain.traefik;
    if (!t || t.role !== 'DISPATCHER' || !t.parentId) return { ok: false, status: 400, body: { error: 'A domain WAF sits between the Master and the Dispatcher: the domain must be served by a Dispatcher behind a Master', code: 'WAF_NEEDS_INTERNAL_DISPATCHER' } };
    if (domain.tlsTermination === 'DISPATCHER' || domain.tlsTerminationActive === 'DISPATCHER') return { ok: false, status: 409, body: { error: 'This domain ends its TLS on its Dispatcher: a WAF would only see ciphertext — move its termination back to the Master first', code: 'WAF_DOMAIN_TERMINATES' } };
    if (turningOn && !t.wafEnabled) {
      const conflict = await wafEnableRefusal(t.id); // lot 2: the Dispatcher still terminates other domains
      if (conflict) return { ok: false, status: 409, body: conflict };
    }
  }
  const data: Prisma.DomainUpdateInput = {};
  if (input.wafEnabled !== undefined) data.wafEnabled = input.wafEnabled;
  if (input.wafMode) data.wafMode = input.wafMode;
  if (input.wafLevel) data.wafLevel = input.wafLevel;
  if (input.wafExclusions) data.wafExclusions = input.wafExclusions as Prisma.InputJsonValue;
  await prisma.domain.update({ where: { id: domainId }, data });
  // The container is re-generated when this domain's WAF is (or was) on — a change to an off domain's settings needs nothing.
  const relevant = domain.traefik && (enabledAfter || domain.wafEnabled);
  return { ok: true, reconcile: relevant ? await reconcileDispatcherWaf(domain.traefik!.id) : null };
}
