// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Prisma } from '@prisma/client';

/**
 * The ONLY shape a User may leave the API in. Excludes emergencyPasswordHash /
 * emergencyExpiresAt (break-glass secret material) and the per-user UI
 * preferences (served by their own endpoint). Matches the frontend `User` type.
 */
export const USER_PUBLIC_SELECT = {
  id: true,
  email: true,
  name: true,
  role: true,
  status: true,
  keycloakId: true,
  keycloakRoles: true,
  useKeycloakRole: true,
  lastLoginAt: true,
  lastLoginIp: true,
  loginCount: true,
  failedLoginCount: true,
  lockedUntil: true,
  passwordChangedAt: true,
  mustChangePassword: true,
  createdBy: true,
  notes: true,
  createdAt: true,
  updatedAt: true,
} as const satisfies Prisma.UserSelect;
