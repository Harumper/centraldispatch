// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Docker guard (containment lot E3) — exec and networks.
 *  - exec: only into a Traefik instance or HA replica (label `traefik-manager=instance`), as a non-root user (the exec's
 *    or, when empty, the container's), never privileged, and only the commands CentralDispatch runs: the metrics
 *    (:8082/metrics), the live routes (:8080/api/http/routers|services), the replica ping (:8080/ping), the healthcheck
 *    (`traefik healthcheck --ping`). An exec into the socket proxy (docker.sock) is the one this closes first.
 *  - network create: app-owned names only (cd-ctrl / cd-err / cd-edge / cd-acme / cd-xh), bridge or overlay;
 *  - network connect: never a protected network, never the socket proxy nor the guard (it would put them in reach).
 */
import type { GuardConfig } from './config.js';
import { userReason } from './createPolicy.js';

export interface ContainerView { Name?: string; Config?: { User?: string; Labels?: Record<string, string> } }
export type Inspect = (id: string) => Promise<ContainerView | null>;

const LOCAL = '(?:localhost|127\\.0\\.0\\.1)';
const EXEC_COMMANDS: RegExp[] = [
  new RegExp(`^wget -qO- http://${LOCAL}:8082/metrics$`),
  new RegExp(`^wget -qO- http://${LOCAL}:8080/api/http/(?:routers|services)$`),
  new RegExp(`^wget -qO- http://${LOCAL}:8080/ping$`),
  /^traefik healthcheck --ping$/,
];
const APP_NETWORK = /^cd-(?:ctrl|err|edge|acme|xh)-[a-z0-9][a-z0-9_.-]*$/;
const NETWORK_DRIVERS = new Set(['bridge', 'overlay']);
const GUARD_SERVICES = new Set(['dockerproxy', 'dockerguard']);

export interface ExecBody { Cmd?: string[]; User?: string; Privileged?: boolean }

export async function execReasons(id: string, b: ExecBody, inspect: Inspect): Promise<string[]> {
  const reasons: string[] = [];
  const target = await inspect(id);
  if (!target) return [`exec target unknown: ${id}`];
  if (target.Config?.Labels?.['traefik-manager'] !== 'instance') reasons.push(`exec target is not a Traefik instance: ${target.Name ?? id}`);
  if (b.Privileged) reasons.push('privileged exec refused');
  const user = userReason(b.User || target.Config?.User);
  if (user) reasons.push(`exec ${user}`);
  const cmd = (b.Cmd ?? []).join(' ');
  if (!EXEC_COMMANDS.some((re) => re.test(cmd))) reasons.push(`exec command not CentralDispatch's: ${cmd || '(none)'}`);
  return reasons;
}

export function networkCreateReasons(b: { Name?: string; Driver?: string }): string[] {
  const reasons: string[] = [];
  if (!b.Name || !APP_NETWORK.test(b.Name)) reasons.push(`network name not app-owned: ${b.Name ?? '(none)'}`);
  if (!NETWORK_DRIVERS.has(b.Driver ?? 'bridge')) reasons.push(`network driver refused: ${b.Driver}`);
  return reasons;
}

export async function networkConnectReasons(network: string, b: { Container?: string }, cfg: GuardConfig, inspect: Inspect): Promise<string[]> {
  const reasons: string[] = [];
  if (cfg.protectedNetworks.has(network)) reasons.push(`protected network refused: ${network}`);
  const target = b.Container ? await inspect(b.Container) : null;
  const service = target?.Config?.Labels?.['com.docker.compose.service'];
  if (service && GUARD_SERVICES.has(service)) reasons.push(`the ${service} container is never connected to another network`);
  return reasons;
}
