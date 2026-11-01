// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Settings refonte lot 5, IA-4a (C4) — the DNS credentials are a sub-view of their OWN under Settings → Certificates
 * (list, creation, detail): they serve DNS-01 emission AND DynHost, so they are no sub-page of Emission. The former
 * `/ovh` routes redirect here.
 */
export const DNS_CREDENTIALS_PATH = '/settings/certificates/dns-credentials';
export const DNS_CREDENTIAL_NEW_PATH = `${DNS_CREDENTIALS_PATH}/new`;
export const dnsCredentialPath = (id: string) => `${DNS_CREDENTIALS_PATH}/${encodeURIComponent(id)}`;
/** Lot IA-4b (C4): the creation's breadcrumb goes up to Settings → Certificates (no « back to Emission » any more). */
export const DNS_CREDENTIALS_PARENT = '/settings/certificates';

/** `/ovh[/<rest>]` → the same page under its new home, query (returnTo…) and hash kept. */
export function legacyOvhTarget(rest: string | undefined, search = '', hash = ''): string {
  const tail = (rest ?? '').replace(/^\/+|\/+$/g, '');
  return `${DNS_CREDENTIALS_PATH}${tail ? `/${tail}` : ''}${search}${hash}`;
}
