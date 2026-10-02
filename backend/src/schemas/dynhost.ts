// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Zod schema for DynHost config. Password/username are opaque secrets,
 * length-capped but not content-restricted.
 */
import { z } from 'zod';
import { DomainName } from './common.js';

// Must mirror the Prisma DynHostProvider enum — the form offers all of them.
export const DynHostProviderSchema = z.enum(['OVH', 'OVH_API', 'NOIP', 'DYNDNS', 'CLOUDFLARE']);

export const UpsertDynHostSchema = z.object({
  provider: DynHostProviderSchema,
  hostname: DomainName,
  username: z.string().min(1).max(256).optional(),
  password: z.string().min(1).max(512).optional(),
  enabled: z.boolean().optional(),
  checkInterval: z.number().int().min(60).max(86400).optional(),
}).strict();

export type UpsertDynHostInput = z.infer<typeof UpsertDynHostSchema>;
