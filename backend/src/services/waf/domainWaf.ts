// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Track 2 brique 4 — the WAF per domain: set a domain's WAF (on/off, mode, paranoia, exclusions) and reconcile its
 * Dispatcher's WAF container, which exists iff at least one of its domains has the WAF on (one container per
 * Dispatcher, a block per domain — wafHostRules). TraefikInstance.wafEnabled is DERIVED here (any domain on), the
 * flag the termination / drift logic reads. Guards (never a silent neutralization, Track 1):
 *  - a domain WAF only behind a Master, on an internal Dispatcher (the WAF sits on the Master → Dispatcher hop);
 *  - a domain ending its TLS at the Dispatcher cannot have a WAF (it would see ciphertext) — move it to the Master;
 *  - the first WAF domain of a Dispatcher that terminates other domains is refused (lot 2: wafEnableRefusal).
 * Brique 4-ter: a CONFIG change on a running container is hot-reloaded (wafReload: pre-test, atomic swap, SIGHUP — no
 * recreation, no dropped connection); a failed reload reverts the domain row, so the DB never claims what does not
 * serve. The lifecycle (first on, last off, container missing, legacy file-bind layout) stays a recreation (deploy).
 * One reconcile at a time per Dispatcher.
 */
import prisma from '../../config/database.js';
import type { Prisma } from '@prisma/client';
import { wafEnableRefusal } from '../traefik/dispatcherTls/consistencyGuards.js';
import { applyMasterRouting, deploy, undeploy } from './wafContainerOps.js';
import { hotReloadState, reloadWafRules, WafReloadError, type WafReloadCode } from './wafReload.js';

export interface DomainWafInput { wafEnabled?: boolean; wafMode?: 'BLOCK' | 'DETECT'; wafLevel?: 'LOW' | 'MEDIUM' | 'HIGH' | 'PARANOID'; wafExclusions?: unknown[] }
/** 'on' / 'off': a domain enters / leaves the WAF (the Master routing changes too); 'settings': only its rules. */
export type WafChange = 'on' | 'off' | 'settings';
export interface WafReconcile {
  wanted: boolean;
  /** 'recreated-for-hot-reload': a legacy file-bind container recreated ONCE into the hot-reload layout. */
  action: 'deployed' | 'recreated-for-hot-reload' | 'reloaded' | 'undeployed' | 'none';
  masterRoutingApplied?: boolean; error?: string; code?: WafReloadCode;
}
export type DomainWafOutcome = { ok: true; reconcile: WafReconcile | null } | { ok: false; status: number; body: { error: string; code: string; domains?: string[] } };

const chains = new Map<string, Promise<unknown>>();
function serialized<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const next = (chains.get(key) ?? Promise.resolve()).catch(() => undefined).then(fn);
  chains.set(key, next);
  next.catch(() => undefined).finally(() => { if (chains.get(key) === next) chains.delete(key); });
  return next;
}

/** Config change on a hot-reloadable container: never route to rules not loaded yet, never drop rules still routed. */
async function hotApply(instanceId: string, parentId: string | null, change: WafChange): Promise<WafReconcile> {
  let routing: { applied: boolean; error?: string } = { applied: true };
  if (change === 'off') routing = await applyMasterRouting(parentId); // the domain goes direct first
  try {
    await reloadWafRules(instanceId);
  } catch (e) {
    if (!(e instanceof WafReloadError)) throw e;
    return { wanted: true, action: 'none', code: e.code, error: e.message, masterRoutingApplied: routing.applied };
  }
  if (change === 'on') routing = await applyMasterRouting(parentId); // its rules serve: route it through the WAF
  return { wanted: true, action: 'reloaded', masterRoutingApplied: routing.applied, error: routing.error };
}

