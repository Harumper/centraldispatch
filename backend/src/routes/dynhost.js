import { Router } from 'express';
import prisma from '../config/database.js';
import { logAudit, AuditAction, AuditCategory } from '../utils/audit.js';
import {
  getPublicIp,
  checkAndUpdateConfig,
  encryptCredentials
} from '../services/dynhostService.js';
import { getSchedulerStatus } from '../services/schedulerService.js';

const router = Router();

// Get current public IP
router.get('/ip', async (req, res) => {
  try {
    const ip = await getPublicIp();
    res.json({ ip });
  } catch (error) {
    console.error('Error getting public IP:', error);
    res.status(500).json({ error: error.message });
  }
});

// Get scheduler status
router.get('/scheduler/status', async (req, res) => {
  try {
    const status = getSchedulerStatus();
    res.json(status);
  } catch (error) {
    console.error('Error getting scheduler status:', error);
    res.status(500).json({ error: error.message });
  }
});

// Get DynHost config for a domain
router.get('/domain/:domainId', async (req, res) => {
  try {
    const { domainId } = req.params;

    const config = await prisma.dynHostConfig.findUnique({
      where: { domainId },
      include: {
        domain: { select: { id: true, name: true } }
      }
    });

    if (!config) {
      return res.status(404).json({ error: 'DynHost config not found' });
    }

    // Don't send encrypted credentials
    res.json({
      ...config,
      username: '********',
      password: '********',
      hasCredentials: !!(config.username && config.password)
    });
  } catch (error) {
    console.error('Error fetching DynHost config:', error);
    res.status(500).json({ error: 'Failed to fetch DynHost config' });
  }
});

// Create or update DynHost config for a domain
router.post('/domain/:domainId', async (req, res) => {
  try {
    const { domainId } = req.params;
    const {
      provider,
      hostname,
      username,
      password,
      enabled,
      checkInterval
    } = req.body;

    console.log('[DynHost POST] domainId:', domainId);
    console.log('[DynHost POST] body:', JSON.stringify(req.body, null, 2));
    console.log('[DynHost POST] provider:', provider, 'hostname:', hostname);

    // Validate domain exists
    const domain = await prisma.domain.findUnique({
      where: { id: domainId }
    });

    if (!domain) {
      return res.status(404).json({ error: 'Domain not found' });
    }

    // Validate required fields
    if (!provider || !hostname) {
      return res.status(400).json({ error: 'provider and hostname are required' });
    }

    // Check if config exists
    const existing = await prisma.dynHostConfig.findUnique({
      where: { domainId }
    });

    let config;
    const encryptedCreds = username && password
      ? encryptCredentials(username, password)
      : null;

    if (existing) {
      // Update existing
      config = await prisma.dynHostConfig.update({
        where: { domainId },
        data: {
          provider,
          hostname,
          ...(encryptedCreds && { username: encryptedCreds.username }),
          ...(encryptedCreds && { password: encryptedCreds.password }),
          enabled: enabled !== false,
          checkInterval: checkInterval || 300
        },
        include: {
          domain: { select: { id: true, name: true } }
        }
      });

      await logAudit({
        action: AuditAction.UPDATE,
        category: AuditCategory.DOMAIN,
        resourceType: 'DynHostConfig',
        resourceId: config.id,
        resourceName: config.hostname,
        previousState: { ...existing, username: '***', password: '***' },
        newState: { ...config, username: '***', password: '***' },
        userId: req.session?.user?.id
      });
    } else {
      // Create new - credentials required
      if (!username || !password) {
        return res.status(400).json({ error: 'username and password are required for new config' });
      }

      const encrypted = encryptCredentials(username, password);

      config = await prisma.dynHostConfig.create({
        data: {
          domainId,
          provider,
          hostname,
          username: encrypted.username,
          password: encrypted.password,
          enabled: enabled !== false,
          checkInterval: checkInterval || 300
        },
        include: {
          domain: { select: { id: true, name: true } }
        }
      });

      await logAudit({
        action: AuditAction.CREATE,
        category: AuditCategory.DOMAIN,
        resourceType: 'DynHostConfig',
        resourceId: config.id,
        resourceName: config.hostname,
        newState: { ...config, username: '***', password: '***' },
        userId: req.session?.user?.id
      });
    }

    res.json({
      ...config,
      username: '********',
      password: '********',
      hasCredentials: true
    });
  } catch (error) {
    console.error('Error saving DynHost config:', error);
    res.status(500).json({ error: 'Failed to save DynHost config' });
  }
});

// Delete DynHost config for a domain
router.delete('/domain/:domainId', async (req, res) => {
  try {
    const { domainId } = req.params;

    const config = await prisma.dynHostConfig.findUnique({
      where: { domainId }
    });

    if (!config) {
      return res.status(404).json({ error: 'DynHost config not found' });
    }

    await prisma.dynHostConfig.delete({
      where: { domainId }
    });

    await logAudit({
      action: AuditAction.DELETE,
      category: AuditCategory.DOMAIN,
      resourceType: 'DynHostConfig',
      resourceId: config.id,
      resourceName: config.hostname,
      previousState: { ...config, username: '***', password: '***' },
      userId: req.session?.user?.id
    });

    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting DynHost config:', error);
    res.status(500).json({ error: 'Failed to delete DynHost config' });
  }
});

// Test/force update DynHost for a domain
router.post('/domain/:domainId/test', async (req, res) => {
  try {
    const { domainId } = req.params;

    const config = await prisma.dynHostConfig.findUnique({
      where: { domainId }
    });

    if (!config) {
      return res.status(404).json({ error: 'DynHost config not found' });
    }

    // Force update by clearing lastIp
    await prisma.dynHostConfig.update({
      where: { domainId },
      data: { lastIp: null }
    });

    const result = await checkAndUpdateConfig(config.id);

    res.json(result);
  } catch (error) {
    console.error('Error testing DynHost:', error);
    res.status(500).json({ error: error.message });
  }
});

// Get all DynHost configs
router.get('/', async (req, res) => {
  try {
    const configs = await prisma.dynHostConfig.findMany({
      include: {
        domain: { select: { id: true, name: true } }
      },
      orderBy: { hostname: 'asc' }
    });

    // Hide credentials
    const safeConfigs = configs.map(c => ({
      ...c,
      username: '********',
      password: '********',
      hasCredentials: !!(c.username && c.password)
    }));

    res.json(safeConfigs);
  } catch (error) {
    console.error('Error fetching DynHost configs:', error);
    res.status(500).json({ error: 'Failed to fetch DynHost configs' });
  }
});

export default router;
