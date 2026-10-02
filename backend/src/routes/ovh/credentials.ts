// SPDX-License-Identifier: AGPL-3.0-or-later
import { Router } from 'express';
import prisma from '../../config/database.js';
import { encrypt } from '../../utils/encryption.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';
import ovhService from '../../services/ovhService.js';
import { requirePermission } from '../../middleware/roleAuth.js';
import { validateBody } from '../../middleware/validateBody.js';
import { CreateDnsCredentialBodySchema, UpdateDnsCredentialSchema, foreignFields } from '../../schemas/ovh.js';
import cloudflareService from '../../services/cloudflareService.js';
import { getSettings } from '../../services/appSettingsService.js';
import { dependencyConflict, type Dependency } from '../../utils/deletionGuard.js';
import { realCredentialUsageWhere, dynHostCredentialUsageWhere } from '../../utils/credentialUsage.js';

const router = Router();

/** Public shape: never a secret (appKey/appSecret/consumerKey/apiToken/zoneApiToken stay in the DB). */
const PUBLIC_SELECT = { id: true, name: true, provider: true, endpoint: true, isActive: true, lastUsedAt: true, lastError: true, createdAt: true, updatedAt: true } as const;

// Get all DNS credentials (any provider)
router.get('/credentials', async (req, res) => {
  try {
    const credentials = await prisma.dnsCredential.findMany({
      select: {
        id: true,
        name: true,
        provider: true,
        endpoint: true,
        isActive: true,
        lastUsedAt: true,
        lastError: true,
        createdAt: true,
      }
    });
    // Only real usage counts (DynHost OVH_API) — a phantom link is not a dependency.
    const counts = await Promise.all(credentials.map(c => prisma.domain.count({ where: realCredentialUsageWhere(c.id) })));
    res.json(credentials.map((c, i) => ({ ...c, _count: { domains: counts[i] } })));
  } catch (error) {
    console.error('Error fetching credentials:', error);
    res.status(500).json({ error: 'Failed to fetch credentials' });
  }
});

// Get credential by ID (without secrets)
router.get('/credentials/:id', async (req, res) => {
  try {
    const credential = await prisma.dnsCredential.findUnique({
      where: { id: req.params.id },
      select: {
        id: true,
        name: true,
        provider: true,
        endpoint: true,
        isActive: true,
        lastUsedAt: true,
        lastError: true,
        createdAt: true,
        // Domains that really use it (DynHost OVH_API); phantom links are not listed.
        domains: {
          where: { dynHost: { is: { provider: 'OVH_API' } } },
          select: { id: true, name: true }
        },
      }
    });

    if (!credential) {
      return res.status(404).json({ error: 'Credential not found' });
    }
    Object.assign(credential, { _count: { domains: credential.domains.length } });

    res.json(credential);
  } catch (error) {
    console.error('Error fetching credential:', error);
    res.status(500).json({ error: 'Failed to fetch credential' });
  }
});

// Create a DNS credential (OVH or Cloudflare; a body without `provider` is OVH)
router.post('/credentials', requirePermission('ovh:write'), validateBody(CreateDnsCredentialBodySchema), async (req, res) => {
  try {
    const body = req.body as import('../../schemas/ovh.js').CreateDnsCredentialInput;
    const data = body.provider === 'CLOUDFLARE'
      ? { name: body.name, provider: 'CLOUDFLARE' as const, apiToken: encrypt(body.apiToken), zoneApiToken: encrypt(body.zoneApiToken) ?? null, endpoint: null }
      : { name: body.name, provider: 'OVH' as const, appKey: encrypt(body.appKey) ?? '', appSecret: encrypt(body.appSecret) ?? '', consumerKey: encrypt(body.consumerKey) ?? '', endpoint: body.endpoint || 'ovh-eu' };

    const credential = await prisma.dnsCredential.create({ data, select: PUBLIC_SELECT });

    await logAudit({
      action: AuditAction.CREATE,
      category: AuditCategory.OVH,
      resourceType: 'DnsCredential',
      resourceId: credential.id,
      resourceName: credential.name,
      userId: req.session?.user?.id
    });

    res.status(201).json(credential);
  } catch (error) {
    if ((error as { code?: string }).code === 'P2002') {
      return res.status(400).json({ error: 'Credential name already exists' });
    }
    console.error('Error creating credential:', error);
    res.status(500).json({ error: 'Failed to create credential' });
  }
});

