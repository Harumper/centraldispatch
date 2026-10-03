// SPDX-License-Identifier: AGPL-3.0-or-later
/** A port already published on the Docker host (GET /traefik/host-ports). */
export interface HostPortUse {
  port: number;
  proto: 'tcp' | 'udp';
  container: string;
  /** Our instance owning that container, null for a foreign container. */
  instance: string | null;
}

/** The TCP ports among `ports` (form values, possibly empty or invalid) that the host already uses. */
export function takenHostPorts(uses: readonly HostPortUse[], ports: ReadonlyArray<number | string | null | undefined>): HostPortUse[] {
  const wanted = new Set(ports.map((p) => Number(p)).filter((p) => Number.isInteger(p) && p > 0));
  return uses.filter((u) => u.proto === 'tcp' && wanted.has(u.port));
}
