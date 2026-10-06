// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Zod schemas for user administration. Role/status changes are sensitive;
 * everything else is preferences.
 */
import { z } from 'zod';

export const UserRoleSchema = z.enum(['ADMIN', 'OPERATOR', 'VIEWER', 'CLIENT']);
export const UserStatusSchema = z.enum(['ACTIVE', 'INACTIVE', 'PENDING']);

const UserFieldsSchema = z.object({
  email: z.string().email().max(254),
  name: z.string().max(120).nullable().optional(),
  role: UserRoleSchema.optional(),
  status: UserStatusSchema.optional(),
  keycloakId: z.string().max(120).nullable().optional(),
  useKeycloakRole: z.boolean().optional(),
  notes: z.string().max(2000).nullable().optional(),
}).strict();

/** Admin creation: `provider` decides local (temporary password) vs SSO pre-approval. */
export const CreateUserSchema = UserFieldsSchema.extend({
  provider: z.enum(['local', 'sso']),
}).strict();

export const UpdateUserSchema = UserFieldsSchema.partial().extend({
  keycloakRoles: z.array(z.string().max(64)).max(32).optional(),
}).strict();

/** Self-service password change (Settings → Account). Strength is checked server-side (utils/password). */
export const ChangePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(256),
  newPassword: z.string().min(1).max(256),
}).strict();

/** Admin reset: omit `password` to get a generated temporary one (returned once). */
export const ResetPasswordSchema = z.object({
  password: z.string().min(1).max(256).optional(),
}).strict();

export type CreateUserInput = z.infer<typeof CreateUserSchema>;
export type UpdateUserInput = z.infer<typeof UpdateUserSchema>;
