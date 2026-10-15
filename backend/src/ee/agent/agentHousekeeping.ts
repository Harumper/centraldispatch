// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot C3 — an update order the agent never answers (it went down, or the swap hung) no longer stays
 * « pending » forever: after UPDATE_ORDER_TTL_MS it is cleared and the reason shown. An order placed
 * before this field existed (no timestamp) is treated as stale.
 */
import prisma from '../../config/database.js';
import { syncAgentTransportSoon } from './agentTransport.js';

export const UPDATE_ORDER_TTL_MS = 30 * 60_000;

export async function expireUpdateOrders(now: Date = new Date()): Promise<number> {
  const { count } = await prisma.certConsumer.updateMany({
    where: { agentTargetVersion: { not: null }, OR: [{ agentTargetAt: null }, { agentTargetAt: { lt: new Date(now.getTime() - UPDATE_ORDER_TTL_MS) } }] },
    data: { agentTargetVersion: null, agentTargetAt: null, agentUpdateError: `no answer from the agent within ${UPDATE_ORDER_TTL_MS / 60_000} min (offline, or the update did not complete) — order it again` },
  });
  if (count) console.warn(`[Agent] ${count} update order(s) expired without an answer`);
  return count;
}

export function startHousekeeping(): void {
  setInterval(() => {
    expireUpdateOrders().catch((e) => console.error('[Agent] update-order expiry failed:', (e as Error).message));
    syncAgentTransportSoon(); // brique 3 Part B: also catches an agent deleted outright (its deployments cascade away)
  }, 5 * 60_000).unref();
}
