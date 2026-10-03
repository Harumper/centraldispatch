// SPDX-License-Identifier: AGPL-3.0-or-later
import { z } from 'zod';

/** First administrator, created once with the install token printed in the API logs. */
export const SetupAdminSchema = z.object({
  email: z.string().trim().email().max(254),
  name: z.string().trim().min(1).max(120),
  password: z.string().min(1).max(256),
  token: z.string().trim().min(1).max(256),
}).strict();

export type SetupAdminInput = z.infer<typeof SetupAdminSchema>;

/** A signed-in pending Keycloak account claims the first-admin role with the install token. */
export const SetupClaimSchema = z.object({
  token: z.string().trim().min(1).max(256),
}).strict();
