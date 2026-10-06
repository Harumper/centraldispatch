// SPDX-License-Identifier: AGPL-3.0-or-later
import { Router } from 'express';
import prisma from '../config/database.js';
import { requirePermission } from '../middleware/roleAuth.js';
import { validateBody } from '../middleware/validateBody.js';
import { UpdateAppSettingsSchema, UpdateAcmeEmailSchema } from '../schemas/settings.js';
import { refreshSettings } from '../services/appSettingsService.js';
import ovhService from '../services/ovhService.js';
import { verifyDelegationZone, normalizeZone, type ZoneVerification } from '../services/acme/delegationZone.js';
import type { UpdateAppSettingsInput } from '../schemas/settings.js';
import { encrypt } from '../utils/encryption.js';

const router = Router();

/** The settings row as the client may see it: the Globalping token NEVER leaves (not even
 * encrypted) — only its presence. Applied to GET, PUT and the audit snapshot. */
function publicSettings<T extends { globalpingToken?: string | null }>(s: T) {
  const { globalpingToken, ...rest } = s;
  return { ...rest, globalpingTokenSet: !!globalpingToken };
}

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
      await refreshSettings(); // every settings write refreshes the (TTL-less) cache
    }

    res.json(publicSettings(settings));
  } catch (error) {
    console.error('Error fetching settings:', error);
    res.status(500).json({ error: 'Failed to fetch settings' });
  }
});

