// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The bind mounts of a Traefik instance — ONE source for the compose preview and the real create.
 *  - traefik.yml (read-only) and the dynamic config (the Master mounts the DIRECTORY, dispatchers
 *    the single file);
 *  - /letsencrypt (acme.json) for an ACME emitter only — never for a Master that serves CD's
 *    certificates as files (certificate socle, lot 2);
 *  - /certs (read-only) on the MASTER ONLY (C4): it is where CD materializes certificates and
 *    keys; a dispatcher never terminates public TLS and must not see them.
 */
import { HOST_CERTS_PATH } from './dockerClient.js';
import { masterServesFiles } from './acmeEmitter.js';

export function instanceBinds(instance: { role: string }, hostPath: string, settings?: { masterTlsSource?: string | null } | null): string[] {
  const master = instance.role === 'MASTER';
  return [
    `${hostPath}/traefik.yml:/etc/traefik/traefik.yml:ro`,
    master ? `${hostPath}/dynamic:/etc/traefik/dynamic` : `${hostPath}/dynamic.yml:/etc/traefik/dynamic.yml:ro`,
    ...(masterServesFiles(instance, settings) ? [] : [`${hostPath}/letsencrypt:/letsencrypt`]),
    ...(master ? [`${HOST_CERTS_PATH}:/certs:ro`] : []),
  ];
}
