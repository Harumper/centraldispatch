// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Docker guard — its configuration (environment of the guard container, never of the API):
 *  - GUARD_BIND_ROOTS: `hostPath=localPath;…` — the ONLY host directories a container may bind, each mounted read-only
 *    in the guard at localPath so every component of a bind source can be checked with lstat (no symlink out);
 *  - GUARD_VOLUMES: named volumes a container may mount (default: the instances volume);
 *  - GUARD_PROTECTED_NETWORKS: networks no container may join (the guard ↔ socket proxy and API ↔ guard networks —
 *    joining them would bypass the guard); GUARD_DATA_NETWORK: the database network, cd-certs only;
 *  - GUARD_PROFILE=dev: the dev cert-manager runs as root on the source bind mount and an anonymous node_modules volume.
 */
export interface BindRoot { host: string; local: string }
export interface GuardConfig {
  bindRoots: BindRoot[];
  volumes: ReadonlySet<string>;
  protectedNetworks: ReadonlySet<string>;
  dataNetwork: string;
  dev: boolean;
}

const list = (v: string | undefined, fallback: string[]): string[] => (v ? v.split(/[;,]/).map((s) => s.trim()).filter(Boolean) : fallback);
const trimSlash = (p: string) => (p.length > 1 ? p.replace(/\/+$/, '') : p);

export function loadConfig(env: NodeJS.ProcessEnv = process.env): GuardConfig {
  const bindRoots = list(env.GUARD_BIND_ROOTS, []).map((pair) => {
    const [host, local] = pair.split('=');
    return { host: trimSlash(host ?? ''), local: trimSlash(local ?? '') };
  }).filter((r) => r.host.startsWith('/') && r.local.startsWith('/'));
  return {
    bindRoots,
    volumes: new Set(list(env.GUARD_VOLUMES, ['traefik_manager_instances'])),
    protectedNetworks: new Set(list(env.GUARD_PROTECTED_NETWORKS, ['traefik_manager_net_dockerproxy', 'traefik_manager_net_docker'])),
    dataNetwork: env.GUARD_DATA_NETWORK || 'traefik_manager_net',
    dev: env.GUARD_PROFILE === 'dev',
  };
}
