// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * E1 — suggest a DEDICATED VPN endpoint name, vpn.<zone>, on the CentralDispatch server's own
 * zone. Never an existing DynHost (it may belong to another domain, or be a proxied web name).
 * The zone comes from what identifies THIS server, best signal first:
 *   1. the host the UI is reached with (or FRONTEND_URL) — matched against the zones CD knows;
 *   2. the ACME hub zone (folded to a known parent domain when it is a sub-zone);
 *   3. the domains served by a Master (shortest = closest to an apex, oldest first).
 */
import prisma from '../../config/database.js';
import { NEBULA_LISTEN_PORT } from './vpnConstants.js';

export type ZoneSource = 'host' | 'hub' | 'master';
export interface ZoneSuggestion { zone: string; source: ZoneSource; alternatives: string[] }

const isDnsName = (h: string | null | undefined): h is string =>
  !!h && h.includes('.') && !/^\d{1,3}(\.\d{1,3}){3}$/.test(h) && !h.includes(':') && h !== 'localhost';
const labels = (z: string) => z.split('.').length;
const under = (host: string, zone: string) => host === zone || host.endsWith(`.${zone}`);

export function pickServerZone({ hosts, domains, hubZone }: { hosts: Array<string | null | undefined>; domains: string[]; hubZone?: string | null }): ZoneSuggestion | null {
  const known = [...new Set([...domains, ...(hubZone ? [hubZone] : [])].map((z) => z.toLowerCase().replace(/\.$/, '')))];
  if (!known.length) return null;
  const byApex = (zs: string[]) => [...zs].sort((a, b) => labels(a) - labels(b));
  const alternatives = byApex(known).slice(0, 5);
  for (const raw of hosts) {
    const host = raw?.toLowerCase();
    if (!isDnsName(host)) continue;
    const match = byApex(known.filter((z) => under(host, z)))[0];
    if (match) return { zone: match, source: 'host', alternatives };
  }
  if (hubZone) {
    const hub = hubZone.toLowerCase();
    const parent = byApex(domains.map((d) => d.toLowerCase()).filter((d) => under(hub, d)))[0];
    return { zone: parent ?? hub, source: 'hub', alternatives };
  }
  return { zone: byApex(domains.map((d) => d.toLowerCase()))[0], source: 'master', alternatives };
}

/** DB wrapper. `hostHint` = the Host the browser used to reach the UI (forwarded by nginx). */
export async function suggestEndpoint(hostHint?: string | null): Promise<(ZoneSuggestion & { endpoint: string }) | null> {
  const [settings, masterDomains] = await Promise.all([
    prisma.appSettings.findUnique({ where: { id: 'default' }, select: { acmeDelegationZone: true } }),
    prisma.domain.findMany({ where: { traefik: { role: 'MASTER' } }, select: { name: true }, orderBy: { createdAt: 'asc' } }),
  ]);
  let frontendHost: string | null = null;
  try { frontendHost = process.env.FRONTEND_URL ? new URL(process.env.FRONTEND_URL).hostname : null; } catch { /* not a URL */ }
  const pick = pickServerZone({ hosts: [hostHint, frontendHost], domains: masterDomains.map((d) => d.name), hubZone: settings?.acmeDelegationZone });
  return pick ? { ...pick, endpoint: `vpn.${pick.zone}:${NEBULA_LISTEN_PORT}`, alternatives: pick.alternatives.map((z) => `vpn.${z}:${NEBULA_LISTEN_PORT}`) } : null;
}
