// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Zod schemas for user administration. Role/status changes are sensitive;
 * everything else is preferences.
 */
import { z } from 'zod';

export const UserRoleSchema = z.enum(['ADMIN', 'OPERATOR', 'VIEWER']);
export const UserStatusSchema = z.enum(['ACTIVE', 'INACTIVE', 'PENDING']);

export const CreateUserSchema = z.object({
  email: z.string().email().max(254),
  name: z.string().max(120).nullable().optional(),
  role: UserRoleSchema.optional(),
  status: UserStatusSchema.optional(),
  keycloakId: z.string().max(120).nullable().optional(),
  useKeycloakRole: z.boolean().optional(),
  notes: z.string().max(2000).nullable().optional(),
}).strict();

export const UpdateUserSchema = CreateUserSchema.partial().extend({
  keycloakRoles: z.array(z.string().max(64)).max(32).optional(),
}).strict();

export type CreateUserInput = z.infer<typeof CreateUserSchema>;
export type UpdateUserInput = z.infer<typeof UpdateUserSchema>;