// Update a DNS credential: name/isActive, and the secrets of ITS provider only
router.put('/credentials/:id', requirePermission('ovh:write'), validateBody(UpdateDnsCredentialSchema), async (req, res) => {
  try {
    const { id } = req.params;
    const body = req.body as import('../../schemas/ovh.js').UpdateDnsCredentialInput;
    const existing = await prisma.dnsCredential.findUnique({ where: { id }, select: { provider: true } });
    if (!existing) return res.status(404).json({ error: 'Credential not found' });
    const foreign = foreignFields(existing.provider, body as Record<string, unknown>);
    if (foreign.length > 0) return res.status(400).json({ error: `Field(s) ${foreign.join(', ')} do not belong to a ${existing.provider} credential` });

    const updates: Record<string, unknown> = { name: body.name, isActive: body.isActive };
    if (existing.provider === 'OVH') {
      updates.endpoint = body.endpoint;
      if (body.appKey) updates.appKey = encrypt(body.appKey);
      if (body.appSecret) updates.appSecret = encrypt(body.appSecret);
      if (body.consumerKey) updates.consumerKey = encrypt(body.consumerKey);
    } else {
      if (body.apiToken) updates.apiToken = encrypt(body.apiToken);
      if (body.zoneApiToken) updates.zoneApiToken = encrypt(body.zoneApiToken);
    }

    const credential = await prisma.dnsCredential.update({ where: { id }, data: updates, select: PUBLIC_SELECT });

    await logAudit({
      action: AuditAction.UPDATE,
      category: AuditCategory.OVH,
      resourceType: 'DnsCredential',
      resourceId: credential.id,
      resourceName: credential.name,
      userId: req.session?.user?.id
    });

    res.json(credential);
  } catch (error) {
    console.error('Error updating credential:', error);
    res.status(500).json({ error: 'Failed to update credential' });
  }
});

// Delete a DNS credential
router.delete('/credentials/:id', requirePermission('ovh:delete'), async (req, res) => {
  try {
    const { id } = req.params;

    // U2: detach-first, on REAL usage only. Two readers exist: the ACME hub
    // credential (AppSettings.acmeCredentialId — deleting it would break the DNS-01
    // challenge of EVERY certificate on the Master) and a domain's DynHost in OVH_API
    // mode. A Domain.acmeCredentialId on a native/absent DynHost is a phantom link
    // (legacy domain form) and must not block anything.
    const domains = await prisma.domain.findMany({ where: dynHostCredentialUsageWhere(id), select: { id: true, name: true } });
    const issuing = await prisma.domain.findMany({ where: { acmeCredentialId: id }, select: { id: true, name: true } });
    const settings = await getSettings();
    const deps: Dependency[] = [];
    if (settings.acmeCredentialId === id) {
      deps.push({ kind: 'ACME hub', count: 1, items: [{ name: 'Settings → ACME emission credential' }], hint: 'Select another emission credential in Settings → ACME first; deleting this one would stop every certificate issuance and renewal.' });
    }
    if (issuing.length > 0) {
      deps.push({ kind: 'domains issuing their certificates with it', count: issuing.length, items: issuing, hint: 'Switch those domains back to hub delegation or pick another credential in their Certificate tab first.' });
    }
    if (domains.length > 0) {
      deps.push({ kind: 'domains using it for DynHost (OVH_API)', count: domains.length, items: domains, hint: 'Switch their DynHost to another mode or pick another credential in each domain\'s DynHost tab first.' });
    }
    if (deps.length > 0) {
      const name = (await prisma.dnsCredential.findUnique({ where: { id }, select: { name: true } }))?.name ?? id;
      return dependencyConflict(res, `credential "${name}"`, deps);
    }

    const credential = await prisma.dnsCredential.delete({
      where: { id }
    });

    await logAudit({
      action: AuditAction.DELETE,
      category: AuditCategory.OVH,
      resourceType: 'DnsCredential',
      resourceId: id,
      resourceName: credential.name,
      userId: req.session?.user?.id
    });

    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting credential:', error);
    res.status(500).json({ error: 'Failed to delete credential' });
  }
});

// Test the credential against its provider (OVH: GET /domain/zone; Cloudflare: token verify)
router.post('/credentials/:id/test', requirePermission('ovh:write'), async (req, res) => {
  try {
    const { id } = req.params;

    const credential = await prisma.dnsCredential.findUnique({
      where: { id }
    });

    if (!credential) {
      return res.status(404).json({ error: 'Credential not found' });
    }

    const result = credential.provider === 'CLOUDFLARE' ? await cloudflareService.verifyToken(credential) : await ovhService.testConnection(credential);

    // Update last used
    await prisma.dnsCredential.update({
      where: { id },
      data: {
        lastUsedAt: new Date(),
        lastError: result.success ? null : result.error
      }
    });

    res.json(result);
  } catch (error) {
    console.error('Error testing connection:', error);
    res.status(500).json({ error: 'Failed to test connection' });
  }
});

// List the zones of the credential's account (OVH zones or Cloudflare zones)
router.get('/credentials/:id/domains', async (req, res) => {
  try {
    const { id } = req.params;

    const credential = await prisma.dnsCredential.findUnique({
      where: { id }
    });

    if (!credential) {
      return res.status(404).json({ error: 'Credential not found' });
    }

    const domains = credential.provider === 'CLOUDFLARE' ? await cloudflareService.listZones(credential) : await ovhService.listDomains(credential);

    await prisma.dnsCredential.update({
      where: { id },
      data: { lastUsedAt: new Date() }
    });

    res.json(domains);
  } catch (error) {
    console.error('Error listing domains:', error);
    res.status(500).json({ error: 'Failed to list domains' });
  }
});

export default router;
