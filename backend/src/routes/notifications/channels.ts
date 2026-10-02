// SPDX-License-Identifier: AGPL-3.0-or-later
// ===========================================
// Notification Channel Routes
// CRUD endpoints for notification channels
// ===========================================

import { Router } from 'express';
import prisma from '../../config/database.js';
import {
  testChannel,
  encryptChannelData
} from '../../services/notificationService.js';
import {
  maskChannel,
  validateChannelCreate,
  sanitiseUpdateData
} from './channelHelpers.js';
import { requirePermission } from '../../middleware/roleAuth.js';
import { validateBody } from '../../middleware/validateBody.js';
import { CreateChannelSchema, UpdateChannelSchema } from '../../schemas/notification.js';

const router = Router();

// ===========================================
// Channel Management
// ===========================================

/**
 * GET /api/notifications/channels
 * List all notification channels
 */
router.get('/channels', async (req, res) => {
  try {
    const channels = await prisma.notificationChannel.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        _count: {
          select: { logs: true }
        }
      }
    });

    res.json(channels.map(maskChannel));
  } catch (error) {
    console.error('[Notifications] Error listing channels:', error);
    res.status(500).json({ error: 'Failed to list channels' });
  }
});

/**
 * GET /api/notifications/channels/:id
 * Get a specific channel
 */
router.get('/channels/:id', async (req, res) => {
  try {
    const channel = await prisma.notificationChannel.findUnique({
      where: { id: req.params.id },
      include: {
        logs: {
          orderBy: { createdAt: 'desc' },
          take: 10
        },
        _count: {
          select: { logs: true }
        }
      }
    });

    if (!channel) {
      return res.status(404).json({ error: 'Channel not found' });
    }

    res.json(maskChannel(channel));
  } catch (error) {
    console.error('[Notifications] Error getting channel:', error);
    res.status(500).json({ error: 'Failed to get channel' });
  }
});

/**
 * POST /api/notifications/channels
 * Create a new notification channel
 */
router.post('/channels', requirePermission('notifications:write'), validateBody(CreateChannelSchema), async (req, res) => {
  try {
    const validationError = validateChannelCreate(req.body);
    if (validationError) {
      return res.status(400).json({ error: validationError });
    }

    const {
      name, type, enabled = true, events = [], description,
      smtpHost, smtpPort, smtpSecure, smtpUser, smtpPass,
      emailFrom, emailTo,
      discordWebhookUrl, discordUsername, discordAvatarUrl,
      signalApiUrl, signalSenderNumber, signalRecipients
    } = req.body;

    const encryptedData = encryptChannelData({ smtpPass, discordWebhookUrl });

    const channel = await prisma.notificationChannel.create({
      data: {
        name, type, enabled, events, description,
        smtpHost,
        smtpPort: smtpPort || 587,
        smtpSecure: smtpSecure || false,
        smtpUser,
        smtpPass: encryptedData.smtpPass as string | null | undefined,
        emailFrom,
        emailTo: emailTo || [],
        discordWebhookUrl: encryptedData.discordWebhookUrl as string | null | undefined,
        discordUsername,
        discordAvatarUrl,
        signalApiUrl,
        signalSenderNumber,
        signalRecipients: signalRecipients || []
      }
    });

    res.status(201).json(maskChannel(channel));
  } catch (error) {
    console.error('[Notifications] Error creating channel:', error);
    res.status(500).json({ error: 'Failed to create channel' });
  }
});

/**
 * PATCH /api/notifications/channels/:id
 * Update a notification channel
 */
router.patch('/channels/:id', requirePermission('notifications:write'), validateBody(UpdateChannelSchema), async (req, res) => {
  try {
    const existing = await prisma.notificationChannel.findUnique({
      where: { id: req.params.id }
    });

    if (!existing) {
      return res.status(404).json({ error: 'Channel not found' });
    }

    const updateData = sanitiseUpdateData(req.body, encryptChannelData);

    const channel = await prisma.notificationChannel.update({
      where: { id: req.params.id },
      data: updateData
    });

    res.json(maskChannel(channel));
  } catch (error) {
    console.error('[Notifications] Error updating channel:', error);
    res.status(500).json({ error: 'Failed to update channel' });
  }
});

/**
 * PATCH /api/notifications/channels/:id/toggle
 * Toggle channel enabled status
 */
router.patch('/channels/:id/toggle', requirePermission('notifications:write'), async (req, res) => {
  try {
    const channel = await prisma.notificationChannel.findUnique({
      where: { id: req.params.id }
    });

    if (!channel) {
      return res.status(404).json({ error: 'Channel not found' });
    }

    const updated = await prisma.notificationChannel.update({
      where: { id: req.params.id },
      data: { enabled: !channel.enabled }
    });

    res.json({
      id: updated.id,
      name: updated.name,
      enabled: updated.enabled
    });
  } catch (error) {
    console.error('[Notifications] Error toggling channel:', error);
    res.status(500).json({ error: 'Failed to toggle channel' });
  }
});

/**
 * DELETE /api/notifications/channels/:id
 * Delete a notification channel
 */
router.delete('/channels/:id', requirePermission('notifications:delete'), async (req, res) => {
  try {
    const channel = await prisma.notificationChannel.findUnique({
      where: { id: req.params.id }
    });

    if (!channel) {
      return res.status(404).json({ error: 'Channel not found' });
    }

    await prisma.notificationChannel.delete({
      where: { id: req.params.id }
    });

    res.json({ message: 'Channel deleted successfully' });
  } catch (error) {
    console.error('[Notifications] Error deleting channel:', error);
    res.status(500).json({ error: 'Failed to delete channel' });
  }
});

/**
 * POST /api/notifications/channels/:id/test
 * Send a test notification to a channel
 */
router.post('/channels/:id/test', requirePermission('notifications:write'), async (req, res) => {
  try {
    const result = await testChannel(req.params.id);
    res.json(result);
  } catch (error: unknown) {
    console.error('[Notifications] Error testing channel:', error);
    res.status(500).json({ error: (error as Error).message });
  }
});

export default router;
