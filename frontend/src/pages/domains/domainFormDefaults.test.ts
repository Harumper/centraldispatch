// SPDX-License-Identifier: AGPL-3.0-or-later
/** Maison TLS C1 — the certificate fields go with a CREATION (the wizard) and never with the domain page's General save. */
import { describe, it, expect } from 'vitest';
import { DOMAIN_FORM_INITIAL, DOMAIN_CERT_FIELDS, pickDomainEditFields, pickDomainFormFields } from './domainFormDefaults';

const form = { ...DOMAIN_FORM_INITIAL, name: 'a.example.test', certMode: 'HTTP_PER_HOST' as const, wildcardSans: ['*.x.a.example.test'], acmeCredentialId: 'cred', stale: 'x' };

describe('domain form payloads', () => {
  it('the edit save (General tab) drops the certificate fields; the create payload keeps them', () => {
    const edit = pickDomainEditFields(form);
    for (const k of DOMAIN_CERT_FIELDS) expect(edit).not.toHaveProperty(k);
    expect(edit).not.toHaveProperty('stale');
    expect(pickDomainFormFields(form)).toMatchObject({ certificateType: 'LETSENCRYPT', certMode: 'HTTP_PER_HOST', wildcardSans: ['*.x.a.example.test'] });
    expect(pickDomainFormFields(form)).not.toHaveProperty('acmeCredentialId'); // lot D3: a stale draft's credential never passes the allowlist
  });
});
