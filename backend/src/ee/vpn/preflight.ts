// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/** Range preflight: the VPN range must not overlap the host's routes (LAN, bridges) nor Docker networks. */
import type Docker from 'dockerode';
import { docker as defaultClient } from '../../services/traefik/dockerClient.js';
import { parseCidr, overlaps, formatCidr, vpnRangeProblem } from './cidr.js';
import { readHostRoutes, type HostRoute } from './hostRoutes.js';
import { NEBULA_INTERFACE } from './vpnConstants.js';

export interface Conflict { source: 'host' | 'docker'; name: string; cidr: string }
export interface PreflightResult {
  valid: boolean;
  problem: ReturnType<typeof vpnRangeProblem> | 'malformed';
  conflicts: Conflict[];
  /** false when the host routing table is not mounted: only Docker networks were checked. */
  hostRoutesChecked: boolean;
}

export interface PreflightDeps { routes: () => Promise<HostRoute[] | null>; client: Docker }
const defaults: PreflightDeps = { routes: () => readHostRoutes(), client: defaultClient };

async function dockerSubnets(client: Docker): Promise<Array<{ name: string; cidr: string }>> {
  const nets = await client.listNetworks();
  return nets.flatMap((n) => (n.IPAM?.Config ?? []).map((c) => ({ name: n.Name, cidr: c.Subnet ?? '' }))).filter((s) => s.cidr.includes('.'));
}

export async function runPreflight(range: string, deps: PreflightDeps = defaults): Promise<PreflightResult> {
  const cidr = parseCidr(range);
  if (!cidr) return { valid: false, problem: 'malformed', conflicts: [], hostRoutesChecked: false };
  const problem = vpnRangeProblem(cidr);
  const routes = await deps.routes();
  const conflicts: Conflict[] = [];
  for (const r of routes ?? []) {
    // Our own interface carries the range once the VPN is up: not a conflict.
    if (r.iface !== NEBULA_INTERFACE && overlaps(cidr, r.cidr)) conflicts.push({ source: 'host', name: r.iface, cidr: formatCidr(r.cidr) });
  }
  for (const s of await dockerSubnets(deps.client).catch(() => [])) {
    const sub = parseCidr(s.cidr);
    if (!sub || !overlaps(cidr, sub)) continue;
    // A Docker network also shows up in the host table as br-xxxx: name it after the network instead.
    const known = conflicts.findIndex((c) => c.cidr === formatCidr(sub));
    const entry: Conflict = { source: 'docker', name: s.name, cidr: formatCidr(sub) };
    if (known >= 0) conflicts[known] = entry; else conflicts.push(entry);
  }
  return { valid: problem === null && conflicts.length === 0, problem, conflicts, hostRoutesChecked: routes !== null };
}
