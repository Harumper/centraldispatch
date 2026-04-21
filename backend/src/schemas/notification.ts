/**
 * Zod schemas for notification channels. Secrets (smtpPass, webhook URLs)
 * are treated as opaque strings and capped in length.
 */
import { z } from 'zod';
import { Identifier, Port } from './common.js';

export const NotificationChannelTypeSchema = z.enum(['EMAIL', 'DISCORD', 'SIGNAL', 'WEBHOOK']);

export const NotificationEventSchema = z.string().max(64);

export const CreateChannelSchema = z.object({
  name: Identifier,
  type: NotificationChannelTypeSchema,
  enabled: z.boolean().optional(),
  events: z.array(NotificationEventSchema).max(64).optional(),
  description: z.string().max(500).nullable().optional(),

  // Email
  smtpHost: z.string().max(253).nullable().optional(),
  smtpPort: Port.nullable().optional(),
  smtpSecure: z.boolean().optional(),
  smtpUser: z.string().max(254).nullable().optional(),
  smtpPass: z.string().max(512).nullable().optional(),
  emailFrom: z.string().email().max(254).nullable().optional(),
  emailTo: z.array(z.string().email().max(254)).max(32).optional(),

  // Discord
  discordWebhookUrl: z.string().url().max(512).nullable().optional(),
  discordUsername: z.string().max(64).nullable().optional(),
  discordAvatarUrl: z.string().url().max(512).nullable().optional(),

  // Signal
  signalApiUrl: z.string().url().max(512).nullable().optional(),
  signalSenderNumber: z.string().max(32).nullable().optional(),
  signalRecipients: z.array(z.string().max(32)).max(32).optional(),
}).strict();

export const UpdateChannelSchema = CreateChannelSchema.partial().strict();

export type CreateChannelInput = z.infer<typeof CreateChannelSchema>;
