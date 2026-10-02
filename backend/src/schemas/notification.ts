// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Zod schemas for notification channels. Secrets (smtpPass, webhook URLs)
 * are treated as opaque strings and capped in length.
 */
import { z } from 'zod';
import { Identifier, Port } from './common.js';

// Aligned on the Prisma enum (V-clarté: the phantom WEBHOOK type was never implemented)
export const NotificationChannelTypeSchema = z.enum(['EMAIL', 'DISCORD', 'SIGNAL']);

export const NotificationEventSchema = z.string().max(64);

const BARE_EMAIL = z.string().email();
/** `alerts@example.com` or `CentralDispatch <alerts@example.com>` (RFC 5322 name-addr, simplified). */
export function isEmailOrNamedEmail(value: string): boolean {
  const v = value.trim();
  if (BARE_EMAIL.safeParse(v).success) return true;
  const m = v.match(/^"?([^"<>]{1,120})"?\s*<([^<>\s]+)>$/);
  return !!m && BARE_EMAIL.safeParse(m[2]).success;
}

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
  // Bare address or the usual "Display Name <address>" (V-clarté)
  emailFrom: z.string().max(254).refine(isEmailOrNamedEmail, 'must be an email address or "Name <address>"').nullable().optional(),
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
