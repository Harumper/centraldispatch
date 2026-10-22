// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Zod schema for container-update configuration.
 */
import { z } from 'zod';
import cron from 'node-cron';

const Hour = z.number().int().min(0).max(23);

// The route's shape check, plus node-cron's own: an impossible expression is refused, never stored (the scheduler
// would not be able to run it).
const CronExpr = z.string().max(128).regex(
  /^\S+( +\S+){4,5}$/,
  'cron must have 5 or 6 space-separated fields'
).refine((v) => cron.validate(v), 'invalid cron expression');

export const UpdateContainerConfigSchema = z.object({
  enabled: z.boolean().optional(),
  checkSchedule: CronExpr.optional(),
  autoUpdate: z.boolean().optional(),
  maintenanceWindowEnabled: z.boolean().optional(),
  maintenanceWindowStart: Hour.optional(),
  maintenanceWindowEnd: Hour.optional(),
  notifyOnAvailable: z.boolean().optional(),
  notifyOnUpdate: z.boolean().optional(),
  notifyOnFailure: z.boolean().optional(),
}).strict();

export type UpdateContainerConfigInput = z.infer<typeof UpdateContainerConfigSchema>;

/**
 * POST /run-auto-updates body. `target` defaults to 'opt-in' so the historical
 * empty-body call keeps its exact behaviour; 'all-available' is the manual
 * "update all" (see autoUpdateJob / runAutoUpdates).
 */
export const RunAutoUpdatesSchema = z.object({
  target: z.enum(['opt-in', 'all-available']).default('opt-in'),
}).strict();

export type RunAutoUpdatesInput = z.infer<typeof RunAutoUpdatesSchema>;
