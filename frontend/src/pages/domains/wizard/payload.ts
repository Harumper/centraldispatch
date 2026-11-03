// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DomainWizardValues, StepKey } from './types';
import { isLocalDomainName } from './localDomain';
import { DOMAIN_FORM_INITIAL, pickDomainFormFields } from '../domainFormDefaults';

export const DOMAIN_WIZARD_INITIAL: DomainWizardValues = {
  domain: { ...DOMAIN_FORM_INITIAL },
  options: { setupLocalDns: false, wantDynHost: false, dnsCredentialId: '' },
  dynhost: { provider: 'OVH', hostname: '', username: '', checkInterval: 300, enabled: true },
  dynhostPassword: '',
  challenge: { result: null, acknowledged: false, blocker: { result: null, acknowledged: false } },
};

/**
 * POST /domains body — MUST stay byte-identical to the legacy DomainNew form
 * (`{ ...formData, traefikId: formData.traefikId || null }`), guarded by
 * payload.test.ts. The only addition: the domain's OVH API credential when a
 * DynHost in OVH_API mode is configured (optional field of CreateDomainSchema).
 * `disableLanOnly` (S3) is an update-time field of an existing localZone domain:
 * it is dropped here (no zone exists at creation; UpdateDomainSchema only).
 * Built from the field allowlist, never a raw spread: a draft saved by an older form
 * (with the removed `provider`) would otherwise hit the strict schema → 400.
 * Masquage « Émission directe » (lot A): a new domain always issues through the hub — `acmeCredentialId` is sent null,
 * whatever an older draft (sessionStorage) still carries.
 */
export function toCreateDomainPayload(v: DomainWizardValues): Record<string, unknown> {
  const payload: Record<string, unknown> = { ...pickDomainFormFields(v.domain), traefikId: v.domain.traefikId || null };
  delete payload.disableLanOnly;
  payload.acmeCredentialId = null; // hub delegation only: never a direct issuance from a stale draft
  if (v.options.wantDynHost && v.dynhost.provider === 'OVH_API' && v.options.dnsCredentialId) {
    payload.dnsCredentialId = v.options.dnsCredentialId;
  }
  return payload;
}

/** POST /dynhost/domain/:id body (same shape as DynHostTab.handleSaveDynhost). */
export function toDynHostPayload(v: DomainWizardValues): Record<string, unknown> {
  const data: Record<string, unknown> = {
    provider: v.dynhost.provider,
    hostname: v.dynhost.hostname.trim() || v.domain.name.trim().toLowerCase(),
    enabled: v.dynhost.enabled,
    checkInterval: parseInt(String(v.dynhost.checkInterval)) || 300,
  };
  if (v.dynhost.provider !== 'OVH_API' && v.dynhost.username && v.dynhostPassword) {
    data.username = v.dynhost.username;
    data.password = v.dynhostPassword;
  }
  return data;
}

/** Steps depend on the values: no challenge for a local-suffix domain, DynHost only when asked. */
export function stepKeys(v: DomainWizardValues, localSuffixes?: string[]): StepKey[] {
  const keys: StepKey[] = ['domain', 'routing'];
  // No delegation to guide for a local suffix (no public zone) nor in HTTP-01 mode (no DNS at all).
  // L3: a domain issuing directly with its own credential has no CNAME to delegate either.
  if (!isLocalDomainName(v.domain.name, localSuffixes) && v.domain.certMode !== 'HTTP_PER_HOST') keys.push('challenge'); // hub only (lot A): the delegation step, always
  if (v.options.wantDynHost) keys.push('dynhost');
  keys.push('summary');
  return keys;
}
