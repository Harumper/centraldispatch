// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The bind mounts of a Traefik instance — ONE source for the compose preview and the real create.
 *  - traefik.yml (read-only) and the dynamic config (the Master mounts the DIRECTORY, dispatchers
 *    the single file);
 *  - /letsencrypt (acme.json) for an ACME emitter only — never for a Master that serves CD's
 *    certificates as files (certificate socle, lot 2);
 *  - /certs/cd (read-only) on the MASTER ONLY (C4): it is where CD materializes the Master's
 *    certificates and keys; a dispatcher never terminates public TLS and must not see them —
 *    except a Dispatcher terminating TLS for a domain (lot 5), which gets ITS OWN directory only
 *    (<certs>/dispatchers/<name> at /certs). Neither sees the other's keys, never the root.
 */
import { HOST_CERTS_PATH } from './dockerClient.js';
import { masterServesFiles } from './acmeEmitter.js';
import { isTerminatingDispatcher, type TerminationDomain } from './dispatcherTls/termination.js';
import { DISPATCHER_CERTS_MOUNT, dispatcherHostCertsDir } from './dispatcherTls/dispatcherPaths.js';

type MountInstance = { role: string; parentId?: string | null; containerName?: string; wafEnabled?: boolean | null; domains?: TerminationDomain[] | null };

export function instanceBinds(instance: MountInstance, hostPath: string, settings?: { masterTlsSource?: string | null } | null): string[] {
  const master = instance.role === 'MASTER';
  const terminating = !master && !!instance.containerName && isTerminatingDispatcher(instance);
  return [
    `${hostPath}/traefik.yml:/etc/traefik/traefik.yml:ro`,
    master ? `${hostPath}/dynamic:/etc/traefik/dynamic` : `${hostPath}/dynamic.yml:/etc/traefik/dynamic.yml:ro`,
    ...(masterServesFiles(instance, settings) ? [] : [`${hostPath}/letsencrypt:/letsencrypt`]),
    ...(master ? [`${HOST_CERTS_PATH}/cd:/certs/cd:ro`] : []),
    ...(terminating ? [`${dispatcherHostCertsDir(HOST_CERTS_PATH, String(instance.containerName))}:${DISPATCHER_CERTS_MOUNT}:ro`] : []),
  ];
}
