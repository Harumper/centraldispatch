// ===========================================
// Notification Routes
// API endpoints for managing notification channels
// ===========================================

import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import {
  testChannel,
  getAvailableEvents,
  encryptChannelData
} from '../services/notificationService.js';

const router = Router();
const prisma = new PrismaClient();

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

    // Mask sensitive fields
    const maskedChannels = channels.map(channel => ({
      ...channel,
      smtpPass: channel.smtpPass ? '********' : null,
      discordWebhookUrl: channel.discordWebhookUrl ? '********' : null
    }));

    res.json(maskedChannels);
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

    // Mask sensitive fields
    const maskedChannel = {
      ...channel,
      smtpPass: channel.smtpPass ? '********' : null,
      discordWebhookUrl: channel.discordWebhookUrl ? '********' : null
    };

    res.json(maskedChannel);
  } catch (error) {
    console.error('[Notifications] Error getting channel:', error);
    res.status(500).json({ error: 'Failed to get channel' });
  }
});

/**
 * POST /api/notifications/channels
 * Create a new notification channel
 */
router.post('/channels', async (req, res) => {
  try {
    const {
      name,
      type,
      enabled = true,
      events = [],
      description,
      // Email fields
      smtpHost,
      smtpPort,
      smtpSecure,
      smtpUser,
      smtpPass,
      emailFrom,
      emailTo,
      // Discord fields
      discordWebhookUrl,
      discordUsername,
      discordAvatarUrl,
      // Signal fields
      signalApiUrl,
      signalSenderNumber,
      signalRecipients
    } = req.body;

    if (!name || !type) {
      return res.status(400).json({ error: 'Name and type are required' });
    }

    if (!['EMAIL', 'DISCORD', 'SIGNAL'].includes(type)) {
      return res.status(400).json({ error: 'Invalid channel type' });
    }

    // Validate type-specific fields
    if (type === 'EMAIL' && (!smtpHost || !emailTo || emailTo.length === 0)) {
      return res.status(400).json({ error: 'SMTP host and at least one recipient email are required for EMAIL channels' });
    }

    if (type === 'DISCORD' && !discordWebhookUrl) {
      return res.status(400).json({ error: 'Discord webhook URL is required for DISCORD channels' });
    }

    if (type === 'SIGNAL' && (!signalApiUrl || !signalSenderNumber || !signalRecipients || signalRecipients.length === 0)) {
      return res.status(400).json({ error: 'Signal API URL, sender number, and at least one recipient are required for SIGNAL channels' });
    }

    // Encrypt sensitive data
    const encryptedData = encryptChannelData({
      smtpPass,
      discordWebhookUrl
    });

    const channel = await prisma.notificationChannel.create({
      data: {
        name,
        type,
        enabled,
        events,
        description,
        // Email
        smtpHost,
        smtpPort: smtpPort || 587,
        smtpSecure: smtpSecure || false,
        smtpUser,
        smtpPass: encryptedData.smtpPass,
        emailFrom,
        emailTo: emailTo || [],
        // Discord
        discordWebhookUrl: encryptedData.discordWebhookUrl,
        discordUsername,
        discordAvatarUrl,
        // Signal
        signalApiUrl,
        signalSenderNumber,
        signalRecipients: signalRecipients || []
      }
    });

    // Mask sensitive fields in response
    const maskedChannel = {
      ...channel,
      smtpPass: channel.smtpPass ? '********' : null,
      discordWebhookUrl: channel.discordWebhookUrl ? '********' : null
    };

    res.status(201).json(maskedChannel);
  } catch (error) {
    console.error('[Notifications] Error creating channel:', error);
    res.status(500).json({ error: 'Failed to create channel' });
  }
});

/**
 * PATCH /api/notifications/channels/:id
 * Update a notification channel
 */
