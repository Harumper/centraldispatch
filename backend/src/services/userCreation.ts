// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Admin-side account creation, by provider:
 *  - local: a generated temporary password (returned to the caller ONCE, never stored in
 *    clear, never logged), must be changed at first sign-in, role managed in the database;
 *  - sso:   the SSO pre-approval (no password), bound at the first Keycloak sign-in by the
 *    verified-email linking rule (services/keycloakUserSync).
 * Each provider is refused while its login path is disabled.
 */
import { clientRoleProblem, type ClientRoleProblem } from '../utils/clientRolePolicy.js';
import type { User, UserRole, UserStatus } from '@prisma/client';
import prisma from '../config/database.js';
import { isLocalAuthEnabled } from '../config/secrets.js';
import { hashPassword } from '../utils/password.js';
import { logAudit, AuditAction, AuditCategory } from '../utils/audit.js';
import { generateTemporaryPassword } from './passwordManagement.js';

export type UserProvider = 'local' | 'sso';
export type CreateUserFailure = 'LOCAL_AUTH_DISABLED' | 'KEYCLOAK_DISABLED' | 'EMAIL_TAKEN' | ClientRoleProblem;

export interface CreateUserInput {
  provider: UserProvider;
  email: string;
  name?: string | null;
  role?: UserRole;
  status?: UserStatus;
  useKeycloakRole?: boolean;
  notes?: string | null;
}

export type CreateUserResult =
  | { ok: true; user: User; temporaryPassword?: string }
  | { ok: false; code: CreateUserFailure };

export async function createUserByAdmin(input: CreateUserInput, admin: { id: string; email: string; ip?: string }): Promise<CreateUserResult> {
  if (input.provider === 'local' && !isLocalAuthEnabled()) return { ok: false, code: 'LOCAL_AUTH_DISABLED' };
  if (input.provider === 'sso' && process.env.KEYCLOAK_ENABLED !== 'true') return { ok: false, code: 'KEYCLOAK_DISABLED' };
  const roleProblem = clientRoleProblem(input.role, { local: input.provider === 'local' });
  if (roleProblem) return { ok: false, code: roleProblem };

  // V-fix: emails are stored lower-cased so a pre-approval matches the Keycloak email at first SSO login.
  const email = input.email.trim().toLowerCase();
  if (await prisma.user.findUnique({ where: { email } })) return { ok: false, code: 'EMAIL_TAKEN' };

  const temporaryPassword = input.provider === 'local' ? generateTemporaryPassword() : undefined;
  const user = await prisma.user.create({
    data: {
      email,
      name: input.name ?? null,
      role: input.role ?? 'VIEWER',
      status: input.status ?? 'ACTIVE',
      notes: input.notes ?? null,
      createdBy: admin.email,
      ...(temporaryPassword
        ? { passwordHash: hashPassword(temporaryPassword), passwordChangedAt: new Date(), mustChangePassword: true, useKeycloakRole: false }
        // V-clarté: same default as SSO provisioning — a pre-approved user follows Keycloak roles unless told otherwise
        : { useKeycloakRole: input.useKeycloakRole ?? true }),
    },
  });
  await logAudit({
    action: AuditAction.CREATE, category: AuditCategory.AUTH, resourceType: 'User', resourceId: user.id, resourceName: user.email,
    userId: admin.id, userEmail: admin.email, userIp: admin.ip ?? null,
    message: input.provider === 'local'
      ? `Local account created by ${admin.email} (role ${user.role}); temporary password issued, change required at first sign-in`
      : `SSO account pre-approved by ${admin.email} (role ${user.role}); bound at the first Keycloak sign-in with a verified email`,
  });
  return { ok: true, user, ...(temporaryPassword ? { temporaryPassword } : {}) };
}
