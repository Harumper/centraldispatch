// SPDX-License-Identifier: AGPL-3.0-or-later
import { Router } from 'express';
import prisma from '../../config/database.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';
import traefikService from '../../services/traefikService.js';
import validationService from '../../services/validationService.js';
import { startUpdateJob } from '../../services/containerUpdateService.js';
import { requirePermission } from '../../middleware/roleAuth.js';
import { parsePortInUse, portInUseBody } from '../../services/traefik/portBindings.js';
import { hostPortPrecheck } from '../../services/traefik/hostPorts.js';

const router = Router();

// Generate config for instance
router.post('/instances/:id/generate-config', requirePermission('traefik:write'), async (req, res) => {
  try {
    const { id } = req.params;
    const config = await traefikService.generateConfig(id);
    res.json(config);
  } catch (error) {
    console.error('Error generating config:', error);
    res.status(500).json({ error: 'Failed to generate config' });
  }
});

// Deploy instance (create/start Docker container)
router.post('/instances/:id/deploy', requirePermission('traefik:deploy'), async (req, res) => {
  try {
    const { id } = req.params;

    // Check if ACME email is configured before deploying with Let's Encrypt
    const instance = await prisma.traefikInstance.findUnique({
      where: { id },
      include: {
        config: true,
        entryPoints: true,
        domains: { include: { routes: true } }
      }
    });

    if (!instance) {
      return res.status(404).json({ error: 'Instance not found' });
    }

    // Check if this instance needs ACME (Let's Encrypt)
    const needsAcme = instance.role === 'MASTER' ||
      instance.entryPoints?.some(ep => ep.routingMode === 'HTTPS' && ep.certResolver === 'letsencrypt') ||
      instance.domains?.some(d => d.certificateType === 'LETSENCRYPT');

    if (needsAcme) {
      // Check instance-level email first, then global settings
      const instanceEmail = instance.config?.acmeEmail;
      const globalSettings = await prisma.appSettings.findUnique({ where: { id: 'default' } });
      const globalEmail = globalSettings?.acmeEmail;

      const acmeEmail = instanceEmail || globalEmail;

      if (!acmeEmail) {
        return res.status(400).json({
          error: 'ACME email is required for Let\'s Encrypt certificates',
          details: 'Please configure an email address in Settings > ACME Configuration before deploying.',
          code: 'ACME_EMAIL_REQUIRED'
        });
      }

      if (acmeEmail.endsWith('@example.com')) {
        return res.status(400).json({
          error: 'Invalid ACME email address',
          details: 'Please use a real email address, not @example.com',
          code: 'ACME_EMAIL_INVALID'
        });
      }
    }

    // Pre-deployment validation (check for conflicts and issues)
    const { skipValidation } = req.query;
    if (skipValidation !== 'true') {
      const validation = await validationService.validateBeforeDeployment(id);

      if (!validation.valid) {
        return res.status(400).json({
          error: 'Pre-deployment validation failed',
          code: 'VALIDATION_FAILED',
          validation: {
            errors: validation.errors,
            warnings: validation.warnings,
            conflicts: validation.conflicts,
            issues: validation.issues
          },
          hint: 'Add ?skipValidation=true to bypass validation (not recommended)'
        });
      }

      // Log warnings but continue deployment
      if (validation.warnings.length > 0) {
        console.log(`[Deploy] Warnings for instance ${id}:`, validation.warnings);
      }
    }

    // Before trying the bind: a port held by ANY running container (ours or foreign) → readable 409.
    const hostConflict = await hostPortPrecheck(instance);
    if (hostConflict) return res.status(409).json(hostConflict);

    const result = await traefikService.deployInstance(id);

    await prisma.traefikInstance.update({
      where: { id },
      data: { status: 'RUNNING' }
    });

    await logAudit({
      action: AuditAction.DEPLOY,
      category: AuditCategory.TRAEFIK,
      resourceType: 'TraefikInstance',
      resourceId: id,
      message: 'Instance deployed',
      userId: req.session?.user?.id
    });

    res.json(result);
  } catch (error) {
    console.error('Error deploying instance:', error);
    // A host port already taken is the user's to fix: say which one, instead of a bare 500.
    const portInUse = parsePortInUse((error as Error)?.message ?? '');
    if (portInUse) return res.status(409).json(portInUseBody(portInUse));
    res.status(500).json({ error: 'Failed to deploy instance' });
  }
});

// Stop instance
router.post('/instances/:id/stop', requirePermission('traefik:deploy'), async (req, res) => {
  try {
    const { id } = req.params;
    await traefikService.stopInstance(id);

    await prisma.traefikInstance.update({
      where: { id },
      data: { status: 'STOPPED' }
    });

    await logAudit({
      action: AuditAction.STOP,
      category: AuditCategory.TRAEFIK,
      resourceType: 'TraefikInstance',
      resourceId: id,
      userId: req.session?.user?.id
    });

    res.json({ success: true });
  } catch (error) {
    console.error('Error stopping instance:', error);
    res.status(500).json({ error: 'Failed to stop instance' });
  }
});

