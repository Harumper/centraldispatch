import Docker from 'dockerode';

export const docker: Docker = new Docker({ socketPath: '/var/run/docker.sock' });

/**
 * Résolution de conteneur par nom EXACT. Le filtre `name` de Docker est un
 * SUBSTRING match : il ramène aussi `${name}-rollback`, `${name}-dynamic`, etc.
 * On filtre donc sur l'égalité stricte du nom. `client` est injecté pour couvrir
 * les modules qui instancient leur propre Docker (updateOperations, scheduledCheck…).
 * Invariant : ne retourne un conteneur que si l'un de ses Names vaut exactement `/name`.
 */
export async function findContainerByName(
  name: string,
  opts: { all?: boolean; client?: Docker } = {}
): Promise<Docker.ContainerInfo | null> {
  const client = opts.client ?? docker;
  const list = await client.listContainers({ all: opts.all ?? true, filters: { name: [name] } });
  return list.find(c => c.Names.some(n => n.replace(/^\//, '') === name)) ?? null;
}

// Pinned Traefik image for all managed instances. Override with TRAEFIK_IMAGE
// to upgrade in a controlled way (never use a floating ':latest' tag).
export const TRAEFIK_IMAGE: string = process.env.TRAEFIK_IMAGE || 'traefik:v3.7.5';

export const CONFIG_BASE_PATH: string = process.env.TRAEFIK_CONFIG_PATH || '/app/traefik-instances';
export const HOST_CONFIG_PATH: string = process.env.HOST_CONFIG_PATH || '/var/lib/docker/volumes/traefik_manager_instances/_data';
export const HOST_CERTS_PATH: string = process.env.HOST_CERTS_PATH || '/docker_server/traefik_manager/certs';

// ─── A2/NETWORK — isolated control-network topology ─────────────────────────
// Kill-switch (scope A2 only). When set, deployInstance keeps the flat
// historical traefik_network instead of per-dispatcher cd-ctrl-* isolation.
// Does NOT affect A1 (socket) or A3 (non-root). External-network attachment
// (cd-ext-*) stays active in BOTH modes (orthogonal — a topology rollback must
// not re-break NetBird). NOTE (Stage 1): these helpers are defined but NOT yet
// wired into createContainer; wiring lands in Stage 2.
export const CD_LEGACY_TOPOLOGY: boolean = process.env.CD_LEGACY_TOPOLOGY === '1';
export const LEGACY_FLAT_NETWORK = 'traefik_network';

/** Managed control-network name for an instance, derived from its containerName. */
export function controlNetworkName(containerName: string): string {
  return `cd-ctrl-${containerName.replace(/^traefik-/, '')}`;
}

/** External (non-app-managed) networks follow the cd-ext-* convention. */
export function isExternal(networkName: string): boolean {
  return networkName.startsWith('cd-ext-');
}

/**
 * Ensure a MANAGED control network exists. Bridge, NON-internal — `--internal`
 * cuts egress to external IP backends (502, pilot finding). Idempotent
 * (409 = race/already-exists is swallowed). Never used for cd-ext-* networks,
 * which belong to external stacks and must pre-exist.
 */
export async function ensureControlNetwork(name: string): Promise<void> {
  try {
    await docker.getNetwork(name).inspect();
    return; // already exists
  } catch {
    // absent — create below
  }
  try {
    await docker.createNetwork({
      Name: name,
      Driver: 'bridge',
      Internal: false, // NON-internal: egress to external backends must work
      CheckDuplicate: true,
      Labels: { 'traefik-manager.role': 'control', 'traefik-manager.network': name },
    });
    console.log(`[Docker] Control network created: ${name}`);
  } catch (e: unknown) {
    if ((e as { statusCode?: number }).statusCode !== 409) throw e; // 409 = race → ok
  }
}

/**
 * Attach a container (resolved by EXACT name) to a network. Idempotent: a
 * container already on the network (403/409) is treated as success. For EXTERNAL
 * networks, pass { allowMissing: true } so a missing cd-ext-* network is a
 * WARN + skip instead of an error — the Master must never fall because an
 * external stack's network is absent (only that stack's routing 502s).
 */
export async function connectContainerToNetwork(
  networkName: string,
  containerName: string,
  opts: { allowMissing?: boolean } = {}
): Promise<void> {
  const info = await findContainerByName(containerName);
  if (!info) return; // container not (yet) present — nothing to attach
  try {
    await docker.getNetwork(networkName).connect({ Container: info.Id });
    console.log(`[Docker] ${containerName} connected to ${networkName}`);
  } catch (e: unknown) {
    const code = (e as { statusCode?: number }).statusCode;
    if (code === 403 || code === 409) return; // already connected → ok
    if (code === 404 && opts.allowMissing) {
      console.warn(`[Docker] Network ${networkName} absent — skipped attaching ${containerName} (external network not up?)`);
      return;
    }
    throw e;
  }
}

/**
 * A2-NETLIFE: detach a container (by EXACT name) from a network. Idempotent — a
 * container not on the network (403) or a missing network/container (404) is a
 * no-op. Used before removing a cd-ctrl (Docker refuses to rm a network in use).
 */
export async function disconnectContainerFromNetwork(networkName: string, containerName: string): Promise<void> {
  const info = await findContainerByName(containerName);
  if (!info) return;
  try {
    await docker.getNetwork(networkName).disconnect({ Container: info.Id });
    console.log(`[Docker] ${containerName} disconnected from ${networkName}`);
  } catch (e: unknown) {
    const code = (e as { statusCode?: number }).statusCode;
    if (code === 403 || code === 404) return; // not connected / no such network → ok
    throw e;
  }
}

/** A2-NETLIFE: remove a network if it exists. Idempotent (404 → no-op). Only ever
 * called for app-managed cd-ctrl-* networks, never for external cd-ext-*. */
export async function removeNetworkIfExists(name: string): Promise<void> {
  try {
    await docker.getNetwork(name).remove();
    console.log(`[Docker] Control network removed: ${name}`);
  } catch (e: unknown) {
    if ((e as { statusCode?: number }).statusCode === 404) return;
    throw e;
  }
}

/** A2-NETLIFE: names of containers currently attached to a network (empty array
 * if the network is absent). */
export async function listNetworkContainerNames(name: string): Promise<string[]> {
  try {
    const info = await docker.getNetwork(name).inspect() as { Containers?: Record<string, { Name?: string }> };
    return Object.values(info.Containers || {}).map(c => c.Name).filter((n): n is string => !!n);
  } catch (e: unknown) {
    if ((e as { statusCode?: number }).statusCode === 404) return [];
    throw e;
  }
}
