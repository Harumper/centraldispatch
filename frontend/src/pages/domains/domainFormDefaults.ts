// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DomainFormData } from './GeneralTab';

/**
 * Keys the domain create/update payload may carry — exactly the current form model.
 * The backend schema is strict: a stale key (e.g. `provider`, removed in c9045c9c) smuggled
 * in by an old sessionStorage draft or a whole-object spread must never reach the body.
 */
export const DOMAIN_FORM_FIELDS = ['name', 'description', 'traefikId', 'certificateType', 'certMode', 'wildcardSans', 'wwwRedirect', 'forceHttps', 'disableLanOnly', 'acmeCredentialId'] as const satisfies ReadonlyArray<keyof DomainFormData>;

/** Maison TLS: the certificate fields — set at CREATION (the wizard), then managed in the TLS home only. */
export const DOMAIN_CERT_FIELDS = ['certificateType', 'certMode', 'wildcardSans', 'acmeCredentialId'] as const satisfies ReadonlyArray<keyof DomainFormData>;

/** The domain page's General save: the form fields WITHOUT the certificate ones — a stale value loaded in the form
 * must never overwrite what the TLS home just changed (the route takes a partial update). */
export function pickDomainEditFields(form: object): Record<string, unknown> {
  const out = pickDomainFormFields(form);
  for (const k of DOMAIN_CERT_FIELDS) delete out[k];
  return out;
}

/** Copy only the known form fields (drops anything else). */
export function pickDomainFormFields(form: object): Record<string, unknown> {
  const src = form as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const k of DOMAIN_FORM_FIELDS) if (k in src) out[k] = src[k];
  // '' in the form = hub delegation = null on the wire (the schema wants a uuid or null)
  if ('acmeCredentialId' in out && !out.acmeCredentialId) out.acmeCredentialId = null;
  return out;
}

export const DOMAIN_FORM_INITIAL: DomainFormData = {
  name: '', description: '', traefikId: '',
  certificateType: 'LETSENCRYPT', certMode: 'DNS_WILDCARD',
  wildcardSans: [], wwwRedirect: 'NONE', forceHttps: true, disableLanOnly: false, acmeCredentialId: '',
};
