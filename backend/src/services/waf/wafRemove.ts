// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * WAF lot C — « Remove the WAF » from a Dispatcher: every domain's WAF is switched off, then the NORMAL path
 * (reconcileDispatcherWaf) follows its domains — the derived instance flag goes false, the Master is routed direct
 * first, then the container is removed. `wafEnabled` keeps its meaning (≥ 1 domain with its WAF on). Replaces the old
 * `undeploy`, refused while a domain had its WAF on. The Master's static drift is read back (never hidden): the
 * child's flag is part of its env fingerprint, so a « recreate required » may follow — said, not masked.
 */
import prisma from '../../config/database.js';
import { reconcileDispatcherWaf, type WafReconcile } from './domainWaf.js';
import { getTraefikVersion } from '../traefik/instanceVersion.js';

export type RemoveWafOutcome =
  | { ok: false; status: number; body: { error: string; code: string } }
  | { ok: true; domains: string[]; reconcile: WafReconcile; master: { id: string; recreateRequired: boolean | null } | null };

/** The Master's « recreate required » after the change; null when it cannot be read (said as unknown, never as « no »). */
async function masterRecreateRequired(masterId: string): Promise<boolean | null> {
  try {
    const v = await getTraefikVersion(masterId);
    return v.staticConfig ? !!v.staticConfig.recreateRequired : null;
  } catch (e) {
    console.error(`[WafRemove] Master ${masterId} drift unreadable:`, (e as Error).message);
    return null;
  }
}

export async function removeDispatcherWaf(instanceId: string): Promise<RemoveWafOutcome> {
  const inst = await prisma.traefikInstance.findUnique({ where: { id: instanceId }, select: { role: true, parentId: true, wafSuspended: true } });
  if (!inst) return { ok: false, status: 404, body: { error: 'Instance not found', code: 'NOT_FOUND' } };
  if (inst.role !== 'DISPATCHER') return { ok: false, status: 400, body: { error: 'Only a Dispatcher has a WAF', code: 'WAF_NOT_DISPATCHER' } };
  const on = await prisma.domain.findMany({ where: { traefikId: instanceId, wafEnabled: true }, select: { name: true }, orderBy: { name: 'asc' } });
  if (on.length) await prisma.domain.updateMany({ where: { traefikId: instanceId, wafEnabled: true }, data: { wafEnabled: false } });
  if (inst.wafSuspended) await prisma.traefikInstance.update({ where: { id: instanceId }, data: { wafSuspended: false } }); // lot A: a removed WAF is not « suspended » — a later one starts on its domains' modes
  const reconcile = await reconcileDispatcherWaf(instanceId, 'off'); // derived flag → false, routing direct, container removed
  console.log(`[WafRemove] ${instanceId}: WAF off on ${on.length} domain(s), reconcile ${reconcile.action}${reconcile.error ? ` (error: ${reconcile.error})` : ''}`);
  const master = inst.parentId ? { id: inst.parentId, recreateRequired: await masterRecreateRequired(inst.parentId) } : null;
  return { ok: true, domains: on.map((d) => d.name), reconcile, master };
}
