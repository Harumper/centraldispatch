// SPDX-License-Identifier: AGPL-3.0-or-later
import { Router } from 'express';
import { Prisma } from '@prisma/client';
import prisma from '../config/database.js';
import dnsService from '../services/dnsService.js';
import { logAudit, AuditAction } from '../utils/audit.js';
import { requirePermission } from '../middleware/roleAuth.js';
import { validateBody } from '../middleware/validateBody.js';
import { refreshSettings } from '../services/appSettingsService.js';
import { pinWildcardForLocalZone } from '../services/acme/certMode.js';
import traefikService from '../services/traefikService.js';
import {
  CreateZoneSchema, AddDnsRecordSchema, DeleteDnsRecordSchema, SetupLocalDomainSchema, SetForwardersSchema,
} from '../schemas/dns.js';

const router = Router();

// Get DNS server status
router.get('/status', async (req, res) => {
  try {
    const status = await dnsService.getStatus();
    res.json(status);
  } catch (error) {
    console.error('Error getting DNS status:', error);
    res.status(500).json({ error: 'Failed to get DNS status' });
  }
});

// List all DNS zones
router.get('/zones', async (req, res) => {
  try {
    const zones = await dnsService.listZones();
    res.json(zones);
  } catch (error) {
    console.error('Error listing zones:', error);
    res.status(500).json({ error: 'Failed to list DNS zones' });
  }
});

// Create a new DNS zone
router.post('/zones', requirePermission('dns:write'), validateBody(CreateZoneSchema), async (req, res) => {
  try {
    const { zone } = req.body;
    if (!zone) {
      return res.status(400).json({ error: 'Zone name is required' });
    }
    const result = await dnsService.createZone(zone);
    await logAudit({
      action: AuditAction.CREATE,
      category: 'DNS',
      resourceType: 'Zone',
      resourceId: zone,
      resourceName: zone,
      newState: { zone },
      userId: req.session?.user?.id
    });
    res.json(result);
  } catch (error) {
    console.error('Error creating zone:', error);
    res.status(500).json({ error: (error as Error).message || 'Failed to create DNS zone' });
  }
});

// Delete a DNS zone
router.delete('/zones/:zone', requirePermission('dns:delete'), async (req, res) => {
  try {
    const { zone } = req.params;
    await dnsService.deleteZone(zone);
    await logAudit({
      action: AuditAction.DELETE,
      category: 'DNS',
      resourceType: 'Zone',
      resourceId: zone,
      resourceName: zone,
      userId: req.session?.user?.id
    });
    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting zone:', error);
    res.status(500).json({ error: (error as Error).message || 'Failed to delete DNS zone' });
  }
});

// Get records for a zone
router.get('/zones/:zone/records', async (req, res) => {
  try {
    const { zone } = req.params;
    const { subdomain, all } = req.query;
    const records = all === 'true'
      ? await dnsService.getAllRecords(zone)
      : await dnsService.getRecords(zone, (subdomain as string | undefined) || '@');
    res.json(records);
  } catch (error) {
    console.error('Error getting records:', error);
    res.status(500).json({ error: 'Failed to get DNS records' });
  }
});

// Add a DNS record
router.post('/zones/:zone/records', requirePermission('dns:write'), validateBody(AddDnsRecordSchema), async (req, res) => {
  try {
    const { zone } = req.params;
    const { subdomain, type, value, ttl, priority } = req.body;
    if (!type || !value) {
      return res.status(400).json({ error: 'Type and value are required' });
    }
    const result = await dnsService.addRecord(zone, {
      subdomain: subdomain || '@',
      type,
      value,
      ttl: ttl || 3600,
      priority
    });
    await logAudit({
      action: AuditAction.CREATE,
      category: 'DNS',
      resourceType: 'Record',
      resourceId: zone + ':' + (subdomain || '@') + ':' + type,
      resourceName: (subdomain || '@') + '.' + zone,
      newState: { zone, subdomain, type, value, ttl },
      userId: req.session?.user?.id
    });
    res.json(result);
  } catch (error) {
    console.error('Error adding record:', error);
    res.status(500).json({ error: (error as Error).message || 'Failed to add DNS record' });
  }
});

// Delete a DNS record
router.delete('/zones/:zone/records', requirePermission('dns:delete'), validateBody(DeleteDnsRecordSchema), async (req, res) => {
  try {
    const { zone } = req.params;
    const { subdomain, type, value } = req.body;
    if (!type) {
      return res.status(400).json({ error: 'Type is required' });
    }
    await dnsService.deleteRecord(zone, {
      subdomain: subdomain || '@',
      type,
      value
    });
    await logAudit({
      action: AuditAction.DELETE,
      category: 'DNS',
      resourceType: 'Record',
      resourceId: zone + ':' + (subdomain || '@') + ':' + type,
      resourceName: (subdomain || '@') + '.' + zone,
      userId: req.session?.user?.id
    });
    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting record:', error);
    res.status(500).json({ error: (error as Error).message || 'Failed to delete DNS record' });
  }
});

