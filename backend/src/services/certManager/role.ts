// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot CM — where the certificate engine runs. The cert-manager container (CD_ROLE=cert-manager,
 * the API's own image) is the single renewer: issuance, renewal, HTTP-01, the Masters' /certs and
 * tls.yml. The API only reads and writes jobs. CERT_ENGINE=local keeps the engine in-process — for
 * the test suites (set in their setup) and a bare-metal install without Docker.
 */
export const CERT_MANAGER_ROLE = 'cert-manager';
export const CERT_MANAGER_NAME = 'cd-certs';
/** The cert-manager's name on the Master's ACME channel and its HTTP port (HTTP-01 + health). */
export const CERT_MANAGER_ALIAS = 'cd-certs';
export const CERT_MANAGER_PORT = 3100;

export const isCertManager = (): boolean => process.env.CD_ROLE === CERT_MANAGER_ROLE;
export const engineLocal = (): boolean => isCertManager() || process.env.CERT_ENGINE === 'local';
