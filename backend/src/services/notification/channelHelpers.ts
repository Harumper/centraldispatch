// ===========================================
// Channel Management Helpers
// Event definitions and channel data encryption
// ===========================================

import { encrypt } from './cryptoHelpers.js';
import type { NotificationEvent } from './types.js';

/**
 * Get all available notification events
 */
function getAvailableEvents(): NotificationEvent[] {
  return [
    { value: 'CONTAINER_UPDATE_AVAILABLE', label: 'Container Update Available', category: 'Container' },
    { value: 'CONTAINER_UPDATED', label: 'Container Updated', category: 'Container' },
    { value: 'CONTAINER_UPDATE_FAILED', label: 'Container Update Failed', category: 'Container' },
    { value: 'CONTAINER_STOPPED', label: 'Container Stopped', category: 'Container' },
    { value: 'CONTAINER_STARTED', label: 'Container Started', category: 'Container' },
    { value: 'CERTIFICATE_EXPIRING', label: 'Certificate Expiring', category: 'Certificate' },
    { value: 'CERTIFICATE_RENEWED', label: 'Certificate Renewed', category: 'Certificate' },
    { value: 'CERTIFICATE_RENEWAL_FAILED', label: 'Certificate Renewal Failed', category: 'Certificate' },
    { value: 'BACKUP_COMPLETED', label: 'Backup Completed', category: 'Backup' },
    { value: 'BACKUP_FAILED', label: 'Backup Failed', category: 'Backup' },
    { value: 'SERVICE_UNHEALTHY', label: 'Service Unhealthy', category: 'Health' },
    { value: 'SERVICE_RECOVERED', label: 'Service Recovered', category: 'Health' },
    { value: 'SYSTEM_ERROR', label: 'System Error', category: 'System' }
  ];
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
