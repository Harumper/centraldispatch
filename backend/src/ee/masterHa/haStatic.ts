// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Master HA — what changes in a replica's static config (pure): /ping on (the edge's health
 * check), and the PROXY protocol on every public entry point, trusting ONLY the edge network's
 * subnet (vigilance #2: a client reaching a Master another way cannot forge its address — an
 * untrusted source's PROXY header is never believed). No-op with HA off.
 */
import { haActive, publicEntryPoints, type HaSettings } from './haTopology.js';

type StaticConfig = { ping?: unknown; entryPoints: Record<string, { proxyProtocol?: { trustedIPs: string[] } }> };
type Inst = { role: string; httpPort: number; httpsPort: number; entryPoints?: Array<{ name: string; port: number; transport: string }> | null };

export function applyHaStatic<T extends StaticConfig>(config: T, instance: Inst, settings: HaSettings | null | undefined): T {
  if (instance.role !== 'MASTER' || !haActive(settings)) return config;
  config.ping = {};
  for (const ep of publicEntryPoints(instance)) {
    if (config.entryPoints[ep.name]) config.entryPoints[ep.name].proxyProtocol = { trustedIPs: [settings!.masterEdgeSubnet!] };
  }
  return config;
}
