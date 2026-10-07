// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Host routing table from a bind-mounted /proc/1/net/route (read-only). The official
 * Nebula image is FROM scratch (no `ip`), so the API reads the host table itself.
 */
import { promises as fs } from 'fs';
import { HOST_ROUTE_FILE } from './vpnConstants.js';
import { formatCidr, type Cidr } from './cidr.js';

export interface HostRoute { iface: string; cidr: Cidr }

/** /proc/net/route stores addresses as little-endian hex (00 2A 00 0A → 10.0.42.0). */
function hexLeToInt(hex: string): number {
  const b = hex.match(/../g) ?? [];
  return parseInt(b.reverse().join(''), 16) >>> 0;
}

function prefixOfMask(mask: number): number {
  let n = 0;
  for (let m = mask; m; m = (m << 1) >>> 0) n++;
  return n;
}

export function parseRouteTable(text: string): HostRoute[] {
  return text.split('\n').slice(1).map((line) => line.trim().split(/\s+/)).filter((f) => f.length >= 8)
    .map(([iface, dest, , , , , , mask]) => ({ iface, cidr: { network: hexLeToInt(dest), prefix: prefixOfMask(hexLeToInt(mask)) } }))
    .filter((r) => r.cidr.prefix > 0); // skip the default route
}

/** null = the table is not mounted (preflight then checks Docker networks only). */
export async function readHostRoutes(file = HOST_ROUTE_FILE): Promise<HostRoute[] | null> {
  try {
    return parseRouteTable(await fs.readFile(file, 'utf8'));
  } catch {
    return null;
  }
}

export function describeRoute(r: HostRoute): string {
  return `${formatCidr(r.cidr)} (${r.iface})`;
}
