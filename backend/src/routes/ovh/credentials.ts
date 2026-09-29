import { Router } from 'express';
import prisma from '../../config/database.js';
import { encrypt } from '../../utils/encryption.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';
import ovhService from '../../services/ovhService.js';
import { requirePermission } from '../../middleware/roleAuth.js';
import { validateBody } from '../../middleware/validateBody.js';
import { CreateOvhCredentialSchema, UpdateOvhCredentialSchema } from '../../schemas/ovh.js';
import { getSettings } from '../../services/appSettingsService.js';
import { dependencyConflict, type Dependency } from '../../utils/deletionGuard.js';
import { realCredentialUsageWhere } from '../../utils/credentialUsage.js';

const router = Router();

// Get all OVH credentials
router.get('/credentials', async (req, res) => {
  try {
    const credentials = await prisma.ovhCredential.findMany({
      select: {
        id: true,
        name: true,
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
    const credential = await prisma.ovhCredential.findUnique({
      where: { id: req.params.id },
      select: {
        id: true,
        name: true,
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

// Create OVH credential
router.post('/credentials', requirePermission('ovh:write'), validateBody(CreateOvhCredentialSchema), async (req, res) => {
  try {
    const { name, appKey, appSecret, consumerKey, endpoint } = req.body;

    if (!name || !appKey || !appSecret || !consumerKey) {
      return res.status(400).json({
        error: 'name, appKey, appSecret, and consumerKey are required'
      });
    }

    const credential = await prisma.ovhCredential.create({
      data: {
        name,
        appKey: encrypt(appKey) ?? '',
        appSecret: encrypt(appSecret) ?? '',
        consumerKey: encrypt(consumerKey) ?? '',
        endpoint: endpoint || 'ovh-eu'
      },
      select: {
        id: true,
        name: true,
        endpoint: true,
        isActive: true,
        createdAt: true
      }
    });

    await logAudit({
      action: AuditAction.CREATE,
      category: AuditCategory.OVH,
      resourceType: 'OvhCredential',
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

// Update OVH credential
router.put('/credentials/:id', requirePermission('ovh:write'), validateBody(UpdateOvhCredentialSchema), async (req, res) => {
  try {
    const { id } = req.params;
    const { name, appKey, appSecret, consumerKey, endpoint, isActive } = req.body;

    const updates: Record<string, unknown> = { name, endpoint, isActive };

    // Only update secrets if provided
    if (appKey) updates.appKey = encrypt(appKey);
    if (appSecret) updates.appSecret = encrypt(appSecret);
    if (consumerKey) updates.consumerKey = encrypt(consumerKey);

    const credential = await prisma.ovhCredential.update({
      where: { id },
      data: updates,
      select: {
        id: true,
        name: true,
        endpoint: true,
        isActive: true,
        updatedAt: true
      }
    });

    await logAudit({
      action: AuditAction.UPDATE,
      category: AuditCategory.OVH,
      resourceType: 'OvhCredential',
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

// Delete OVH credential
router.delete('/credentials/:id', requirePermission('ovh:delete'), async (req, res) => {
  try {
    const { id } = req.params;

    // U2: detach-first, on REAL usage only. Two readers exist: the ACME hub
    // credential (AppSettings.ovhCredentialId — deleting it would break the DNS-01
    // challenge of EVERY certificate on the Master) and a domain's DynHost in OVH_API
    // mode. A Domain.ovhCredentialId on a native/absent DynHost is a phantom link
    // (legacy domain form) and must not block anything.
    const domains = await prisma.domain.findMany({ where: realCredentialUsageWhere(id), select: { id: true, name: true } });
    const settings = await getSettings();
    const deps: Dependency[] = [];
    if (settings.ovhCredentialId === id) {
      deps.push({ kind: 'ACME hub', count: 1, items: [{ name: 'Settings → ACME emission credential' }], hint: 'Select another emission credential in Settings → ACME first; deleting this one would stop every certificate issuance and renewal.' });
    }
    if (domains.length > 0) {
      deps.push({ kind: 'domains using it for DynHost (OVH_API)', count: domains.length, items: domains, hint: 'Switch their DynHost to another mode or pick another credential in each domain\'s DynHost tab first.' });
    }
    if (deps.length > 0) {
      const name = (await prisma.ovhCredential.findUnique({ where: { id }, select: { name: true } }))?.name ?? id;
      return dependencyConflict(res, `credential "${name}"`, deps);
    }

    const credential = await prisma.ovhCredential.delete({
      where: { id }
    });

    await logAudit({
      action: AuditAction.DELETE,
      category: AuditCategory.OVH,
      resourceType: 'OvhCredential',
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

// Test OVH connection
router.post('/credentials/:id/test', requirePermission('ovh:write'), async (req, res) => {
  try {
    const { id } = req.params;

    const credential = await prisma.ovhCredential.findUnique({
      where: { id }
    });

    if (!credential) {
      return res.status(404).json({ error: 'Credential not found' });
    }

    const result = await ovhService.testConnection(credential);

    // Update last used
    await prisma.ovhCredential.update({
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

// List domains from OVH
router.get('/credentials/:id/domains', async (req, res) => {
  try {
    const { id } = req.params;

    const credential = await prisma.ovhCredential.findUnique({
      where: { id }
    });

    if (!credential) {
      return res.status(404).json({ error: 'Credential not found' });
    }

    const domains = await ovhService.listDomains(credential);

    await prisma.ovhCredential.update({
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
