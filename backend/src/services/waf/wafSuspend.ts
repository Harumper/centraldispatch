// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * WAF lot A — SUSPEND / reactivate a Dispatcher's WAF: an explicit admin action, said on screen. Suspended, every
 * domain's rules are generated DetectionOnly (it observes, never blocks), whatever its own mode; reactivated, each
 * domain's own mode serves again. Container and routing are KEPT (no 502), and `wafEnabled` is NOT touched — its
 * meaning (≥ 1 domain with its WAF on) and what reads it (the drift, the termination guard) are unchanged. Applied by
 * the normal reconcile (a hot reload on a ready container); a refused / failed reload puts the flag back.
 */
import prisma from '../../config/database.js';
import { reconcileDispatcherWaf, type WafReconcile } from './domainWaf.js';

export type SuspendOutcome =
  | { ok: false; status: number; body: { error: string; code: string; reconcile?: WafReconcile } }
  | { ok: true; suspended: boolean; reconcile: WafReconcile | null };

export async function setWafSuspended(instanceId: string, suspended: boolean): Promise<SuspendOutcome> {
  const inst = await prisma.traefikInstance.findUnique({ where: { id: instanceId }, select: { role: true, wafEnabled: true, wafSuspended: true } });
  if (!inst) return { ok: false, status: 404, body: { error: 'Instance not found', code: 'NOT_FOUND' } };
  if (inst.role !== 'DISPATCHER') return { ok: false, status: 400, body: { error: 'Only a Dispatcher has a WAF', code: 'WAF_NOT_DISPATCHER' } };
  if (suspended && !inst.wafEnabled) return { ok: false, status: 409, body: { error: 'No domain of this Dispatcher has its WAF on: there is nothing to suspend', code: 'WAF_NOT_ACTIVE' } };
  if (inst.wafSuspended === suspended) return { ok: true, suspended, reconcile: null }; // already so: nothing to reload
  await prisma.traefikInstance.update({ where: { id: instanceId }, data: { wafSuspended: suspended } });
  if (!inst.wafEnabled) return { ok: true, suspended, reconcile: null }; // reactivating a WAF with no domain on: nothing serves
  const reconcile = await reconcileDispatcherWaf(instanceId, 'settings'); // hot reload (or recreate when not running)
  if (reconcile.code) {
    await prisma.traefikInstance.update({ where: { id: instanceId }, data: { wafSuspended: inst.wafSuspended } }); // the previous rules still serve
    console.warn(`[WafSuspend] ${instanceId}: ${suspended ? 'suspend' : 'reactivate'} reverted (${reconcile.code})`);
    return { ok: false, status: reconcile.code === 'WAF_CONFIG_INVALID' ? 409 : 500, body: { error: reconcile.error ?? 'WAF reload failed', code: reconcile.code, reconcile } };
  }
  console.log(`[WafSuspend] ${instanceId}: WAF ${suspended ? 'suspended (DetectionOnly everywhere)' : 'reactivated (each domain\'s mode)'} — ${reconcile.action}`);
  return { ok: true, suspended, reconcile };
}
