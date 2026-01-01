// ===========================================
// Notification Service
// Handles Email, Discord, and Signal notifications
// ===========================================

import { PrismaClient } from '@prisma/client';
import nodemailer from 'nodemailer';
import axios from 'axios';
import crypto from 'crypto';

const prisma = new PrismaClient();

// Encryption helpers (reuse from existing pattern)
const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'default-key-change-me-32chars!';

function encrypt(text) {
  if (!text) return null;
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv('aes-256-cbc', Buffer.from(ENCRYPTION_KEY.padEnd(32).slice(0, 32)), iv);
  let encrypted = cipher.update(text, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  return iv.toString('hex') + ':' + encrypted;
}

function decrypt(text) {
  if (!text) return null;
  try {
    const parts = text.split(':');
    if (parts.length !== 2) return text; // Not encrypted
    const iv = Buffer.from(parts[0], 'hex');
    const encryptedText = parts[1];
    const decipher = crypto.createDecipheriv('aes-256-cbc', Buffer.from(ENCRYPTION_KEY.padEnd(32).slice(0, 32)), iv);
    let decrypted = decipher.update(encryptedText, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  } catch (error) {
    return text; // Return as-is if decryption fails
  }
}

// ===========================================
// Email Sender
// ===========================================

async function sendEmail(channel, subject, message, htmlMessage = null) {
  const transporter = nodemailer.createTransport({
    host: channel.smtpHost,
    port: channel.smtpPort || 587,
    secure: channel.smtpSecure || false,
    auth: channel.smtpUser ? {
      user: channel.smtpUser,
      pass: decrypt(channel.smtpPass)
    } : undefined
  });

  const results = [];

  for (const recipient of channel.emailTo) {
    try {
      await transporter.sendMail({
        from: channel.emailFrom || `"Traefik Manager" <noreply@traefik.local>`,
        to: recipient,
        subject: subject,
        text: message,
        html: htmlMessage || formatHtmlMessage(subject, message)
      });
      results.push({ recipient, success: true });
    } catch (error) {
      results.push({ recipient, success: false, error: error.message });
    }
  }

  return results;
}

function formatHtmlMessage(subject, message) {
  return `
    <!DOCTYPE html>
    <html>
    <head>
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #1a1a2e; color: #eee; padding: 20px; }
        .container { max-width: 600px; margin: 0 auto; background: #16213e; border-radius: 8px; padding: 24px; }
        .header { border-bottom: 1px solid #0f3460; padding-bottom: 16px; margin-bottom: 16px; }
        .title { color: #e94560; font-size: 20px; margin: 0; }
        .content { line-height: 1.6; white-space: pre-wrap; }
        .footer { margin-top: 24px; padding-top: 16px; border-top: 1px solid #0f3460; font-size: 12px; color: #888; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1 class="title">${subject}</h1>
        </div>
        <div class="content">${message.replace(/\n/g, '<br>')}</div>
        <div class="footer">
          Sent by Traefik Manager
        </div>
      </div>
    </body>
    </html>
  `;
}

// ===========================================
// Discord Sender
// ===========================================

async function sendDiscord(channel, subject, message) {
  const webhookUrl = decrypt(channel.discordWebhookUrl);
  if (!webhookUrl) {
    throw new Error('Discord webhook URL not configured');
  }

  const embed = {
    title: subject,
    description: message.substring(0, 4096), // Discord limit
    color: getColorForSubject(subject),
    timestamp: new Date().toISOString(),
    footer: {
      text: 'Traefik Manager'
    }
  };

  try {
    await axios.post(webhookUrl, {
      username: channel.discordUsername || 'Traefik Manager',
      avatar_url: channel.discordAvatarUrl || undefined,
      embeds: [embed]
    });
    return [{ recipient: 'discord-webhook', success: true }];
  } catch (error) {
    return [{ recipient: 'discord-webhook', success: false, error: error.message }];
  }
}

function getColorForSubject(subject) {
  const lowerSubject = subject.toLowerCase();
  if (lowerSubject.includes('error') || lowerSubject.includes('failed') || lowerSubject.includes('unhealthy')) {
    return 0xe94560; // Red
  }
  if (lowerSubject.includes('warning') || lowerSubject.includes('expiring')) {
    return 0xf39c12; // Orange
  }
  if (lowerSubject.includes('success') || lowerSubject.includes('completed') || lowerSubject.includes('renewed') || lowerSubject.includes('recovered')) {
    return 0x27ae60; // Green
  }
  if (lowerSubject.includes('available') || lowerSubject.includes('update')) {
    return 0x3498db; // Blue
  }
  return 0x9b59b6; // Purple (default)
}

// ===========================================
// Signal Sender
// ===========================================

async function sendSignal(channel, subject, message) {
  if (!channel.signalApiUrl || !channel.signalSenderNumber) {
    throw new Error('Signal API URL or sender number not configured');
  }

  const fullMessage = `📢 ${subject}\n\n${message}`;
  const results = [];

  for (const recipient of channel.signalRecipients) {
    try {
      // signal-cli-rest-api endpoint
      await axios.post(`${channel.signalApiUrl}/v2/send`, {
        number: channel.signalSenderNumber,
        recipients: [recipient],
        message: fullMessage
      });
      results.push({ recipient, success: true });
    } catch (error) {
      results.push({ recipient, success: false, error: error.message });
    }
  }

  return results;
}

// ===========================================
// Main Notification Functions
// ===========================================

/**
 * Send notification to a specific channel
 */
async function sendToChannel(channelId, event, subject, message) {
  const channel = await prisma.notificationChannel.findUnique({
    where: { id: channelId }
  });

  if (!channel) {
    throw new Error(`Channel ${channelId} not found`);
  }

  if (!channel.enabled) {
    console.log(`[Notification] Channel ${channel.name} is disabled, skipping`);
    return { skipped: true, reason: 'Channel disabled' };
  }

  let results = [];

  try {
    switch (channel.type) {
      case 'EMAIL':
        results = await sendEmail(channel, subject, message);
        break;
      case 'DISCORD':
        results = await sendDiscord(channel, subject, message);
        break;
      case 'SIGNAL':
        results = await sendSignal(channel, subject, message);
        break;
      default:
        throw new Error(`Unknown channel type: ${channel.type}`);
    }

    // Log results
    for (const result of results) {
      await prisma.notificationLog.create({
        data: {
          channelId: channel.id,
          event: event,
          subject: subject,
          message: message.substring(0, 5000), // Limit message size
          success: result.success,
          error: result.error || null,
          recipient: result.recipient
        }
      });
    }

    // Update channel last used
    const hasSuccess = results.some(r => r.success);
    const lastError = results.find(r => !r.success)?.error || null;

    await prisma.notificationChannel.update({
      where: { id: channel.id },
      data: {
        lastUsedAt: new Date(),
        lastError: hasSuccess ? null : lastError
      }
    });

    return { success: hasSuccess, results };

  } catch (error) {
    console.error(`[Notification] Error sending to ${channel.name}:`, error);

    // Log the failure
    await prisma.notificationLog.create({
      data: {
        channelId: channel.id,
        event: event,
        subject: subject,
        message: message.substring(0, 5000),
        success: false,
        error: error.message
      }
    });

    await prisma.notificationChannel.update({
      where: { id: channel.id },
      data: {
        lastUsedAt: new Date(),
        lastError: error.message
      }
    });

    return { success: false, error: error.message };
  }
}

/**
 * Send notification for a specific event to all subscribed channels
 */
async function notify(event, subject, message) {
  console.log(`[Notification] Sending notification for event: ${event}`);

  // Find all enabled channels subscribed to this event
  const channels = await prisma.notificationChannel.findMany({
    where: {
      enabled: true,
      events: {
        has: event
      }
    }
  });

  if (channels.length === 0) {
    console.log(`[Notification] No channels subscribed to event: ${event}`);
    return { sent: 0, results: [] };
  }

  console.log(`[Notification] Found ${channels.length} channel(s) for event: ${event}`);

  const results = [];

  for (const channel of channels) {
    const result = await sendToChannel(channel.id, event, subject, message);
    results.push({
      channelId: channel.id,
      channelName: channel.name,
      channelType: channel.type,
      ...result
    });
  }

  const successCount = results.filter(r => r.success).length;
  console.log(`[Notification] Sent to ${successCount}/${channels.length} channels`);

  return {
    sent: successCount,
    total: channels.length,
    results
  };
}

/**
 * Test a notification channel
 */
async function testChannel(channelId) {
  const channel = await prisma.notificationChannel.findUnique({
    where: { id: channelId }
  });

  if (!channel) {
    throw new Error('Channel not found');
  }

  const subject = '🧪 Test Notification';
  const message = `This is a test notification from Traefik Manager.\n\nChannel: ${channel.name}\nType: ${channel.type}\nTime: ${new Date().toISOString()}`;

  // Temporarily enable for test
  const originalEnabled = channel.enabled;
  if (!originalEnabled) {
    await prisma.notificationChannel.update({
      where: { id: channelId },
      data: { enabled: true }
    });
  }

  const result = await sendToChannel(channelId, 'SYSTEM_ERROR', subject, message);

  // Restore original state
  if (!originalEnabled) {
    await prisma.notificationChannel.update({
      where: { id: channelId },
      data: { enabled: false }
    });
  }

  return result;
}

// ===========================================
// Convenience Functions for Common Events
// ===========================================

async function notifyContainerUpdateAvailable(instanceName, currentImage, newDigest) {
  return notify(
    'CONTAINER_UPDATE_AVAILABLE',
    `🔄 Update Available: ${instanceName}`,
    `A new image is available for container "${instanceName}".\n\nImage: ${currentImage}\nNew digest: ${newDigest?.substring(0, 20)}...`
  );
}

async function notifyContainerUpdated(instanceName, success, error = null) {
  if (success) {
    return notify(
      'CONTAINER_UPDATED',
      `✅ Container Updated: ${instanceName}`,
      `Container "${instanceName}" has been successfully updated to the latest image.`
    );
  } else {
    return notify(
      'CONTAINER_UPDATE_FAILED',
      `❌ Update Failed: ${instanceName}`,
      `Failed to update container "${instanceName}".\n\nError: ${error}`
    );
  }
}

async function notifyContainerStopped(instanceName) {
  return notify(
    'CONTAINER_STOPPED',
    `⚠️ Container Stopped: ${instanceName}`,
    `Container "${instanceName}" has stopped unexpectedly.`
  );
}

async function notifyContainerStarted(instanceName) {
  return notify(
    'CONTAINER_STARTED',
    `▶️ Container Started: ${instanceName}`,
    `Container "${instanceName}" has been started.`
  );
}

async function notifyCertificateExpiring(domainName, expiresAt) {
  const daysLeft = Math.ceil((new Date(expiresAt) - new Date()) / (1000 * 60 * 60 * 24));
  return notify(
    'CERTIFICATE_EXPIRING',
    `⚠️ Certificate Expiring: ${domainName}`,
    `The SSL certificate for "${domainName}" will expire in ${daysLeft} days.\n\nExpires: ${expiresAt.toISOString()}`
  );
}

async function notifyCertificateRenewed(domainName) {
  return notify(
    'CERTIFICATE_RENEWED',
    `✅ Certificate Renewed: ${domainName}`,
    `The SSL certificate for "${domainName}" has been successfully renewed.`
  );
}

async function notifyCertificateRenewalFailed(domainName, error) {
  return notify(
    'CERTIFICATE_RENEWAL_FAILED',
    `❌ Certificate Renewal Failed: ${domainName}`,
    `Failed to renew the SSL certificate for "${domainName}".\n\nError: ${error}`
  );
}

async function notifyBackupCompleted(backupPath) {
  return notify(
    'BACKUP_COMPLETED',
    `✅ Backup Completed`,
    `A backup has been successfully created.\n\nPath: ${backupPath}`
  );
}

async function notifyBackupFailed(error) {
  return notify(
    'BACKUP_FAILED',
    `❌ Backup Failed`,
    `Failed to create a backup.\n\nError: ${error}`
  );
}

async function notifyServiceUnhealthy(serviceName, error) {
  return notify(
    'SERVICE_UNHEALTHY',
    `🔴 Service Unhealthy: ${serviceName}`,
    `Service "${serviceName}" is reporting as unhealthy.\n\nDetails: ${error}`
  );
}

async function notifyServiceRecovered(serviceName) {
  return notify(
    'SERVICE_RECOVERED',
    `🟢 Service Recovered: ${serviceName}`,
    `Service "${serviceName}" has recovered and is now healthy.`
  );
}

async function notifySystemError(context, error) {
  return notify(
    'SYSTEM_ERROR',
    `🚨 System Error`,
    `An error occurred in Traefik Manager.\n\nContext: ${context}\nError: ${error}`
  );
}

// ===========================================
// Channel Management Helpers
// ===========================================

/**
 * Get all available notification events
 */
function getAvailableEvents() {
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
function encryptChannelData(data) {
  const encrypted = { ...data };
  if (encrypted.smtpPass) {
    encrypted.smtpPass = encrypt(encrypted.smtpPass);
  }
  if (encrypted.discordWebhookUrl) {
    encrypted.discordWebhookUrl = encrypt(encrypted.discordWebhookUrl);
  }
  return encrypted;
}

export {
  notify,
  sendToChannel,
  testChannel,
  getAvailableEvents,
  encryptChannelData,
  encrypt,
  decrypt,
  // Convenience functions
  notifyContainerUpdateAvailable,
  notifyContainerUpdated,
  notifyContainerStopped,
  notifyContainerStarted,
  notifyCertificateExpiring,
  notifyCertificateRenewed,
  notifyCertificateRenewalFailed,
  notifyBackupCompleted,
  notifyBackupFailed,
  notifyServiceUnhealthy,
  notifyServiceRecovered,
  notifySystemError
};
