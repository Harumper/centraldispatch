// SPDX-License-Identifier: AGPL-3.0-or-later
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

const Protocol = z.enum(['http', 'https', 'h2c', 'tcp', 'udp']);
const Port = z.number().int().min(1).max(65535);

const AttachByBackendId = z.object({
  backendId: z.string().uuid(),
  port: Port,
  protocol: Protocol.optional(),
  weight: z.number().int().min(1).max(100).optional(),
}).strict();

const AttachByHost = z.object({
  host: Host,
  port: Port,
  protocol: Protocol.optional(),
  weight: z.number().int().min(1).max(100).optional(),
  ephemeral: z.boolean().optional(),
}).strict();

export const AttachBackendSchema = z.union([AttachByBackendId, AttachByHost]);

export type CreateBackendInput = z.infer<typeof CreateBackendSchema>;
export type UpdateBackendInput = z.infer<typeof UpdateBackendSchema>;
