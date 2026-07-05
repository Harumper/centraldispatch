/**
 * Zod schemas for OVH credentials and DNS record mutations.
 * Credentials are sensitive — kept length-capped and format-bounded but not
 * regex-restricted on the key bodies themselves (opaque values from OVH).
 */
import { z } from 'zod';
import { Identifier } from './common.js';

export const CreateOvhCredentialSchema = z.object({
  name: Identifier,
  appKey: z.string().min(1).max(256),
  appSecret: z.string().min(1).max(512),
  consumerKey: z.string().min(1).max(512),
  // Must match the endpoints the frontend offers (OvhCredentialForm). Previously
  // missing 'kimsufi-ca'/'soyoustart-ca' (both offered by the UI → 400) and
  // carrying 'runabove-ca', which the UI never offers.
  endpoint: z.enum(['ovh-eu', 'ovh-us', 'ovh-ca', 'kimsufi-eu', 'kimsufi-ca', 'soyoustart-eu', 'soyoustart-ca']).optional(),
}).strict();

export const UpdateOvhCredentialSchema = CreateOvhCredentialSchema.partial().extend({
  isActive: z.boolean().optional(),
}).strict();

export const DnsRecordTypeSchema = z.enum(['A', 'AAAA', 'CNAME', 'TXT', 'MX', 'SRV', 'NS', 'PTR', 'CAA']);

export const CreateDnsRecordSchema = z.object({
  subDomain: z.string().max(253),
  fieldType: DnsRecordTypeSchema,
  target: z.string().min(1).max(4096),
  ttl: z.number().int().min(60).max(604800).optional(),
}).strict();

export type CreateOvhCredentialInput = z.infer<typeof CreateOvhCredentialSchema>;
export type UpdateOvhCredentialInput = z.infer<typeof UpdateOvhCredentialSchema>;
export type CreateDnsRecordInput = z.infer<typeof CreateDnsRecordSchema>;
