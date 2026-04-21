/**
 * Zod schema for container-update configuration.
 */
import { z } from 'zod';

const Hour = z.number().int().min(0).max(23);

// Very loose cron — matches the regex already used in the route, just wrapped.
const CronExpr = z.string().max(128).regex(
  /^\S+( +\S+){4,5}$/,
  'cron must have 5 or 6 space-separated fields'
);

export const UpdateContainerConfigSchema = z.object({
  enabled: z.boolean().optional(),
  checkSchedule: CronExpr.optional(),
  autoUpdate: z.boolean().optional(),
  maintenanceWindowEnabled: z.boolean().optional(),
  maintenanceWindowStart: Hour.optional(),
  maintenanceWindowEnd: Hour.optional(),
  excludeInstances: z.array(z.string().uuid()).max(128).optional(),
  notifyOnAvailable: z.boolean().optional(),
  notifyOnUpdate: z.boolean().optional(),
  notifyOnFailure: z.boolean().optional(),
}).strict();

export type UpdateContainerConfigInput = z.infer<typeof UpdateContainerConfigSchema>;
