// SPDX-License-Identifier: AGPL-3.0-or-later
import { NotificationChannelType, NotificationEvent } from '@prisma/client';

export interface CreateChannelDTO {
  name: string;
  type: NotificationChannelType;
  enabled?: boolean;
  events: NotificationEvent[];
  description?: string;
  // Email
  smtpHost?: string;
  smtpPort?: number;
  smtpSecure?: boolean;
  smtpUser?: string;
  smtpPass?: string;
  emailFrom?: string;
  emailTo?: string[];
  // Discord
  discordWebhookUrl?: string;
  discordUsername?: string;
  discordAvatarUrl?: string;
  // Signal
  signalApiUrl?: string;
  signalSenderNumber?: string;
  signalRecipients?: string[];
}

export interface UpdateChannelDTO extends Partial<CreateChannelDTO> {}

export interface SendNotificationPayload {
  event: NotificationEvent;
  subject: string;
  message: string;
  metadata?: Record<string, unknown>;
}

export interface NotificationResult {
  channelId: string;
  channelName: string;
  success: boolean;
  error?: string;
}
