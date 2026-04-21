/**
 * Zod schemas for Domain create/update.
 */
import { z } from 'zod';
import { DomainName, Description } from './common.js';

const ProviderSchema = z.enum(['MANUAL', 'OVH', 'CLOUDFLARE', 'LOCAL']);
const CertTypeSchema = z.enum(['LETSENCRYPT', 'MKCERT', 'CUSTOM', 'SELF_SIGNED']);
const WwwRedirectSchema = z.enum(['NONE', 'TO_APEX', 'TO_WWW']);

export const CreateDomainSchema = z.object({
  name: DomainName,
  description: Description,
  provider: ProviderSchema.optional(),
  traefikId: z.string().uuid().nullable().optional(),
  autoSync: z.boolean().optional(),
  forceHttps: z.boolean().optional(),
  wwwRedirect: WwwRedirectSchema.optional(),
  certificateType: CertTypeSchema.optional(),
  wildcardSans: z.array(DomainName.or(z.string().regex(/^\*\./))).max(16).optional(),
  ovhCredentialId: z.string().uuid().nullable().optional(),
  positionX: z.number().optional(),
  positionY: z.number().optional(),
}).strict();

export const UpdateDomainSchema = CreateDomainSchema.partial().extend({
  status: z.enum(['ACTIVE', 'INACTIVE', 'PENDING', 'ERROR']).optional(),
}).strict();

export type CreateDomainInput = z.infer<typeof CreateDomainSchema>;
export type UpdateDomainInput = z.infer<typeof UpdateDomainSchema>;