// Start instance
router.post('/instances/:id/start', requirePermission('traefik:deploy'), async (req, res) => {
  try {
    const { id } = req.params;
    await traefikService.startInstance(id);

    await prisma.traefikInstance.update({
      where: { id },
      data: { status: 'RUNNING' }
    });

    await logAudit({
      action: AuditAction.START,
      category: AuditCategory.TRAEFIK,
      resourceType: 'TraefikInstance',
      resourceId: id,
      userId: req.session?.user?.id
    });

    res.json({ success: true });
  } catch (error) {
    console.error('Error starting instance:', error);
    res.status(500).json({ error: 'Failed to start instance' });
  }
});

// Update instance (pull latest image, recreate container) — non-blocking
/**
 * B4: recreate the container with the SAME image and the current configuration, so a
 * static-config change (traefik.yml, injected ACME credential) is applied. Unlike
 * /update there is no pull and no "already up to date" refusal. Async job (202 + jobId),
 * same progress stream as updates.
 */
router.post('/instances/:id/recreate', requirePermission('traefik:deploy'), async (req, res) => {
  try {
    const { id } = req.params;
    const instance = await prisma.traefikInstance.findUnique({ where: { id } });
    if (!instance) {
      return res.status(404).json({ error: 'Instance not found' });
    }
    const result = startUpdateJob(id, instance.name, 'recreate');
    await logAudit({
      action: AuditAction.UPDATE,
      category: AuditCategory.TRAEFIK,
      resourceType: 'TraefikInstance',
      resourceId: id,
      message: 'Instance recreate started (same image, current static config)',
      userId: req.session?.user?.id
    });
    res.status(202).json(result);
  } catch (error) {
    console.error('Error starting recreate:', error);
    res.status(500).json({ error: (error as Error).message || 'Failed to start recreate' });
  }
});

router.post('/instances/:id/update', requirePermission('traefik:deploy'), async (req, res) => {
  try {
    const { id } = req.params;
    const instance = await prisma.traefikInstance.findUnique({ where: { id } });
    if (!instance) {
      return res.status(404).json({ error: 'Instance not found' });
    }

    const result = startUpdateJob(id, instance.name);

    await logAudit({
      action: AuditAction.UPDATE,
      category: AuditCategory.TRAEFIK,
      resourceType: 'TraefikInstance',
      resourceId: id,
      message: 'Instance update started (async)',
      userId: req.session?.user?.id
    });

    res.status(202).json(result);
  } catch (error) {
    console.error('Error starting update:', error);
    res.status(500).json({ error: (error as Error).message || 'Failed to start update' });
  }
});

// Get Traefik version for an instance
router.get('/instances/:id/version', async (req, res) => {
  try {
    const { id } = req.params;
    const versionInfo = await traefikService.getTraefikVersion(id);
    res.json(versionInfo);
  } catch (error) {
    console.error('Error getting version:', error);
    res.status(500).json({ error: 'Failed to get version info' });
  }
});

// Get container logs (static)
router.get('/instances/:id/logs', async (req, res) => {
  try {
    const { id } = req.params;
    const { tail = '100' } = req.query;
    const logs = await traefikService.getContainerLogs(id, { tail: parseInt(String(tail)) });
    res.json(logs);
  } catch (error) {
    console.error('Error getting logs:', error);
    res.status(500).json({ error: (error as Error).message || 'Failed to get logs' });
  }
});

// Stream container logs (SSE)
router.get('/instances/:id/logs/stream', async (req, res) => {
  const { id } = req.params;

  // Set SSE headers
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no'); // Disable nginx buffering

  // Send initial connection message
  res.write(`data: ${JSON.stringify({ type: 'connected', message: 'Log stream connected' })}\n\n`);

  let stopStream = null;

  try {
    stopStream = await traefikService.streamContainerLogs(
      id,
      // onData
      (logEntry) => {
        res.write(`data: ${JSON.stringify(logEntry)}\n\n`);
      },
      // onError
      (error) => {
        res.write(`data: ${JSON.stringify({ type: 'error', message: error.message })}\n\n`);
      },
      // onEnd
      () => {
        res.write(`data: ${JSON.stringify({ type: 'end', message: 'Stream ended' })}\n\n`);
        res.end();
      }
    );
  } catch (error) {
    res.write(`data: ${JSON.stringify({ type: 'error', message: (error as Error).message })}\n\n`);
    res.end();
    return;
  }

  // Handle client disconnect
  req.on('close', () => {
    if (stopStream) {
      stopStream();
    }
  });
});

export default router;
