// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Zod schemas for Domain create/update.
 */
import { z } from 'zod';
import { CertificateType, CertMode, TlsTermination, CertCustody } from '@prisma/client';
import { DomainName, Description } from './common.js';

// `provider` is NOT accepted: it is derived server-side from the name's suffix (LOCAL / MANUAL).
// Derived from the Prisma-generated enum: the accepted set IS the DB set, so it
// can never drift again (a removed/renamed DB value breaks compilation here).
// Previously a hand-written z.enum with phantom 'CUSTOM'/'SELF_SIGNED'.
const CertTypeSchema = z.nativeEnum(CertificateType);
// Lot A1: per-domain ACME mode; the route forces DNS_WILDCARD for internal domains.
const CertModeSchema = z.nativeEnum(CertMode);
const WwwRedirectSchema = z.enum(['NONE', 'APEX_TO_WWW', 'WWW_TO_APEX']);

const legacyCredentialKey = (v: unknown) => {
  if (v && typeof v === 'object' && !Array.isArray(v) && 'ovhCredentialId' in v && !('dnsCredentialId' in v)) {
    const { ovhCredentialId, ...rest } = v as Record<string, unknown>;
    return { ...rest, dnsCredentialId: ovhCredentialId };
  }
  return v;
};

const CreateDomainBase = z.object({
  name: DomainName,
  description: Description,
  traefikId: z.string().uuid().nullable().optional(),
  autoSync: z.boolean().optional(),
  forceHttps: z.boolean().optional(),
  wwwRedirect: WwwRedirectSchema.optional(),
  certificateType: CertTypeSchema.optional(),
  certMode: CertModeSchema.optional(),
  wildcardSans: z.array(DomainName.or(z.string().regex(/^\*\./))).max(16).optional(),
  /** DynHost (OVH_API) credential — L3 name; `ovhCredentialId` still accepted (preprocessed). */
  dnsCredentialId: z.string().uuid().nullable().optional(),
  /** L3 direct issuance: this DNS_WILDCARD public domain issues its own certificates with this credential. */
  acmeCredentialId: z.string().uuid().nullable().optional(),
  positionX: z.number().optional(),
  positionY: z.number().optional(),
}).strict();
export const CreateDomainSchema = z.preprocess(legacyCredentialKey, CreateDomainBase);

const UpdateDomainBase = CreateDomainBase.partial().extend({
  syncStatus: z.enum(['OK', 'SYNC_FAILED']).optional(),
  // Split-DNS S3: opt out of the automatic lan-only ipAllowList (existing localZone domain only)
  disableLanOnly: z.boolean().optional(),
  /** Lot 5 (update only — a domain is assigned first): where public TLS ends (MASTER default; DISPATCHER = SNI passthrough at the Master) and who holds the key there. */
  tlsTermination: z.nativeEnum(TlsTermination).optional(),
  dispatcherCustody: z.nativeEnum(CertCustody).optional(),
}).strict();
export const UpdateDomainSchema = z.preprocess(legacyCredentialKey, UpdateDomainBase);

export type CreateDomainInput = z.infer<typeof CreateDomainSchema>;
export type UpdateDomainInput = z.infer<typeof UpdateDomainSchema>;
