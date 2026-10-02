// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Zod schemas for authentication routes.
 */
import { z } from 'zod';

export const EmergencyLoginSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(1).max(256),
}).strict();

export type EmergencyLoginInput = z.infer<typeof EmergencyLoginSchema>;

export const LocalLoginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(256),
}).strict();

export type LocalLoginInput = z.infer<typeof LocalLoginSchema>;
