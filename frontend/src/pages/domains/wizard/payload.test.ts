/**
 * Non-regression net: the wizard's POST /domains body equals the legacy
 * DomainNew form's, on every fixture (simple / www + forceHttps / wildcards /
 * local). The legacy builder is frozen here verbatim.
 */
import { describe, it, expect } from 'vitest';
import { DOMAIN_WIZARD_INITIAL, toCreateDomainPayload, toDynHostPayload, stepKeys } from './payload';
import type { DomainFormData } from '../GeneralTab';
import type { DomainWizardValues } from './types';

/** Verbatim legacy DomainNew.handleSubmit (pre-wizard); the form had no `disableLanOnly` (S3, update-only). */
const legacyCreatePayload = ({ disableLanOnly: _s3UpdateOnly, ...formData }: DomainFormData) => ({ ...formData, traefikId: formData.traefikId || null });

const form = (over: Partial<DomainFormData>): DomainFormData => ({ ...DOMAIN_WIZARD_INITIAL.domain, ...over });
const values = (domain: DomainFormData, over: Partial<DomainWizardValues> = {}): DomainWizardValues => ({ ...DOMAIN_WIZARD_INITIAL, domain, ...over });

describe('toCreateDomainPayload === legacy form payload', () => {
  it.each([
    ['simple', form({ name: 'example.fr', traefikId: 'i1' })],
    ['www + forceHttps off', form({ name: 'example.fr', traefikId: 'i1', wwwRedirect: 'APEX_TO_WWW', forceHttps: false, description: 'site' })],
    ['wildcards', form({ name: 'example.fr', traefikId: 'i1', wildcardSans: ['*.api.example.fr'] })],
    ['local, unassigned', form({ name: 'nas.lan', traefikId: '' })],
  ])('%s', (_l, domain) => {
    const payload = toCreateDomainPayload(values(domain));
    expect('disableLanOnly' in payload).toBe(false); // S3: update-only, never sent on creation
    expect(payload).toEqual(legacyCreatePayload(domain));
  });

  it('adds ovhCredentialId ONLY for an OVH_API DynHost (optional field of the schema)', () => {
    const domain = form({ name: 'example.net', traefikId: 'i1' });
    const withApi = values(domain, { options: { setupLocalDns: false, wantDynHost: true, ovhCredentialId: 'c2' }, dynhost: { ...DOMAIN_WIZARD_INITIAL.dynhost, provider: 'OVH_API' } });
    expect(toCreateDomainPayload(withApi)).toEqual({ ...legacyCreatePayload(domain), ovhCredentialId: 'c2' });
    const classic = values(domain, { options: { setupLocalDns: false, wantDynHost: true, ovhCredentialId: 'c2' } });
    expect(toCreateDomainPayload(classic)).toEqual(legacyCreatePayload(domain));
  });
});

describe('regression: removed fields never reach the strict schema', () => {
  it('a stale draft field (`provider`, removed) or any unknown key on the form is dropped from the create payload', () => {
    const stale = { ...form({ name: 'example.fr', traefikId: 'i1' }), provider: 'MANUAL', ghost: 1 } as unknown as DomainFormData;
    const payload = toCreateDomainPayload(values(stale));
    expect(payload).not.toHaveProperty('provider');
    expect(payload).not.toHaveProperty('ghost');
    expect(payload).toEqual(legacyCreatePayload(form({ name: 'example.fr', traefikId: 'i1' })));
  });
});

describe('toDynHostPayload / stepKeys', () => {
  it('mirrors DynHostTab.handleSaveDynhost (hostname defaults to the domain, creds only for DynDNS2 protocols)', () => {
    const v = values(form({ name: 'Example.fr' }), { dynhost: { provider: 'OVH', hostname: '', username: 'u', checkInterval: '120', enabled: true }, dynhostPassword: 'p' });
    expect(toDynHostPayload(v)).toEqual({ provider: 'OVH', hostname: 'example.fr', enabled: true, checkInterval: 120, username: 'u', password: 'p' });
    const api = values(form({ name: 'example.fr' }), { dynhost: { provider: 'OVH_API', hostname: 'www.example.fr', username: 'u', checkInterval: 'x', enabled: false }, dynhostPassword: 'p' });
    expect(toDynHostPayload(api)).toEqual({ provider: 'OVH_API', hostname: 'www.example.fr', enabled: false, checkInterval: 300 });
  });

  it('steps: challenge skipped for a local name, dynhost only when asked', () => {
    expect(stepKeys(values(form({ name: 'example.fr' })))).toEqual(['domain', 'routing', 'challenge', 'summary']);
    expect(stepKeys(values(form({ name: 'nas.lan' })))).toEqual(['domain', 'routing', 'summary']);
    expect(stepKeys(values(form({ name: 'example.fr' }), { options: { setupLocalDns: false, wantDynHost: true, ovhCredentialId: '' } }))).toEqual(['domain', 'routing', 'challenge', 'dynhost', 'summary']);
  });
});
