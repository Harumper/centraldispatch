// SPDX-License-Identifier: AGPL-3.0-or-later
/** ACME directory presets. Staging issues browser-untrusted test certificates with generous rate limits. */
export const ACME_PRODUCTION = 'https://acme-v02.api.letsencrypt.org/directory';
export const ACME_STAGING = 'https://acme-staging-v02.api.letsencrypt.org/directory';

export type AcmeServerPreset = 'production' | 'staging' | 'custom';

export function acmeServerPreset(url: string | null | undefined): AcmeServerPreset {
  if (!url || url === ACME_PRODUCTION) return 'production';
  if (url === ACME_STAGING) return 'staging';
  return 'custom';
}

/** Any Let's Encrypt staging directory (v02 or a future one). */
export function isStagingServer(url: string | null | undefined): boolean {
  return !!url && /acme-staging/i.test(url);
}
