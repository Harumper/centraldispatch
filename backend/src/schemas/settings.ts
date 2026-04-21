/**
 * Zod schemas for global application settings, user preferences, and error logs.
 */
import { z } from 'zod';

const AcmeChallengeTypeSchema = z.enum(['HTTP', 'DNS']);

export const UpdateAppSettingsSchema = z.object({
  acmeEmail: z.string().email().max(254).nullable().optional(),
  acmeServer: z.string().url().max(512).optional(),
  defaultCertResolver: z.string().max(64).optional(),
  acmeChallengeType: AcmeChallengeTypeSchema.optional(),
  dnsProvider: z.string().max(64).nullable().optional(),
  dnsDelayBeforeCheck: z.number().int().min(0).max(3600).or(z.string().regex(/^\d+$/)).optional(),
  dnsResolvers: z.union([
    z.array(z.string().max(128)).max(16),
    z.string().max(1024),
  ]).optional(),
  ovhCredentialId: z.string().uuid().nullable().optional(),
}).strict();

export const UpdateAcmeEmailSchema = z.object({
  email: z.string().email().max(254),
}).strict();

// User preferences are a small bag of UI state.
export const UpdatePreferencesSchema = z.object({
  canvasZoom: z.number().min(0.1).max(5).optional(),
  canvasPositionX: z.number().optional(),
  canvasPositionY: z.number().optional(),
  theme: z.enum(['dark', 'light']).optional(),
  sidebarCollapsed: z.boolean().optional(),
}).strict();

export const ResolveManyErrorsSchema = z.object({
  ids: z.array(z.string().uuid()).min(1).max(500),
}).strict();

export const CleanupErrorsSchema = z.object({
  olderThanDays: z.number().int().min(1).max(3650).optional(),
}).strict();

export type UpdateAppSettingsInput = z.infer<typeof UpdateAppSettingsSchema>;
