// SPDX-License-Identifier: AGPL-3.0-or-later
import { Router } from 'express';
import prisma from '../../config/database.js';
import traefikService from '../../services/traefikService.js';
import { requirePermission } from '../../middleware/roleAuth.js';
import { validateBody } from '../../middleware/validateBody.js';
import {
  UpdateInstancePositionSchema,
  UpdateInstanceAcmeEmailSchema,
  UpdateInstanceParentSchema,
} from '../../schemas/misc.js';
import { UpdateCustomConfigSchema, UpdateExternalNetworksSchema, UpdateInstanceAutoUpdateSchema } from '../../schemas/traefikInstance.js';
import { validateCustomDynamicConfig } from '../../utils/customConfigValidator.js';
import { detectCustomConfigCollisions } from '../../utils/customConfigCollisions.js';
import { preflightInstanceTopology, preflightRemoveFlatNetwork } from '../../services/traefik/networkPreflight.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';

const router = Router();

// Update instance position (for drag & drop)
router.patch('/instances/:id/position', requirePermission('traefik:write'), validateBody(UpdateInstancePositionSchema), async (req, res) => {
  try {
    const { id } = req.params;
    const { positionX, positionY } = req.body;

    const instance = await prisma.traefikInstance.update({
      where: { id },
      data: { positionX, positionY }
    });

    res.json(instance);
  } catch (error) {
    console.error('Error updating position:', error);
    res.status(500).json({ error: 'Failed to update position' });
  }
});

// Update ACME email for certificate resolver
router.patch('/instances/:id/acme-email', requirePermission('traefik:write'), validateBody(UpdateInstanceAcmeEmailSchema), async (req, res) => {
  try {
    const { id } = req.params;
    const { email } = req.body;

    if (!email || !email.includes('@') || email.includes('example.com')) {
      return res.status(400).json({ error: 'Valid email required (not example.com)' });
    }

    // Update or create TraefikConfig
    await prisma.traefikConfig.upsert({
      where: { instanceId: id },
      update: { acmeEmail: email },
      create: {
        instanceId: id,
        acmeEmail: email
      }
    });

    // Mark instance as dirty to regenerate config
    await prisma.traefikInstance.update({
      where: { id },
      data: { configDirty: true }
    });

    res.json({ success: true, acmeEmail: email });
  } catch (error) {
    console.error('Error updating ACME email:', error);
    res.status(500).json({ error: 'Failed to update ACME email' });
  }
});

// Toggle per-instance auto-update opt-in
router.patch('/instances/:id/auto-update', requirePermission('traefik:write'), validateBody(UpdateInstanceAutoUpdateSchema), async (req, res) => {
  try {
    const { id } = req.params;
    const { autoUpdate } = req.body;

    const instance = await prisma.traefikInstance.update({
      where: { id },
      data: { autoUpdate },
      select: { id: true, name: true, autoUpdate: true }
    });

    res.json(instance);
  } catch (error) {
    console.error('Error updating auto-update flag:', error);
    res.status(500).json({ error: 'Failed to update auto-update flag' });
  }
});

