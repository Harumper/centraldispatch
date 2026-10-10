// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Certificate socle — the on/off switch and the ACME directory. Two explicit gates:
 *  - EXP02_WILDCARD_ISSUER=1 (the EXP-02 flag, kept): the socle runs at all — off by default;
 *  - CERTS_ACME_DIRECTORY: unset or `staging` = Let's Encrypt STAGING (the default, harmless);
 *    `production` = Let's Encrypt production (real certificates, real quota) — only that literal;
 *    an https URL = another ACME server (a private CA, or Pebble on a test bench).
 * Production is never reached by default or by a typo.
 */
export const LETSENCRYPT_STAGING = 'https://acme-staging-v02.api.letsencrypt.org/directory';
export const LETSENCRYPT_PRODUCTION = 'https://acme-v02.api.letsencrypt.org/directory';

export class IssuerDisabledError extends Error {
  constructor() { super('the certificate issuer is off (set EXP02_WILDCARD_ISSUER=1 to enable it)'); }
}

export const issuerEnabled = (env: NodeJS.ProcessEnv = process.env): boolean => env.EXP02_WILDCARD_ISSUER === '1';

export function acmeDirectory(env: NodeJS.ProcessEnv = process.env): string {
  const v = (env.CERTS_ACME_DIRECTORY ?? '').trim();
  if (v === 'production') return LETSENCRYPT_PRODUCTION;
  if (v === '' || v === 'staging') return LETSENCRYPT_STAGING;
  if (/^https:\/\/\S+$/.test(v)) return v;
  throw new Error(`CERTS_ACME_DIRECTORY must be "staging", "production" or an https URL (got "${v}")`);
}

export const isProductionDirectory = (directory: string): boolean => directory === LETSENCRYPT_PRODUCTION;