router.patch('/channels/:id', async (req, res) => {
  try {
    const existing = await prisma.notificationChannel.findUnique({
      where: { id: req.params.id }
    });

    if (!existing) {
      return res.status(404).json({ error: 'Channel not found' });
    }

    const updateData = { ...req.body };

    // Only encrypt if new values are provided (not masked)
    if (updateData.smtpPass && updateData.smtpPass !== '********') {
      const encrypted = encryptChannelData({ smtpPass: updateData.smtpPass });
      updateData.smtpPass = encrypted.smtpPass;
    } else {
      delete updateData.smtpPass;
    }

    if (updateData.discordWebhookUrl && updateData.discordWebhookUrl !== '********') {
      const encrypted = encryptChannelData({ discordWebhookUrl: updateData.discordWebhookUrl });
      updateData.discordWebhookUrl = encrypted.discordWebhookUrl;
    } else {
      delete updateData.discordWebhookUrl;
    }

    // Remove fields that shouldn't be updated directly
    delete updateData.id;
    delete updateData.createdAt;
    delete updateData.lastUsedAt;
    delete updateData.lastError;

    const channel = await prisma.notificationChannel.update({
      where: { id: req.params.id },
      data: updateData
    });

    // Mask sensitive fields
    const maskedChannel = {
      ...channel,
      smtpPass: channel.smtpPass ? '********' : null,
      discordWebhookUrl: channel.discordWebhookUrl ? '********' : null
    };

    res.json(maskedChannel);
  } catch (error) {
    console.error('[Notifications] Error updating channel:', error);
    res.status(500).json({ error: 'Failed to update channel' });
  }
});

/**
 * PATCH /api/notifications/channels/:id/toggle
 * Toggle channel enabled status
 */
router.patch('/channels/:id/toggle', async (req, res) => {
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
router.delete('/channels/:id', async (req, res) => {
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
router.post('/channels/:id/test', async (req, res) => {
  try {
    const result = await testChannel(req.params.id);
    res.json(result);
  } catch (error) {
    console.error('[Notifications] Error testing channel:', error);
    res.status(500).json({ error: error.message });
  }
});

// ===========================================
// Events & Logs
// ===========================================

/**
 * GET /api/notifications/events
 * Get list of available notification events
 */
router.get('/events', (req, res) => {
  res.json(getAvailableEvents());
});

/**
 * GET /api/notifications/logs
 * Get notification logs
 */
router.get('/logs', async (req, res) => {
  try {
    const { channelId, event, success, limit = 100, offset = 0 } = req.query;

    const where = {};

    if (channelId) {
      where.channelId = channelId;
    }

    if (event) {
      where.event = event;
    }

    if (success !== undefined) {
      where.success = success === 'true';
    }

    const [logs, total] = await Promise.all([
      prisma.notificationLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: parseInt(limit),
        skip: parseInt(offset),
        include: {
          channel: {
            select: {
              id: true,
              name: true,
              type: true
            }
          }
        }
      }),
      prisma.notificationLog.count({ where })
    ]);

    res.json({
      logs,
      total,
      limit: parseInt(limit),
      offset: parseInt(offset)
    });
  } catch (error) {
    console.error('[Notifications] Error getting logs:', error);
    res.status(500).json({ error: 'Failed to get logs' });
  }
});

/**
 * DELETE /api/notifications/logs
 * Clear old notification logs
 */
router.delete('/logs', async (req, res) => {
  try {
    const { olderThanDays = 30 } = req.query;

    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - parseInt(olderThanDays));

    const deleted = await prisma.notificationLog.deleteMany({
      where: {
        createdAt: {
          lt: cutoffDate
        }
      }
    });

    res.json({
      message: `Deleted ${deleted.count} log entries older than ${olderThanDays} days`
    });
  } catch (error) {
    console.error('[Notifications] Error clearing logs:', error);
    res.status(500).json({ error: 'Failed to clear logs' });
  }
});

/**
 * GET /api/notifications/stats
 * Get notification statistics
 */
router.get('/stats', async (req, res) => {
  try {
    const [
      totalChannels,
      enabledChannels,
      totalLogs,
      successfulLogs,
      failedLogs,
      recentLogs
    ] = await Promise.all([
      prisma.notificationChannel.count(),
      prisma.notificationChannel.count({ where: { enabled: true } }),
      prisma.notificationLog.count(),
      prisma.notificationLog.count({ where: { success: true } }),
      prisma.notificationLog.count({ where: { success: false } }),
      prisma.notificationLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 5,
        include: {
          channel: {
            select: { name: true, type: true }
          }
        }
      })
    ]);

    // Get channel breakdown
    const channelsByType = await prisma.notificationChannel.groupBy({
      by: ['type'],
      _count: { type: true }
    });

    res.json({
      channels: {
        total: totalChannels,
        enabled: enabledChannels,
        byType: channelsByType.reduce((acc, item) => {
          acc[item.type] = item._count.type;
          return acc;
        }, {})
      },
      logs: {
        total: totalLogs,
        successful: successfulLogs,
        failed: failedLogs,
        successRate: totalLogs > 0 ? ((successfulLogs / totalLogs) * 100).toFixed(1) : 0
      },
      recentActivity: recentLogs
    });
  } catch (error) {
    console.error('[Notifications] Error getting stats:', error);
    res.status(500).json({ error: 'Failed to get stats' });
  }
});

export default router;