// Set parent instance (for hierarchy connections)
router.patch('/instances/:id/parent', requirePermission('traefik:write'), validateBody(UpdateInstanceParentSchema), async (req, res) => {
  try {
    const { id } = req.params;
    const { parentId } = req.body;

    // Prevent self-reference
    if (id === parentId) {
      return res.status(400).json({ error: 'Instance cannot be its own parent' });
    }

    // Get current instance to find old parent BEFORE update
    const currentInstance = await prisma.traefikInstance.findUnique({
      where: { id },
      select: { parentId: true }
    });
    const oldParentId = currentInstance?.parentId;

    // Verify parent exists and validate role (Bug #9)
    if (parentId) {
      const parent = await prisma.traefikInstance.findUnique({
        where: { id: parentId }
      });
      if (!parent) {
        return res.status(404).json({ error: 'Parent instance not found' });
      }
      // Parent must be MASTER role to route to children
      if (parent.role !== 'MASTER') {
        return res.status(400).json({
          error: 'Parent instance must have MASTER role. Only a Master can route traffic to child dispatchers.'
        });
      }
    }

    const instance = await prisma.traefikInstance.update({
      where: { id },
      data: {
        parentId: parentId || null,
        configDirty: true  // Mark as dirty when hierarchy changes
      },
      include: {
        parent: true,
        children: true,
        domains: true
      }
    });

    // Auto-apply config for the child instance
    traefikService.autoApplyConfig(id).catch(err => {
      console.error('[Parent Change] Auto-apply child failed:', err);
    });

    // Auto-apply config for new parent if it exists
    if (parentId) {
      traefikService.autoApplyConfig(parentId).catch(err => {
        console.error('[Parent Change] Auto-apply new parent failed:', err);
      });
    }

    // Also update old parent if there was one and it's different from new parent
    if (oldParentId && oldParentId !== parentId) {
      traefikService.autoApplyConfig(oldParentId).catch(err => {
        console.error('[Parent Change] Auto-apply old parent failed:', err);
      });
    }

    res.json(instance);
  } catch (error) {
    console.error('Error setting parent:', error);
    res.status(500).json({ error: 'Failed to set parent' });
  }
});

// FEAT-CUSTOMCFG: raw Traefik dynamic-config escape hatch (Master only).
// Gated by traefik:admin (ADMIN only) — raw YAML can route/expose anything on the
// shared Master, so it is an admin-grade injection surface. NOT exposed via the
// general PUT (traefik:write), which uses a strict schema without customConfig.
router.patch('/instances/:id/custom-config', requirePermission('traefik:admin'), validateBody(UpdateCustomConfigSchema), async (req, res) => {
  try {
    const { id } = req.params;
    const { customConfig } = req.body as { customConfig: string | null };

    const instance = await prisma.traefikInstance.findUnique({ where: { id } });
    if (!instance) {
      return res.status(404).json({ error: 'Instance not found' });
    }
    if (instance.role !== 'MASTER') {
      return res.status(400).json({ error: 'Custom config is only supported on a MASTER instance' });
    }

    const raw = (customConfig || '').trim();
    let customDoc: Record<string, unknown> | null = null;
    if (raw) {
      const check = validateCustomDynamicConfig(raw);
      if (!check.ok) {
        return res.status(400).json({ error: `Invalid custom config: ${check.error}`, code: 'CUSTOM_CONFIG_INVALID' });
      }
      customDoc = check.doc;
    }

    await prisma.traefikInstance.update({ where: { id }, data: { customConfig: raw || null } });

    // Regenerate config so custom.yml is written; Traefik hot-reloads via the
    // directory watch (no container recreation needed for a config change).
    const { dynamicConfig } = await traefikService.generateConfig(id);

    // NON-BLOCKING: an override of a generated entry is a legitimate, deliberate
    // mechanism — surface it as a warning (never an error) so it is visible.
    // Same detector as the dry-run endpoint (single source of truth).
    const warnings = customDoc
      ? detectCustomConfigCollisions(customDoc, dynamicConfig as unknown as Record<string, unknown>)
      : [];

    await logAudit({
      action: AuditAction.UPDATE,
      category: AuditCategory.TRAEFIK,
      resourceType: 'TraefikInstance',
      resourceId: id,
      resourceName: instance.name,
      message: warnings.length > 0
        ? `Custom dynamic config updated (overrides ${warnings.length} generated ${warnings.length > 1 ? 'entries' : 'entry'})`
        : 'Custom dynamic config updated',
      userId: req.session?.user?.id
    });

    res.json({ success: true, warnings });
  } catch (error) {
    console.error('Error updating custom config:', error);
    res.status(500).json({ error: (error as Error).message || 'Failed to update custom config' });
  }
});

