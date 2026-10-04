// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * FEAT-CUSTOMCFG routes (ADMIN only), extracted from instanceActions (Q1):
 * same paths, same guards, same behaviour.
 */
import { Router } from 'express';
import prisma from '../../config/database.js';
import traefikService from '../../services/traefikService.js';
import { requirePermission } from '../../middleware/roleAuth.js';
import { validateBody } from '../../middleware/validateBody.js';
import { UpdateCustomConfigSchema } from '../../schemas/traefikInstance.js';
import { validateCustomDynamicConfig } from '../../utils/customConfigValidator.js';
import { detectCustomConfigCollisions } from '../../utils/customConfigCollisions.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';

const router = Router();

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

export default router;
