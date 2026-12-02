// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot 1 ACME — the cleaned domain form payload must stay accepted by the strict
 * schemas (the dockerNetwork lesson: never remove a form field the schema needs
 * without proving the new shape). Mirrors EXPECTED_CREATE_PAYLOAD in
 * frontend/src/pages/domains/DomainNew.test.tsx.
 */
import { describe, it, expect } from '@jest/globals';
import { CreateDomainSchema, UpdateDomainSchema } from '../src/schemas/domain.js';

const createPayload = {
  name: 'example.test', description: '', traefikId: null,
  certificateType: 'LETSENCRYPT', certMode: 'DNS_WILDCARD', wildcardSans: [], wwwRedirect: 'NONE', forceHttps: true,
};

describe('CreateDomainSchema — cleaned DomainNew payload', () => {
  it('rejects the removed provider key BY NAME (the prod 400 "Unrecognized key: provider")', () => {
    const r = CreateDomainSchema.safeParse({ ...createPayload, provider: 'MANUAL' });
    expect(r.success).toBe(false);
    if (!r.success) expect(JSON.stringify(r.error.issues)).toMatch(/provider/);
  });

  it('accepts the payload without autoSync / dnsCredentialId', () => {
    const r = CreateDomainSchema.safeParse(createPayload);
    expect(r.success).toBe(true);
  });

  it('rejects a client-chosen provider: the value is derived server-side from the suffix', () => {
    for (const provider of ['OVH', 'MANUAL', 'LOCAL', 'CLOUDFLARE']) {
      expect(CreateDomainSchema.safeParse({ ...createPayload, provider }).success).toBe(false);
      expect(UpdateDomainSchema.safeParse({ provider }).success).toBe(false);
    }
  });

  it('still tolerates the old optional fields (other clients, snapshots) — they are optional, not removed', () => {
    expect(CreateDomainSchema.safeParse({ ...createPayload, autoSync: false, dnsCredentialId: null }).success).toBe(true);
  });
});

describe('Lot A1 — certMode', () => {
  it('accepts both modes on create and update, rejects anything else; optional (DB default DNS_WILDCARD)', () => {
    for (const certMode of ['DNS_WILDCARD', 'HTTP_PER_HOST']) {
      expect(CreateDomainSchema.safeParse({ ...createPayload, certMode }).success).toBe(true);
      expect(UpdateDomainSchema.safeParse({ certMode }).success).toBe(true);
    }
    expect(CreateDomainSchema.safeParse({ ...createPayload, certMode: 'MANUAL' }).success).toBe(false);
    expect(UpdateDomainSchema.safeParse({ certMode: 'HTTP' }).success).toBe(false);
    const { certMode: _omitted, ...withoutMode } = createPayload;
    const r = CreateDomainSchema.safeParse(withoutMode);
    expect(r.success && 'certMode' in r.data).toBe(false); // optional: the DB default applies
  });
  it('MANUAL is no longer a certificate type', () => {
    expect(CreateDomainSchema.safeParse({ ...createPayload, certificateType: 'MANUAL' }).success).toBe(false);
    expect(CreateDomainSchema.safeParse({ ...createPayload, certificateType: 'NONE' }).success).toBe(true);
  });
});

describe('UpdateDomainSchema — DomainDetail payload', () => {
  it('accepts the edit payload without dnsCredentialId (column left untouched by Prisma)', () => {
    const r = UpdateDomainSchema.safeParse({ ...createPayload, description: 'x' });
    expect(r.success).toBe(true);
    if (r.success) expect('dnsCredentialId' in r.data).toBe(false);
  });
});
