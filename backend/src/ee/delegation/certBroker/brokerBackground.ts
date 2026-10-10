// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Cert broker (lot 4) — background duties: the VPN path's unix socket (when the VPN module is on), and
 * the purge of a consumer's TXT left behind (its ACME client died between present and cleanup): any
 * brokered record older than an hour is withdrawn — an ACME order never lives that long.
 */
import prisma from '../../../config/database.js';
import { isVpnEnabled } from '../../../utils/features.js';
import { buildBrokerTxt } from '../../../services/certSocle/dnsPort.js';
import { startBrokerVpnSocket } from './brokerVpnSocket.js';

export const ORPHAN_AGE_MS = 60 * 60_000;

export async function purgeOrphanChallenges(now: Date = new Date()): Promise<number> {
  const rows = await prisma.acmeChallengeRecord.findMany({ where: { consumerId: { not: null }, createdAt: { lt: new Date(now.getTime() - ORPHAN_AGE_MS) } }, select: { value: true, consumerId: true } });
  if (rows.length === 0) return 0;
  const txt = await buildBrokerTxt();
  let removed = 0;
  for (const r of rows) removed += await txt.withdraw(r.value, r.consumerId!).catch(() => 0);
  if (removed) console.log(`[CertBroker] purged ${removed} orphan challenge TXT`);
  return removed;
}

export function startBrokerBackground(): void {
  if (isVpnEnabled()) {
    import('../../vpn/vpnConstants.js')
      .then(({ VPN_BROKER_SOCKET }) => startBrokerVpnSocket(VPN_BROKER_SOCKET))
      .catch((e) => console.error('[CertBroker] VPN path not started:', (e as Error).message));
  }
  setInterval(() => { purgeOrphanChallenges().catch((e) => console.error('[CertBroker] orphan purge failed:', (e as Error).message)); }, 15 * 60_000).unref();
}
