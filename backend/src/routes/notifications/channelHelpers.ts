// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Notification Channel Helpers
 *
 * Validation and masking utilities used by channel route handlers.
 */

// -----------------------------------------------
// Types
// -----------------------------------------------

export type ChannelType = 'EMAIL' | 'DISCORD' | 'SIGNAL';

const VALID_CHANNEL_TYPES: ChannelType[] = ['EMAIL', 'DISCORD', 'SIGNAL'];

export interface ChannelCreateBody {
  name?: string;
  type?: string;
  enabled?: boolean;
  events?: string[];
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

// -----------------------------------------------
// Masking
// -----------------------------------------------

/**
 * Mask sensitive fields on a notification channel object.
 * Returns a shallow copy with smtpPass and discordWebhookUrl redacted.
 */
export function maskChannel<T extends Record<string, unknown>>(channel: T): T {
  return {
    ...channel,
    smtpPass: channel.smtpPass ? '********' : null,
    discordWebhookUrl: channel.discordWebhookUrl ? '********' : null
  };
}

// -----------------------------------------------
// Validation
// -----------------------------------------------

/**
 * Validate the body of a channel-create request.
 * Returns an error string if invalid, or `null` if valid.
 */
export function validateChannelCreate(body: ChannelCreateBody): string | null {
  const { name, type } = body;

  if (!name || !type) {
    return 'Name and type are required';
  }

  if (!VALID_CHANNEL_TYPES.includes(type as ChannelType)) {
    return 'Invalid channel type';
  }

  if (type === 'EMAIL' && (!body.smtpHost || !body.emailTo || body.emailTo.length === 0)) {
    return 'SMTP host and at least one recipient email are required for EMAIL channels';
  }

  if (type === 'DISCORD' && !body.discordWebhookUrl) {
    return 'Discord webhook URL is required for DISCORD channels';
  }

  if (
    type === 'SIGNAL' &&
    (!body.signalApiUrl || !body.signalSenderNumber || !body.signalRecipients || body.signalRecipients.length === 0)
  ) {
    return 'Signal API URL, sender number, and at least one recipient are required for SIGNAL channels';
  }

  return null;
}

/**
 * Sanitise an update payload: encrypt changed secrets,
 * strip fields that must not be updated directly, and
 * return the cleaned data object.
 */
export function sanitiseUpdateData(
  raw: Record<string, unknown>,
  encryptFn: (data: Record<string, unknown>) => Record<string, unknown>
): Record<string, unknown> {
  const data = { ...raw };

  if (data.smtpPass && data.smtpPass !== '********') {
    const encrypted = encryptFn({ smtpPass: data.smtpPass });
    data.smtpPass = encrypted.smtpPass;
  } else {
    delete data.smtpPass;
  }

  if (data.discordWebhookUrl && data.discordWebhookUrl !== '********') {
    const encrypted = encryptFn({ discordWebhookUrl: data.discordWebhookUrl });
    data.discordWebhookUrl = encrypted.discordWebhookUrl;
  } else {
    delete data.discordWebhookUrl;
  }

  delete data.id;
  delete data.createdAt;
  delete data.lastUsedAt;
  delete data.lastError;

  return data;
}
