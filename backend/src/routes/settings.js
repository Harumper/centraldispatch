import { Router } from 'express';
import prisma from '../config/database.js';

const router = Router();

// ===========================================
// Application Settings (Global Configuration)
// ===========================================

// Get application settings
router.get('/', async (req, res) => {
  try {
    // Get or create default settings
    let settings = await prisma.appSettings.findUnique({
      where: { id: 'default' }
    });

    if (!settings) {
      settings = await prisma.appSettings.create({
        data: { id: 'default' }
      });
    }

    res.json(settings);
  } catch (error) {
    console.error('Error fetching settings:', error);
    res.status(500).json({ error: 'Failed to fetch settings' });
  }
});

// Update application settings
router.put('/', async (req, res) => {
  try {
    const { acmeEmail, acmeServer, defaultCertResolver } = req.body;

    // Validate email if provided
    if (acmeEmail !== undefined && acmeEmail !== null && acmeEmail !== '') {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(acmeEmail)) {
        return res.status(400).json({ error: 'Invalid email format' });
      }
      // Reject example.com emails
      if (acmeEmail.endsWith('@example.com')) {
        return res.status(400).json({ error: 'Please use a real email address, not @example.com' });
      }
    }

    // Validate ACME server URL if provided
    if (acmeServer !== undefined && acmeServer !== null && acmeServer !== '') {
      try {
        new URL(acmeServer);
      } catch {
        return res.status(400).json({ error: 'Invalid ACME server URL' });
      }
    }

    const settings = await prisma.appSettings.upsert({
      where: { id: 'default' },
      update: {
        ...(acmeEmail !== undefined && { acmeEmail: acmeEmail || null }),
        ...(acmeServer !== undefined && { acmeServer }),
        ...(defaultCertResolver !== undefined && { defaultCertResolver })
      },
      create: {
        id: 'default',
        acmeEmail: acmeEmail || null,
        acmeServer: acmeServer || 'https://acme-v02.api.letsencrypt.org/directory',
        defaultCertResolver: defaultCertResolver || 'letsencrypt'
      }
    });

    // Log the change
    await prisma.auditLog.create({
      data: {
        action: 'UPDATE',
        category: 'SYSTEM',
        resourceType: 'AppSettings',
        resourceId: 'default',
        resourceName: 'Application Settings',
        message: 'Application settings updated',
        newState: settings
      }
    });

    res.json(settings);
  } catch (error) {
    console.error('Error updating settings:', error);
    res.status(500).json({ error: 'Failed to update settings' });
  }
});

// Update ACME email specifically
router.patch('/acme-email', async (req, res) => {
  try {
    const { email } = req.body;

    // Validate email
    if (!email || typeof email !== 'string') {
      return res.status(400).json({ error: 'Email is required' });
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({ error: 'Invalid email format' });
    }

    // Reject example.com emails
    if (email.endsWith('@example.com')) {
      return res.status(400).json({ error: 'Please use a real email address, not @example.com' });
    }

    const settings = await prisma.appSettings.upsert({
      where: { id: 'default' },
      update: { acmeEmail: email },
      create: {
        id: 'default',
        acmeEmail: email
      }
    });

    // Log the change
    await prisma.auditLog.create({
      data: {
        action: 'UPDATE',
        category: 'SYSTEM',
        resourceType: 'AppSettings',
        resourceId: 'default',
        resourceName: 'ACME Email',
        message: `ACME email updated to ${email}`
      }
    });

    res.json({ success: true, acmeEmail: settings.acmeEmail });
  } catch (error) {
    console.error('Error updating ACME email:', error);
    res.status(500).json({ error: 'Failed to update ACME email' });
  }
});

// Check if ACME is properly configured
router.get('/acme-status', async (req, res) => {
  try {
    const settings = await prisma.appSettings.findUnique({
      where: { id: 'default' }
    });

    const isConfigured = settings?.acmeEmail &&
                         !settings.acmeEmail.endsWith('@example.com');

    res.json({
      configured: isConfigured,
      email: settings?.acmeEmail || null,
      server: settings?.acmeServer || 'https://acme-v02.api.letsencrypt.org/directory',
      message: isConfigured
        ? 'ACME is properly configured'
        : 'Please configure an email address for Let\'s Encrypt certificates'
    });
  } catch (error) {
    console.error('Error checking ACME status:', error);
    res.status(500).json({ error: 'Failed to check ACME status' });
  }
});

export default router;
