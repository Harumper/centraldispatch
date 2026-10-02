// SPDX-License-Identifier: AGPL-3.0-or-later
// ===========================================
// Channel Management Helpers
// Event definitions and channel data encryption
// ===========================================
import { NotificationEvent as NotificationEventEnum } from '@prisma/client';
import { encrypt } from './cryptoHelpers.js';
import type { NotificationEvent } from './types.js';

/**
 * Labels/categories per event. The list itself is DERIVED from the Prisma enum
 * (V-fix): a new enum value shows up in the UI automatically (category "Other"
 * with a humanized label until it is described here). Keeping a hand-written
 * list here is what left the S4 LOCAL_DNS_* events unselectable.
 */
const EVENT_META: Partial<Record<NotificationEventEnum, { label: string; category: string }>> = {
  CONTAINER_UPDATE_AVAILABLE: { label: 'Container Update Available', category: 'Container' },
  CONTAINER_UPDATED: { label: 'Container Updated', category: 'Container' },
  CONTAINER_UPDATE_FAILED: { label: 'Container Update Failed', category: 'Container' },
  CONTAINER_STOPPED: { label: 'Container Stopped', category: 'Container' },
  CONTAINER_STARTED: { label: 'Container Started', category: 'Container' },
  CERTIFICATE_EXPIRING: { label: 'Certificate Expiring', category: 'Certificate' },
  CERTIFICATE_RENEWED: { label: 'Certificate Renewed', category: 'Certificate' },
  CERTIFICATE_RENEWAL_FAILED: { label: 'Certificate Renewal Failed', category: 'Certificate' },
  CERTIFICATE_DEFAULT_SERVED: { label: 'Certificate: default (self-signed) cert served', category: 'Certificate' },
  BACKUP_COMPLETED: { label: 'Backup Completed', category: 'Backup' },
  BACKUP_FAILED: { label: 'Backup Failed', category: 'Backup' },
  SERVICE_UNHEALTHY: { label: 'Service Unhealthy', category: 'Health' },
  SERVICE_RECOVERED: { label: 'Service Recovered', category: 'Health' },
  SYSTEM_ERROR: { label: 'System Error', category: 'System' },
  LOCAL_DNS_BLOCKER_MISSING: { label: 'Local DNS: TXT blocker missing', category: 'Local DNS' },
  LOCAL_DNS_LEAK: { label: 'Local DNS: sub-domains leaking publicly', category: 'Local DNS' },
  LOCAL_DNS_DOWN: { label: 'Local DNS: Technitium unreachable', category: 'Local DNS' },
};

function humanize(value: string): string {
  return value.toLowerCase().split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

/** Every event of the Prisma enum, in enum order, with its label and category. */
function getAvailableEvents(): NotificationEvent[] {
  return Object.values(NotificationEventEnum).map(value => ({
    value,
    label: EVENT_META[value]?.label ?? humanize(value),
    category: EVENT_META[value]?.category ?? 'Other',
  }));
}

/**
 * Encrypt sensitive fields before saving
 */
function encryptChannelData(data: Record<string, unknown>): Record<string, unknown> {
  const encrypted = { ...data };
  if (encrypted.smtpPass) {
    encrypted.smtpPass = encrypt(encrypted.smtpPass as string);
  }
  if (encrypted.discordWebhookUrl) {
    encrypted.discordWebhookUrl = encrypt(encrypted.discordWebhookUrl as string);
  }
  return encrypted;
}

export { getAvailableEvents, encryptChannelData };
