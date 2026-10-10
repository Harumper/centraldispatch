// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot 5 — where a terminating Dispatcher's certificate directory lives: API side
 * <CERTS_DIR>/dispatchers/<name>, host side <HOST_CERTS_PATH>/dispatchers/<name> (the mounts module
 * passes HOST_CERTS_PATH), mounted read-only at /certs in THAT Dispatcher only.
 */
import path from 'node:path';

export const DISPATCHER_CERTS_MOUNT = '/certs';
const SUBDIR = 'dispatchers';

export const dispatcherCertsDir = (containerName: string) => path.join(process.env.CERTS_DIR || '/app/certs', SUBDIR, containerName);
export const dispatcherHostCertsDir = (hostCertsPath: string, containerName: string) => `${hostCertsPath}/${SUBDIR}/${containerName}`;

export const CA_FILE = 'acme-ca.pem';
/** The private CA bundle of the ACME server, inside the Dispatcher; null when none is configured (CERTS_ACME_CA_FILE). */
export const dispatcherCaPath = (): string | null => (process.env.CERTS_ACME_CA_FILE ? `${DISPATCHER_CERTS_MOUNT}/${CA_FILE}` : null);
