// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Cert broker (lot 4) — background duties: the VPN path's unix socket (when the VPN module is on), and
 * the purge of a consumer's TXT left behind (its ACME client died between present and cleanup): any
 * brokered record older than an hour is withdrawn — an ACME order never lives that long.
 */
import { isVpnEnabled } from '../../../utils/features.js';
import { purgeConsumerOrphans } from '../../../services/certSocle/dnsPort.js';
import { startBrokerVpnSocket } from './brokerVpnSocket.js';

export const ORPHAN_AGE_MS = 60 * 60_000;

/** Lot C2: row by row, never stuck on a credential gone (dnsPort.purgeConsumerOrphans). */
export async function purgeOrphanChallenges(now: Date = new Date()): Promise<number> {
  const seen = await purgeConsumerOrphans(ORPHAN_AGE_MS, now);
  if (seen) console.log(`[CertBroker] ${seen} orphan challenge TXT handled`);
  return seen;
}

export function startBrokerBackground(): void {
  if (isVpnEnabled()) {
    import('../../vpn/vpnConstants.js')
      .then(({ VPN_BROKER_SOCKET }) => startBrokerVpnSocket(VPN_BROKER_SOCKET))
      .catch((e) => console.error('[CertBroker] VPN path not started:', (e as Error).message));
  }
  setInterval(() => { purgeOrphanChallenges().catch((e) => console.error('[CertBroker] orphan purge failed:', (e as Error).message)); }, 15 * 60_000).unref();
}