// Update application settings
router.put('/', requirePermission('settings:write'), validateBody(UpdateAppSettingsSchema), async (req, res) => {
  try {
    const body = req.body as UpdateAppSettingsInput;

    // Cross-field validation that Zod can't express alone.
    if (body.acmeEmail && body.acmeEmail.endsWith('@example.com')) {
      return res.status(400).json({ error: 'Please use a real email address, not @example.com' });
    }
    if (body.acmeChallengeType === 'DNS' && body.dnsProvider === undefined) {
      // existing check kept for parity — only reject when explicitly DNS without provider
      const existing = await prisma.appSettings.findUnique({ where: { id: 'default' } });
      if (!existing?.dnsProvider) {
        return res.status(400).json({ error: 'DNS provider is required for DNS challenge' });
      }
    }
    let credential = null;
    if (body.acmeCredentialId) {
      credential = await prisma.dnsCredential.findUnique({ where: { id: body.acmeCredentialId } });
      if (!credential) return res.status(400).json({ error: 'Invalid OVH credential' });
    }

    // Hub zone: must be a zone of the emission credential (the one being saved,
    // else the one already stored). A zone outside the account is rejected; an
    // OVH timeout/error is reported as a warning, never a blocking failure.
    let zoneVerification: ZoneVerification | undefined;
    if (body.acmeDelegationZone) {
      if (!credential) {
        const existing = await prisma.appSettings.findUnique({ where: { id: 'default' } });
        if (existing?.acmeCredentialId) {
          credential = await prisma.dnsCredential.findUnique({ where: { id: existing.acmeCredentialId } });
        }
      }
      if (!credential) {
        return res.status(400).json({ error: 'Select the OVH emission credential before setting the delegation zone' });
      }
      const cred = credential;
      zoneVerification = await verifyDelegationZone(body.acmeDelegationZone, () => ovhService.listDomains(cred));
      if (zoneVerification.status === 'not-in-account') {
        return res.status(400).json({
          error: `Zone "${normalizeZone(body.acmeDelegationZone)}" is not managed by credential "${cred.name}" (zones: ${zoneVerification.zones.join(', ') || 'none'})`,
        });
      }
    }

    // Normalize ambiguous fields.
    const dnsResolvers = body.dnsResolvers === undefined
      ? undefined
      : Array.isArray(body.dnsResolvers)
        ? body.dnsResolvers.filter((r): r is string => typeof r === 'string' && r.trim() !== '')
        : body.dnsResolvers.split(',').map(r => r.trim()).filter(Boolean);
    const dnsDelay = typeof body.dnsDelayBeforeCheck === 'string'
      ? parseInt(body.dnsDelayBeforeCheck, 10)
      : body.dnsDelayBeforeCheck;

    // Build the Prisma payload by listing every accepted field once.
    const update: Record<string, unknown> = { ...body };
    delete update.dnsResolvers;
    delete update.dnsDelayBeforeCheck;
    if (dnsResolvers !== undefined) update.dnsResolvers = dnsResolvers;
    if (dnsDelay !== undefined && Number.isFinite(dnsDelay)) update.dnsDelayBeforeCheck = dnsDelay;
    if (body.acmeEmail === '') update.acmeEmail = null;
    if (body.dnsProvider === '') update.dnsProvider = null;
    if (body.localDnsTargetIp === '') update.localDnsTargetIp = null;
    if (body.globalpingTarget === '') update.globalpingTarget = null;
    // Token: write-only, encrypted at rest like the DNS credentials; '' clears it.
    if (body.globalpingToken !== undefined) update.globalpingToken = body.globalpingToken?.trim() ? encrypt(body.globalpingToken.trim()) : null;
    if (body.acmeDelegationZone) update.acmeDelegationZone = normalizeZone(body.acmeDelegationZone);
    if (body.acmeDelegationZone === '') update.acmeDelegationZone = null;
    // A4: the global challenge radio is gone — the challenge is per domain (certMode).
    // The DNS-01 resolver of DNS_WILDCARD domains is "on" exactly when a hub credential
    // exists: saving one selects DNS/OVH, clearing it falls back to HTTP for that resolver.
    if (body.acmeCredentialId !== undefined) {
      update.acmeChallengeType = body.acmeCredentialId ? 'DNS' : 'HTTP';
      // L2: the DNS provider is the hub credential's (OVH, Cloudflare…), no longer forced to OVH.
      update.dnsProvider = credential ? (credential.provider ?? 'OVH') : null;
    }

    const settings = await prisma.appSettings.upsert({
      where: { id: 'default' },
      update,
      create: { id: 'default', ...update },
    });

    await refreshSettings();

    await prisma.auditLog.create({
      data: {
        action: 'UPDATE',
        category: 'SYSTEM',
        resourceType: 'AppSettings',
        resourceId: 'default',
        resourceName: 'Application Settings',
        message: 'Application settings updated',
        newState: publicSettings(settings) as object,
      }
    });

    // `zoneVerification` rides along so the UI can warn on 'unverified' (OVH unreachable).
    const pub = publicSettings(settings);
    res.json(zoneVerification ? { ...pub, zoneVerification } : pub);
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
    // The settings cache has no TTL and ~22 readers: without this, the old email stuck until a restart.
    await refreshSettings();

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
      // L2: every DNS-01 provider needs the hub credential injected.
      dnsConfigured = !!settings.dnsProvider && !!settings.acmeCredentialId;
    }

    // Lot 2 ACME: name the emission credential and the hub zone so the UI can
    // show WHICH account issues every certificate (it was an opaque id).
    const credential = settings?.acmeCredentialId
      ? await prisma.dnsCredential.findUnique({ where: { id: settings.acmeCredentialId }, select: { name: true, endpoint: true, provider: true } })
      : null;

    // Lot A1: "is DNS-01 usable" (hub credential + delegation zone) and how many domains
    // sit in each ACME mode — the UI (A4) shows a coherent state from these, not from a
    // global challenge radio.
    const dns01Configured = !!settings?.acmeCredentialId && !!settings?.acmeDelegationZone;
    const byMode = await prisma.domain.groupBy({ by: ['certMode'], _count: { _all: true } });
    const certModes = { DNS_WILDCARD: 0, HTTP_PER_HOST: 0 } as Record<'DNS_WILDCARD' | 'HTTP_PER_HOST', number>;
    for (const row of byMode) certModes[row.certMode] = row._count._all;

    res.json({
      configured: isConfigured && dnsConfigured,
      dns01Configured,
      certModes,
      credentialName: credential?.name ?? null,
      credentialEndpoint: credential?.endpoint ?? null,
      credentialProvider: credential?.provider ?? null,
      acmeDelegationZone: settings?.acmeDelegationZone ?? null,
      email: settings?.acmeEmail || null,
      server: settings?.acmeServer || 'https://acme-v02.api.letsencrypt.org/directory',
      challengeType: settings?.acmeChallengeType || 'HTTP',
      dnsProvider: settings?.dnsProvider || null,
      dnsDelayBeforeCheck: settings?.dnsDelayBeforeCheck || 30,
      dnsResolvers: settings?.dnsResolvers || ['8.8.8.8:53', '1.1.1.1:53'],
      acmeCredentialId: settings?.acmeCredentialId || null,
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
