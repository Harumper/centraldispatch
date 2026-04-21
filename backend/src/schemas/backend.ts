/**
 * Zod schemas for Backend entity.
 * Backends hold a host (unique) that services reference via ServiceBackend.
 */
import { z } from 'zod';
import { Identifier, Host, Description, TagList } from './common.js';

export const CreateBackendSchema = z.object({
  name: Identifier,
  host: Host,
  description: Description,
  tags: TagList.optional(),
}).strict();

export const UpdateBackendSchema = CreateBackendSchema.partial().strict();

export const AttachBackendSchema = z.object({
  backendId: z.string().uuid(),
  port: z.number().int().min(1).max(65535),
  protocol: z.enum(['http', 'https', 'h2c', 'tcp', 'udp']).optional(),
  weight: z.number().int().min(1).max(100).optional(),
}).strict();

export type CreateBackendInput = z.infer<typeof CreateBackendSchema>;
export type UpdateBackendInput = z.infer<typeof UpdateBackendSchema>;
