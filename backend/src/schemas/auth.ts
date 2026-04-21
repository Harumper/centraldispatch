/**
 * Zod schemas for authentication routes.
 */
import { z } from 'zod';

export const EmergencyLoginSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(1).max(256),
}).strict();

export type EmergencyLoginInput = z.infer<typeof EmergencyLoginSchema>;
