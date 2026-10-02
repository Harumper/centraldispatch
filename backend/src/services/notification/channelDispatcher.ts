// SPDX-License-Identifier: AGPL-3.0-or-later
// ===========================================
// Channel Dispatcher
// Core logic for sending notifications to channels
// ===========================================

import { NotificationEvent as NotificationEventEnum } from '@prisma/client';
import prisma from '../../config/database.js';
import { sendEmail } from './emailSender.js';
import { sendDiscord } from './discordSender.js';
import { sendSignal } from './signalSender.js';
import type { SendResult, ChannelSendResult, NotifyResult } from './types.js';

/**
 * Send notification to a specific channel
 */
async function sendToChannel(
  channelId: string,
  event: string,
  subject: string,
  message: string
): Promise<ChannelSendResult> {
  const channel = await prisma.notificationChannel.findUnique({
    where: { id: channelId }
  });

  if (!channel) {
    throw new Error(`Channel ${channelId} not found`);
  }

  if (!channel.enabled) {
    console.log(`[Notification] Channel ${channel.name} is disabled, skipping`);
    return { skipped: true, reason: 'Channel disabled', success: false };
  }

  let results: SendResult[] = [];

  try {
    switch (channel.type) {
      case 'EMAIL':
        results = await sendEmail(channel as unknown as Parameters<typeof sendEmail>[0], subject, message);
        break;
      case 'DISCORD':
        results = await sendDiscord(channel as unknown as Parameters<typeof sendDiscord>[0], subject, message);
        break;
      case 'SIGNAL':
        results = await sendSignal(channel as unknown as Parameters<typeof sendSignal>[0], subject, message);
        break;
      default:
        throw new Error(`Unknown channel type: ${channel.type}`);
    }

    // Log results
    for (const result of results) {
      await prisma.notificationLog.create({
        data: {
          channelId: channel.id,
          event: event as NotificationEventEnum,
          subject: subject,
          message: message.substring(0, 5000),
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

  } catch (error: unknown) {
    console.error(`[Notification] Error sending to ${channel.name}:`, error);

    const errorMessage = error instanceof Error ? error.message : String(error);

    // Log the failure
    await prisma.notificationLog.create({
      data: {
        channelId: channel.id,
        event: event as NotificationEventEnum,
        subject: subject,
        message: message.substring(0, 5000),
        success: false,
        error: errorMessage
      }
    });

    await prisma.notificationChannel.update({
      where: { id: channel.id },
      data: {
        lastUsedAt: new Date(),
        lastError: errorMessage
      }
    });

    return { success: false, error: errorMessage };
  }
}

/**
 * Send notification for a specific event to all subscribed channels
 */
async function notify(event: string, subject: string, message: string): Promise<NotifyResult> {
  console.log(`[Notification] Sending notification for event: ${event}`);

  // Find all enabled channels subscribed to this event
  const channels = await prisma.notificationChannel.findMany({
    where: {
      enabled: true,
      events: {
        has: event as NotificationEventEnum
      }
    }
  });

  if (channels.length === 0) {
    console.log(`[Notification] No channels subscribed to event: ${event}`);
    return { sent: 0, results: [] };
  }

  console.log(`[Notification] Found ${channels.length} channel(s) for event: ${event}`);

  const results: NotifyResult['results'] = [];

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
async function testChannel(channelId: string): Promise<ChannelSendResult> {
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

export { sendToChannel, notify, testChannel };
