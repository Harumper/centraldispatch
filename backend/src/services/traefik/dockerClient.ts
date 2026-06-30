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