// FEAT-CUSTOMCFG: DRY-RUN validation for the editor. Validates SHAPE and reports
// (non-blocking) which entries would OVERRIDE the generated config, WITHOUT
// persisting or writing anything. Powers the live warning banner in the UI. Uses
// the SAME detector as the apply path (single source of truth). Always 200: a
// shape error is returned as { ok: false } advisory, not a 4xx.
router.post('/instances/:id/custom-config/validate', requirePermission('traefik:admin'), validateBody(UpdateCustomConfigSchema), async (req, res) => {
  try {
    const { id } = req.params;
    const { customConfig } = req.body as { customConfig: string | null };

    const instance = await prisma.traefikInstance.findUnique({ where: { id }, select: { role: true } });
    if (!instance) {
      return res.status(404).json({ error: 'Instance not found' });
    }
    if (instance.role !== 'MASTER') {
      return res.status(400).json({ error: 'Custom config is only supported on a MASTER instance' });
    }

    const raw = (customConfig || '').trim();
    if (!raw) {
      return res.json({ ok: true, warnings: [] });
    }

    const check = validateCustomDynamicConfig(raw);
    if (!check.ok) {
      return res.json({ ok: false, error: check.error, warnings: [] });
    }

    // Compare against the last generated config on record (what is on disk as
    // generated.yml). The authoritative check still runs at apply time.
    const cfg = await prisma.traefikConfig.findUnique({ where: { instanceId: id }, select: { dynamicConfig: true } });
    const generated = (cfg?.dynamicConfig ?? null) as Record<string, unknown> | null;
    const warnings = detectCustomConfigCollisions(check.doc, generated);
    res.json({ ok: true, warnings });
  } catch (error) {
    console.error('Error validating custom config:', error);
    res.status(500).json({ error: (error as Error).message || 'Failed to validate custom config' });
  }
});

// A2/NETWORK: declare the external Docker networks a Master joins (cd-ext-*),
// e.g. ["cd-ext-netbird"]. ADMIN-only (traefik:admin). Persisted only — it takes
// effect on the instance's next (re)create, when the generator attaches the
// networks (Stage 2 wiring). Master-only; cd-ext-* names are enforced by the schema.
router.patch('/instances/:id/external-networks', requirePermission('traefik:admin'), validateBody(UpdateExternalNetworksSchema), async (req, res) => {
  try {
    const { id } = req.params;
    const { externalNetworks } = req.body as { externalNetworks: string[] };

    const instance = await prisma.traefikInstance.findUnique({ where: { id } });
    if (!instance) {
      return res.status(404).json({ error: 'Instance not found' });
    }
    if (instance.role !== 'MASTER') {
      return res.status(400).json({ error: 'External networks are only supported on a MASTER instance' });
    }

    await prisma.traefikInstance.update({ where: { id }, data: { externalNetworks } });

    await logAudit({
      action: AuditAction.UPDATE,
      category: AuditCategory.TRAEFIK,
      resourceType: 'TraefikInstance',
      resourceId: id,
      resourceName: instance.name,
      message: `External networks set: ${externalNetworks.join(', ') || '(none)'}`,
      userId: req.session?.user?.id
    });

    res.json({ success: true, externalNetworks });
  } catch (error) {
    console.error('Error updating external networks:', error);
    res.status(500).json({ error: (error as Error).message || 'Failed to update external networks' });
  }
});

// A2-PREFLIGHT: read-only DRY-RUN network diagnostic for one instance. Returns the
// safe `applied` set the generator would attach + any blockers (with fixes). No
// action is taken. Run this BEFORE any migration to see what would happen.
router.get('/instances/:id/preflight', requirePermission('traefik:write'), async (req, res) => {
  try {
    const result = await preflightInstanceTopology(req.params.id);
    res.json(result);
  } catch (error) {
    console.error('Error running network preflight:', error);
    res.status(500).json({ error: (error as Error).message || 'Failed to run preflight' });
  }
});

// A2-PREFLIGHT: read-only check whether traefik_network can be safely removed
// (lists every container still attached). No action is taken.
router.get('/preflight/flat-network', requirePermission('traefik:write'), async (_req, res) => {
  try {
    res.json(await preflightRemoveFlatNetwork());
  } catch (error) {
    console.error('Error running flat-network preflight:', error);
    res.status(500).json({ error: (error as Error).message || 'Failed to run flat-network preflight' });
  }
});

export default router;
