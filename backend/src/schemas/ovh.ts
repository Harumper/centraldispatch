// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Zod schemas for DNS credentials (multi-provider L1) and OVH DNS record mutations.
 * Credentials are sensitive — kept length-capped and format-bounded but not
 * regex-restricted on the key bodies themselves (opaque values from the provider).
 * Fields are TYPED PER PROVIDER (cert-manager pattern): an OVH credential needs its three keys,
 * a Cloudflare one its scoped API token; a field of another provider is rejected (.strict()).
 */
import { z } from 'zod';
import { Identifier } from './common.js';

export const DNS_CREDENTIAL_PROVIDERS = ['OVH', 'CLOUDFLARE'] as const;
export type DnsCredentialProvider = typeof DNS_CREDENTIAL_PROVIDERS[number];

// Must match the endpoints the frontend offers (OvhCredentialForm).
export const OvhEndpointSchema = z.enum(['ovh-eu', 'ovh-us', 'ovh-ca', 'kimsufi-eu', 'kimsufi-ca', 'soyoustart-eu', 'soyoustart-ca']);

const OvhCreate = z.object({
  provider: z.literal('OVH'),
  name: Identifier,
  appKey: z.string().min(1).max(256),
  appSecret: z.string().min(1).max(512),
  consumerKey: z.string().min(1).max(512),
  endpoint: OvhEndpointSchema.optional(),
}).strict();

const CloudflareCreate = z.object({
  provider: z.literal('CLOUDFLARE'),
  name: Identifier,
  /** Scoped API token: Zone:Read + DNS:Edit. Never the Global API Key. */
  apiToken: z.string().min(1).max(512),
  /** Optional separate Zone:Read token (two-token setups). */
  zoneApiToken: z.string().min(1).max(512).optional(),
}).strict();

export const CreateDnsCredentialSchema = z.discriminatedUnion('provider', [OvhCreate, CloudflareCreate]);
/** Request body: a legacy body without `provider` is an OVH credential (pre-L1 clients). */
export const CreateDnsCredentialBodySchema = z.preprocess(
  (v) => (v && typeof v === 'object' && !Array.isArray(v) && !('provider' in v) ? { ...(v as object), provider: 'OVH' } : v),
  CreateDnsCredentialSchema,
);

/** Update: any subset; the route rejects fields that do not belong to the stored provider. */
export const UpdateDnsCredentialSchema = z.object({
  name: Identifier.optional(),
  isActive: z.boolean().optional(),
  appKey: z.string().min(1).max(256).optional(),
  appSecret: z.string().min(1).max(512).optional(),
  consumerKey: z.string().min(1).max(512).optional(),
  endpoint: OvhEndpointSchema.optional(),
  apiToken: z.string().min(1).max(512).optional(),
  zoneApiToken: z.string().min(1).max(512).optional(),
}).strict();

export const OVH_FIELDS = ['appKey', 'appSecret', 'consumerKey', 'endpoint'] as const;
export const CLOUDFLARE_FIELDS = ['apiToken', 'zoneApiToken'] as const;
/** Fields of OTHER providers present in an update body (→ 400). */
export function foreignFields(provider: string, body: Record<string, unknown>): string[] {
  const own: readonly string[] = provider === 'OVH' ? OVH_FIELDS : provider === 'CLOUDFLARE' ? CLOUDFLARE_FIELDS : [];
  const all: readonly string[] = [...OVH_FIELDS, ...CLOUDFLARE_FIELDS];
  return Object.keys(body).filter(k => all.includes(k) && !own.includes(k) && body[k] !== undefined);
}

// Backward-compatible names
export const CreateOvhCredentialSchema = CreateDnsCredentialBodySchema;
export const UpdateOvhCredentialSchema = UpdateDnsCredentialSchema;

export const DnsRecordTypeSchema = z.enum(['A', 'AAAA', 'CNAME', 'TXT', 'MX', 'SRV', 'NS', 'PTR', 'CAA']);

export const CreateDnsRecordSchema = z.object({
  subDomain: z.string().max(253),
  fieldType: DnsRecordTypeSchema,
  target: z.string().min(1).max(4096),
  ttl: z.number().int().min(60).max(604800).optional(),
}).strict();

export type CreateDnsCredentialInput = z.infer<typeof CreateDnsCredentialSchema>;
export type UpdateDnsCredentialInput = z.infer<typeof UpdateDnsCredentialSchema>;
export type CreateDnsRecordInput = z.infer<typeof CreateDnsRecordSchema>;