/**
 * Split-DNS S3: a zone appearing/disappearing toggles the lan-only middleware of
 * that domain's routers → regenerate its instance. Best effort, never fails the DNS action.
 */
async function reapplyDomainInstance(domainName: string): Promise<void> {
  try {
    const domain = await prisma.domain.findUnique({ where: { name: domainName }, select: { traefikId: true } });
    if (domain?.traefikId) await traefikService.autoApplyConfig(domain.traefikId);
  } catch (error) {
    console.warn(`[DNS] Re-apply after local zone change of ${domainName} failed:`, (error as Error).message);
  }
}

// Setup a local domain (create zone + A record + wildcard).
// Accepts ANY domain — split-DNS scenarios commonly use public domains
// (e.g. lab.example.com) resolved internally to LAN IPs.
router.post('/local/setup', requirePermission('dns:write'), validateBody(SetupLocalDomainSchema), async (req, res) => {
  try {
    const { domain, serverIp } = req.body;
    if (!domain) {
      return res.status(400).json({ error: 'Domain is required' });
    }
    const result = await dnsService.setupLocalDomain(domain, serverIp);
    // Lot A1: an internally-resolved domain cannot do HTTP-01 — pin DNS_WILDCARD.
    await pinWildcardForLocalZone(domain).catch(err => console.warn('[DNS] certMode pin failed:', (err as Error).message));
    await reapplyDomainInstance(domain);
    await logAudit({
      action: AuditAction.CREATE,
      category: 'DNS',
      resourceType: 'LocalDomain',
      resourceId: domain,
      resourceName: domain,
      newState: result as unknown as Prisma.InputJsonValue,
      userId: req.session?.user?.id
    });
    res.json(result);
  } catch (error) {
    console.error('Error setting up local domain:', error);
    res.status(500).json({ error: (error as Error).message || 'Failed to setup local domain' });
  }
});

// Remove a local domain setup
router.delete('/local/:domain', requirePermission('dns:delete'), async (req, res) => {
  try {
    const domain = req.params.domain;
    const result = await dnsService.removeLocalDomain(domain);
    await reapplyDomainInstance(domain);
    await logAudit({
      action: AuditAction.DELETE,
      category: 'DNS',
      resourceType: 'LocalDomain',
      resourceId: domain,
      resourceName: domain,
      userId: req.session?.user?.id
    });
    res.json(result);
  } catch (error) {
    console.error('Error removing local domain:', error);
    res.status(500).json({ error: (error as Error).message || 'Failed to remove local domain' });
  }
});

// Check whether a zone for this domain exists in the internal DNS.
router.get('/local/check/:domain', async (req, res) => {
  try {
    const domain = req.params.domain.toLowerCase();
    const zones = await dnsService.listZones();
    const exists = zones.some(z => (z.name as string | undefined)?.toLowerCase() === domain);
    res.json({
      domain,
      exists,
      isLocalSuffix: dnsService.isLocalDomain(domain),
    });
  } catch (error) {
    console.error('Error checking local domain:', error);
    res.status(500).json({ error: 'Failed to check domain' });
  }
});

// Get DNS settings
router.get('/settings', async (req, res) => {
  try {
    const settings = await dnsService.getSettings();
    res.json(settings);
  } catch (error) {
    console.error('Error getting DNS settings:', error);
    res.status(500).json({ error: 'Failed to get DNS settings' });
  }
});

// Update forwarders — AppSettings is the single source of truth: the row is
// written here and forwardersSync pushes it to Technitium (boot + every change).
// Pushing straight to Technitium, as before, was silently reverted by that
// same sync on the next reboot or settings change.
router.put('/settings/forwarders', requirePermission('dns:write'), validateBody(SetForwardersSchema), async (req, res) => {
  try {
    const { forwarders } = req.body as { forwarders: string[] };
    await prisma.appSettings.upsert({
      where: { id: 'default' },
      update: { dnsForwarders: forwarders },
      create: { id: 'default', dnsForwarders: forwarders },
    });
    const settings = await refreshSettings(); // notifies forwardersSync → Technitium
    res.json({ success: true, forwarders: settings.dnsForwarders });
  } catch (error) {
    console.error('Error updating forwarders:', error);
    res.status(500).json({ error: 'Failed to update forwarders' });
  }
});

export default router;
