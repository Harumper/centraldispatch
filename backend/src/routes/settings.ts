import { Router } from 'express';
import prisma from '../config/database.js';
import { requirePermission } from '../middleware/roleAuth.js';
import { validateBody } from '../middleware/validateBody.js';
import { UpdateAppSettingsSchema, UpdateAcmeEmailSchema } from '../schemas/settings.js';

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
router.put('/', requirePermission('settings:write'), validateBody(UpdateAppSettingsSchema), async (req, res) => {
  try {
    const { 
      acmeEmail, 
      acmeServer, 
      defaultCertResolver,
      acmeChallengeType,
      dnsProvider,
      dnsDelayBeforeCheck,
      dnsResolvers,
      ovhCredentialId
    } = req.body;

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

    // Validate DNS provider if DNS challenge is selected
    if (acmeChallengeType === 'DNS' && !dnsProvider) {
      return res.status(400).json({ error: 'DNS provider is required for DNS challenge' });
    }

    // Validate OVH credential if OVH provider is selected
    if (acmeChallengeType === 'DNS' && dnsProvider === 'OVH' && ovhCredentialId) {
      const credential = await prisma.ovhCredential.findUnique({
        where: { id: ovhCredentialId }
      });
      if (!credential) {
        return res.status(400).json({ error: 'Invalid OVH credential' });
      }
    }

    // Validate dnsResolvers format
    let resolversArray = undefined;
    if (dnsResolvers !== undefined) {
      if (Array.isArray(dnsResolvers)) {
        resolversArray = dnsResolvers.filter(r => typeof r === 'string' && r.trim());
      } else if (typeof dnsResolvers === 'string') {
        resolversArray = dnsResolvers.split(',').map(r => r.trim()).filter(Boolean);
      }
    }

    const settings = await prisma.appSettings.upsert({
      where: { id: 'default' },
      update: {
        ...(acmeEmail !== undefined && { acmeEmail: acmeEmail || null }),
        ...(acmeServer !== undefined && { acmeServer }),
        ...(defaultCertResolver !== undefined && { defaultCertResolver }),
        ...(acmeChallengeType !== undefined && { acmeChallengeType }),
        ...(dnsProvider !== undefined && { dnsProvider: dnsProvider || null }),
        ...(dnsDelayBeforeCheck !== undefined && { dnsDelayBeforeCheck: parseInt(dnsDelayBeforeCheck) || 30 }),
        ...(resolversArray !== undefined && { dnsResolvers: resolversArray }),
        ...(ovhCredentialId !== undefined && { ovhCredentialId: ovhCredentialId || null })
      },
      create: {
        id: 'default',
        acmeEmail: acmeEmail || null,
        acmeServer: acmeServer || 'https://acme-v02.api.letsencrypt.org/directory',
        defaultCertResolver: defaultCertResolver || 'letsencrypt',
        acmeChallengeType: acmeChallengeType || 'HTTP',
        dnsProvider: dnsProvider || null,
        dnsDelayBeforeCheck: parseInt(dnsDelayBeforeCheck) || 30,
        dnsResolvers: resolversArray || ['8.8.8.8:53', '1.1.1.1:53'],
        ovhCredentialId: ovhCredentialId || null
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
router.patch('/acme-email', requirePermission('settings:write'), validateBody(UpdateAcmeEmailSchema), async (req, res) => {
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

    // Check if DNS challenge is properly configured
    let dnsConfigured = true;
    if (settings?.acmeChallengeType === 'DNS') {
      dnsConfigured = !!settings.dnsProvider;
      if (settings.dnsProvider === 'OVH') {
        dnsConfigured = dnsConfigured && !!settings.ovhCredentialId;
      }
    }

    res.json({
      configured: isConfigured && dnsConfigured,
      email: settings?.acmeEmail || null,
      server: settings?.acmeServer || 'https://acme-v02.api.letsencrypt.org/directory',
      challengeType: settings?.acmeChallengeType || 'HTTP',
      dnsProvider: settings?.dnsProvider || null,
      dnsDelayBeforeCheck: settings?.dnsDelayBeforeCheck || 30,
      dnsResolvers: settings?.dnsResolvers || ['8.8.8.8:53', '1.1.1.1:53'],
      ovhCredentialId: settings?.ovhCredentialId || null,
      message: !isConfigured
        ? 'Please configure an email address for Let\'s Encrypt certificates'
        : !dnsConfigured
          ? settings?.dnsProvider === 'OVH'
            ? 'Please select an OVH credential for DNS challenge'
            : 'DNS challenge requires a DNS provider'
          : 'ACME is properly configured'
    });
  } catch (error) {
    console.error('Error checking ACME status:', error);
    res.status(500).json({ error: 'Failed to check ACME status' });
  }
});

export default router;