/** The Dispatcher's WAF container follows its domains: deployed (re-generated) while one wants it, removed after the last. */
export function reconcileDispatcherWaf(instanceId: string, change: WafChange = 'settings'): Promise<WafReconcile> {
  return serialized(instanceId, async () => {
    const inst = await prisma.traefikInstance.findUnique({ where: { id: instanceId }, select: { role: true, parentId: true, wafEnabled: true, wafContainerName: true } });
    if (!inst || inst.role !== 'DISPATCHER') return { wanted: false, action: 'none' };
    const wanted = (await prisma.domain.count({ where: { traefikId: instanceId, wafEnabled: true } })) > 0;
    if (inst.wafEnabled !== wanted) await prisma.traefikInstance.update({ where: { id: instanceId }, data: { wafEnabled: wanted } });
    try {
      if (wanted) {
        const state = inst.wafContainerName ? await hotReloadState(inst.wafContainerName) : 'not-running';
        if (state === 'ready') return await hotApply(instanceId, inst.parentId, change);
        const r = await deploy(instanceId); // (re)creates with the fresh per-domain rules, then flips the Master routing
        return { wanted, action: state === 'legacy-layout' ? 'recreated-for-hot-reload' : 'deployed', masterRoutingApplied: r.masterRoutingApplied, error: r.masterRoutingError };
      }
      if (inst.wafContainerName) { await undeploy(instanceId); return { wanted, action: 'undeployed' }; } // routing flipped back first
      return { wanted, action: 'none' };
    } catch (e) {
      console.error(`[DomainWaf] reconcile ${instanceId} failed:`, (e as Error).message);
      return { wanted, action: 'none', error: (e as Error).message };
    }
  });
}

export async function setDomainWaf(domainId: string, input: DomainWafInput): Promise<DomainWafOutcome> {
  const domain = await prisma.domain.findUnique({
    where: { id: domainId },
    select: { wafEnabled: true, wafMode: true, wafLevel: true, wafExclusions: true, tlsTermination: true, tlsTerminationActive: true, traefik: { select: { id: true, role: true, parentId: true, wafEnabled: true } } },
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
  if (!relevant) return { ok: true, reconcile: null };
  const change: WafChange = turningOn ? 'on' : (domain.wafEnabled && !enabledAfter ? 'off' : 'settings');
  const reconcile = await reconcileDispatcherWaf(domain.traefik!.id, change);
  if (reconcile.code) await revertDomainWaf(domainId, domain, data, change, domain.traefik!.parentId);
  return { ok: true, reconcile };
}

/** A hot reload refused or failed: the previous rules still serve — put the row (and, for 'off', the routing) back. */
async function revertDomainWaf(domainId: string, before: { wafEnabled: boolean; wafMode: string; wafLevel: string; wafExclusions: Prisma.JsonValue }, changed: Prisma.DomainUpdateInput, change: WafChange, parentId: string | null): Promise<void> {
  const data: Prisma.DomainUpdateInput = {};
  if ('wafEnabled' in changed) data.wafEnabled = before.wafEnabled;
  if ('wafMode' in changed) data.wafMode = before.wafMode as 'BLOCK' | 'DETECT';
  if ('wafLevel' in changed) data.wafLevel = before.wafLevel as 'LOW' | 'MEDIUM' | 'HIGH' | 'PARANOID';
  if ('wafExclusions' in changed) data.wafExclusions = (before.wafExclusions ?? []) as Prisma.InputJsonValue;
  await prisma.domain.update({ where: { id: domainId }, data });
  if (change === 'off') await applyMasterRouting(parentId); // it went direct before the reload: back through the WAF
  console.warn(`[DomainWaf] ${domainId}: WAF change reverted (reload refused/failed, the previous rules still serve)`);
}

/** Flows that move or delete a domain (no WAF response of their own): a WAF not applied is at least logged, never dropped. */
export function logWafOutcome(instanceId: string, r: WafReconcile): void {
  if (r.code || r.error || r.masterRoutingApplied === false) console.error(`[DomainWaf] ${instanceId}: WAF not applied (${r.code ?? 'WAF_NOT_APPLIED'}): ${r.error ?? 'Master routing not applied'}`);
}
