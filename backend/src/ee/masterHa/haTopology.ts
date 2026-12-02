// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Master HA, one machine (lot 3, docs/certificate-engine.md) — the topology, pure:
 *  - active only when the Master is STATELESS (masterTlsSource = CD_FILES: no ACME state, every
 *    replica serves the same /certs files) AND masterReplicas ≥ 2 AND the edge subnet is known;
 *  - replica 1 keeps the Master's container name (every existing reference — drift, logs, stats,
 *    dispatchers' error pages — stays valid); the others are `<master>-r2…rN`;
 *  - `<master>-edge` (HAProxy) is the ONLY container binding the public host ports; it reaches
 *    the replicas over `cd-edge-<master>`, whose subnet is the only PROXY-protocol trusted source.
 * HA is an isolable module (core touch points call these functions; with HA off they are no-ops),
 * so it can move to ee/ without a refactor.
 */
export interface HaSettings { masterTlsSource?: string | null; masterReplicas?: number | null; masterEdgeSubnet?: string | null }

export const MAX_REPLICAS = 5;
export const haActive = (s: HaSettings | null | undefined): boolean =>
  s?.masterTlsSource === 'CD_FILES' && (s.masterReplicas ?? 1) >= 2 && !!s.masterEdgeSubnet;

const slug = (master: string) => master.replace(/^traefik-/, '');
export const edgeName = (master: string) => `${master}-edge`;
export const edgeNetworkName = (master: string) => `cd-edge-${slug(master)}`;
/** Container names of the replicas: [master, master-r2, …]. */
export const replicaNames = (master: string, n: number): string[] => Array.from({ length: Math.max(1, n) }, (_, i) => (i === 0 ? master : `${master}-r${i + 1}`));
/** HAProxy server name of a replica container. */
export const serverName = (master: string, container: string) => (container === master ? 'r1' : container.slice(master.length + 1));
export const isReplicaOf = (master: string, container: string) => container === master || new RegExp(`^${master.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-r\\d+$`).test(container);

export interface PublicEntryPoint { name: string; port: number }

/** The Master's public TCP entry points (what the edge publishes and forwards); UDP is refused by enable. */
export function publicEntryPoints(i: { httpPort: number; httpsPort: number; entryPoints?: Array<{ name: string; port: number; transport: string }> | null }): PublicEntryPoint[] {
  const eps = i.entryPoints ?? [];
  if (eps.length === 0) return [{ name: 'web', port: i.httpPort }, { name: 'websecure', port: i.httpsPort }];
  return eps.filter((e) => e.transport !== 'UDP').map((e) => ({ name: e.name, port: e.port }));
}
