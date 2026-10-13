// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Settings refonte lot 5 — the DNS credentials (DNS-01 emission) live under Settings → Certificates → Emission,
 * as a sub-page (list, creation, detail: too heavy to inline). The former `/ovh` routes redirect here.
 */
export const DNS_CREDENTIALS_PATH = '/settings/certificates/dns-credentials';
export const DNS_CREDENTIAL_NEW_PATH = `${DNS_CREDENTIALS_PATH}/new`;
export const dnsCredentialPath = (id: string) => `${DNS_CREDENTIALS_PATH}/${encodeURIComponent(id)}`;
/** Back to where the credentials are introduced (Certificates → Emission). */
export const DNS_CREDENTIALS_PARENT = '/settings/certificates#cert-emission';

/** `/ovh[/<rest>]` → the same page under its new home, query (returnTo…) and hash kept. */
export function legacyOvhTarget(rest: string | undefined, search = '', hash = ''): string {
  const tail = (rest ?? '').replace(/^\/+|\/+$/g, '');
  return `${DNS_CREDENTIALS_PATH}${tail ? `/${tail}` : ''}${search}${hash}`;
}
