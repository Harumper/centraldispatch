import { Router } from 'express';
import yaml from 'js-yaml';
import prisma from '../config/database.js';
import { logAudit, AuditAction, AuditCategory } from '../utils/audit.js';
import traefikService from '../services/traefikService.js';
import wafService from '../services/wafService.js';
import validationService from '../services/validationService.js';

const router = Router();

// Get all Traefik instances
router.get('/instances', async (req, res) => {
  try {
    const instances = await prisma.traefikInstance.findMany({
      include: {
        domains: true,
        children: true,
        config: true,
        entryPoints: true
      },
      orderBy: { createdAt: 'desc' }
    });
    res.json(instances);
  } catch (error) {
    console.error('Error fetching instances:', error);
    res.status(500).json({ error: 'Failed to fetch instances' });
  }
});

// Get instance by ID
router.get('/instances/:id', async (req, res) => {
  try {
    const instance = await prisma.traefikInstance.findUnique({
      where: { id: req.params.id },
      include: {
        domains: {
          include: { routes: true }
        },
        children: true,
        parent: true,
        config: true,
        entryPoints: {
          orderBy: { port: 'asc' }
        }
      }
    });

    if (!instance) {
      return res.status(404).json({ error: 'Instance not found' });
    }

    res.json(instance);
  } catch (error) {
    console.error('Error fetching instance:', error);
    res.status(500).json({ error: 'Failed to fetch instance' });
  }
});

// Create new Traefik instance
router.post('/instances', async (req, res) => {
  try {
    const {
      name,
      description,
      role,
      parentId,
      httpPort,
      httpsPort,
      dashboardPort,
      positionX,
      positionY,
      dockerEnabled,
      dockerNetwork,
      dockerExposedByDefault,
      // WAF Container settings
      wafEnabled,
      wafMode,
      wafLevel
    } = req.body;

    // Validate port ranges (Bug #6)
    const validatePort = (port, portName) => {
      if (port !== undefined && port !== null && port !== '') {
        const portNum = parseInt(port);
        if (isNaN(portNum) || portNum < 1 || portNum > 65535) {
          throw new Error(`${portName} must be between 1 and 65535`);
        }
      }
    };
    validatePort(httpPort, 'HTTP port');
    validatePort(httpsPort, 'HTTPS port');
    validatePort(dashboardPort, 'Dashboard port');

    // Validate parent if provided (Bug #9)
    if (parentId) {
      const parent = await prisma.traefikInstance.findUnique({
        where: { id: parentId }
      });
      if (!parent) {
        return res.status(404).json({ error: 'Parent instance not found' });
      }
      if (parent.role !== 'MASTER') {
        return res.status(400).json({
          error: 'Parent instance must have MASTER role. Only a Master can route to child dispatchers.'
        });
      }
    }

    // Generate container name
    const containerName = `traefik-${name.toLowerCase().replace(/[^a-z0-9]/g, '-')}`;

    const instance = await prisma.traefikInstance.create({
      data: {
        name,
        description,
        role: role || 'DISPATCHER',
        parentId,
        containerName,
        httpPort: httpPort || 80,
        httpsPort: httpsPort || 443,
        dashboardPort,
        positionX: positionX || 0,
        positionY: positionY || 0,
        dockerEnabled: dockerEnabled || false,
        dockerNetwork: dockerNetwork || null,
        dockerExposedByDefault: dockerExposedByDefault || false,
        // WAF Container settings (for Dispatchers)
        wafEnabled: wafEnabled || false,
        wafMode: wafMode || 'BLOCK',
        wafLevel: wafLevel || 'MEDIUM',
        config: {
          create: {
            staticConfig: {},
            dynamicConfig: {},
            entrypoints: [
              { name: 'web', address: ':80' },
              { name: 'websecure', address: ':443' }
            ]
          }
        }
      },
      include: { config: true }
    });

    await logAudit({
      action: AuditAction.CREATE,
      category: AuditCategory.TRAEFIK,
      resourceType: 'TraefikInstance',
      resourceId: instance.id,
      resourceName: instance.name,
      newState: instance,
      userId: req.session?.user?.id,
      userEmail: req.session?.user?.email
    });

    // If this dispatcher has a parent, auto-apply parent's config
    // so the Master knows about the new child dispatcher
    if (parentId) {
      traefikService.autoApplyConfig(parentId).catch(err => {
        console.error('[Instance Create] Auto-apply parent failed:', err);
      });
    }

    res.status(201).json(instance);
  } catch (error) {
    console.error('Error creating instance:', error);
    res.status(500).json({ error: 'Failed to create instance' });
  }
});

// Update instance
router.put('/instances/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const updates = req.body;

    const previous = await prisma.traefikInstance.findUnique({
      where: { id },
      include: { children: true }
    });

    if (!previous) {
      return res.status(404).json({ error: 'Instance not found' });
    }

    // Validate port ranges if being updated (Bug #6)
    const validatePort = (port, portName) => {
      if (port !== undefined && port !== null && port !== '') {
        const portNum = parseInt(port);
        if (isNaN(portNum) || portNum < 1 || portNum > 65535) {
          throw new Error(`${portName} must be between 1 and 65535`);
        }
      }
    };
    if (updates.httpPort) validatePort(updates.httpPort, 'HTTP port');
    if (updates.httpsPort) validatePort(updates.httpsPort, 'HTTPS port');
    if (updates.dashboardPort) validatePort(updates.dashboardPort, 'Dashboard port');

    // Validate role change (Bug #3)
    if (updates.role && updates.role !== previous.role) {
      // Cannot change from MASTER to DISPATCHER if has children
      if (previous.role === 'MASTER' && previous.children.length > 0) {
        return res.status(400).json({
          error: 'Cannot change role from MASTER to DISPATCHER: instance has child dispatchers. Remove children first.'
        });
      }
      // Cannot change to MASTER if has parent
      if (updates.role === 'MASTER' && previous.parentId) {
        return res.status(400).json({
          error: 'Cannot change role to MASTER: instance has a parent. A Master cannot have a parent.'
        });
      }
    }

    // Validate parent change (Bug #9)
    if (updates.parentId && updates.parentId !== previous.parentId) {
      const parent = await prisma.traefikInstance.findUnique({
        where: { id: updates.parentId }
      });
      if (!parent) {
        return res.status(404).json({ error: 'Parent instance not found' });
      }
      if (parent.role !== 'MASTER') {
        return res.status(400).json({
          error: 'Parent instance must have MASTER role. Only a Master can route to child dispatchers.'
        });
      }
    }

    const instance = await prisma.traefikInstance.update({
      where: { id },
      data: {
        name: updates.name,
        description: updates.description,
        role: updates.role,
        parentId: updates.parentId,
        httpPort: updates.httpPort,
        httpsPort: updates.httpsPort,
        dashboardPort: updates.dashboardPort,
        positionX: updates.positionX,
        positionY: updates.positionY,
        dockerEnabled: updates.dockerEnabled,
        dockerNetwork: updates.dockerNetwork,
        dockerExposedByDefault: updates.dockerExposedByDefault,
        // WAF Container settings (for Dispatchers)
        wafEnabled: updates.wafEnabled,
        wafMode: updates.wafMode,
        wafLevel: updates.wafLevel
      },
      include: { config: true }
    });

    await logAudit({
      action: AuditAction.UPDATE,
      category: AuditCategory.TRAEFIK,
      resourceType: 'TraefikInstance',
      resourceId: instance.id,
      resourceName: instance.name,
      previousState: previous,
      newState: instance,
      userId: req.session?.user?.id
    });

    // Auto-apply config for this instance
    traefikService.autoApplyConfig(id).catch(err => {
      console.error('[Instance Update] Auto-apply failed:', err);
    });

    // If this instance has a parent, also update parent's config
    // (in case wafEnabled or other routing-related settings changed)
    if (instance.parentId) {
      traefikService.autoApplyConfig(instance.parentId).catch(err => {
        console.error('[Instance Update] Auto-apply parent failed:', err);
      });
    }

    res.json(instance);
  } catch (error) {
    console.error('Error updating instance:', error);
    res.status(500).json({ error: 'Failed to update instance' });
  }
});

// Update instance position (for drag & drop)
router.patch('/instances/:id/position', async (req, res) => {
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
router.patch('/instances/:id/acme-email', async (req, res) => {
  try {
    const { id } = req.params;
    const { email } = req.body;

    if (!email || !email.includes('@') || email.includes('example.com')) {
      return res.status(400).json({ error: 'Valid email required (not example.com)' });
    }

    // Update or create TraefikConfig
    const config = await prisma.traefikConfig.upsert({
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

// Set parent instance (for hierarchy connections)
router.patch('/instances/:id/parent', async (req, res) => {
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

// Delete instance
router.delete('/instances/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const instance = await prisma.traefikInstance.findUnique({
      where: { id },
      include: { domains: true, children: true, parent: true }
    });

    if (!instance) {
      return res.status(404).json({ error: 'Instance not found' });
    }

    // Check if has children
    if (instance.children.length > 0) {
      return res.status(400).json({
        error: 'Cannot delete instance with child instances'
      });
    }

    // Detach domains first
    await prisma.domain.updateMany({
      where: { traefikId: id },
      data: { traefikId: null }
    });

    // Mark parent as dirty if this instance was a child (Bug #12)
    if (instance.parent) {
      await prisma.traefikInstance.update({
        where: { id: instance.parent.id },
        data: { configDirty: true }
      });
    }

    // Delete config and instance
    await prisma.traefikConfig.deleteMany({ where: { instanceId: id } });
    await prisma.traefikInstance.delete({ where: { id } });

    await logAudit({
      action: AuditAction.DELETE,
      category: AuditCategory.TRAEFIK,
      resourceType: 'TraefikInstance',
      resourceId: id,
      resourceName: instance.name,
      previousState: instance,
      userId: req.session?.user?.id
    });

    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting instance:', error);
    res.status(500).json({ error: 'Failed to delete instance' });
  }
});

// Generate config for instance
router.post('/instances/:id/generate-config', async (req, res) => {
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
router.post('/instances/:id/deploy', async (req, res) => {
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
    res.status(500).json({ error: 'Failed to deploy instance' });
  }
});

// Stop instance
router.post('/instances/:id/stop', async (req, res) => {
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
router.post('/instances/:id/start', async (req, res) => {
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

// Update instance (pull latest image, recreate container)
router.post('/instances/:id/update', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await traefikService.updateInstance(id);

    await logAudit({
      action: AuditAction.UPDATE,
      category: AuditCategory.TRAEFIK,
      resourceType: 'TraefikInstance',
      resourceId: id,
      message: 'Instance updated to latest Traefik version',
      userId: req.session?.user?.id
    });

    res.json(result);
  } catch (error) {
    console.error('Error updating instance:', error);
    res.status(500).json({ error: error.message || 'Failed to update instance' });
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
    const { tail = 100 } = req.query;
    const logs = await traefikService.getContainerLogs(id, { tail: parseInt(tail) });
    res.json(logs);
  } catch (error) {
    console.error('Error getting logs:', error);
    res.status(500).json({ error: error.message || 'Failed to get logs' });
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
    res.write(`data: ${JSON.stringify({ type: 'error', message: error.message })}\n\n`);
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

// Get hierarchy (for visualization)
router.get('/hierarchy', async (req, res) => {
  try {
    const instances = await prisma.traefikInstance.findMany({
      include: {
        domains: {
          select: { id: true, name: true, positionX: true, positionY: true }
        },
        children: {
          select: { id: true, name: true }
        },
        entryPoints: true
      }
    });

    // Build tree structure
    const buildTree = (parentId = null) => {
      return instances
        .filter(i => i.parentId === parentId)
        .map(instance => ({
          ...instance,
          children: buildTree(instance.id)
        }));
    };

    const tree = buildTree();
    res.json(tree);
  } catch (error) {
    console.error('Error fetching hierarchy:', error);
    res.status(500).json({ error: 'Failed to fetch hierarchy' });
  }
});

// ===========================================
// Entry Points CRUD
// ===========================================

// Get all entry points for an instance
router.get('/instances/:id/entrypoints', async (req, res) => {
  try {
    const entryPoints = await prisma.entryPoint.findMany({
      where: { traefikId: req.params.id },
      orderBy: { port: 'asc' }
    });
    res.json(entryPoints);
  } catch (error) {
    console.error('Error fetching entry points:', error);
    res.status(500).json({ error: 'Failed to fetch entry points' });
  }
});

// Create entry point
router.post('/instances/:id/entrypoints', async (req, res) => {
  try {
    const { id } = req.params;
    const {
      name,
      port,
      transport,
      routingMode,
      tlsEnabled,
      certResolver,
      proxyProtocol,
      forwardedHeaders,
      description
    } = req.body;

    // Validate required fields
    if (!name || !port) {
      return res.status(400).json({ error: 'Name and port are required' });
    }

    // Validate port range (Bug #6)
    const portNum = parseInt(port);
    if (isNaN(portNum) || portNum < 1 || portNum > 65535) {
      return res.status(400).json({ error: 'Port must be between 1 and 65535' });
    }

    // Check if instance exists
    const instance = await prisma.traefikInstance.findUnique({
      where: { id },
      include: { parent: true }
    });

    if (!instance) {
      return res.status(404).json({ error: 'Instance not found' });
    }

    // Prevent entry points for internal dispatchers (Bug #2 - CRITICAL)
    if (instance.role === 'DISPATCHER' && instance.parentId) {
      return res.status(400).json({
        error: 'Cannot add entry points to a dispatcher with a parent Master. ' +
               'Entry points are managed by the parent Master instance, which handles TLS termination and routing.'
      });
    }

    const entryPoint = await prisma.entryPoint.create({
      data: {
        traefikId: id,
        name,
        port: parseInt(port),
        transport: transport || 'TCP',
        routingMode: routingMode || 'HTTP',
        tlsEnabled: tlsEnabled || false,
        certResolver,
        proxyProtocol: proxyProtocol || false,
        forwardedHeaders: forwardedHeaders !== false,
        description
      }
    });

    await logAudit({
      action: AuditAction.CREATE,
      category: AuditCategory.TRAEFIK,
      resourceType: 'EntryPoint',
      resourceId: entryPoint.id,
      resourceName: `${instance.name}:${name}`,
      newState: entryPoint,
      userId: req.session?.user?.id
    });

    // Auto-apply config
    traefikService.autoApplyConfig(id).catch(err => {
      console.error('[EntryPoint Create] Auto-apply failed:', err);
    });

    res.status(201).json(entryPoint);
  } catch (error) {
    console.error('Error creating entry point:', error);
    if (error.code === 'P2002') {
      res.status(400).json({ error: 'Entry point name or port already exists for this instance' });
    } else {
      res.status(500).json({ error: 'Failed to create entry point' });
    }
  }
});

// Update entry point
router.put('/instances/:id/entrypoints/:epId', async (req, res) => {
  try {
    const { epId } = req.params;
    const updates = req.body;

    const previous = await prisma.entryPoint.findUnique({ where: { id: epId } });

    if (!previous) {
      return res.status(404).json({ error: 'Entry point not found' });
    }

    const entryPoint = await prisma.entryPoint.update({
      where: { id: epId },
      data: {
        name: updates.name,
        port: updates.port ? parseInt(updates.port) : undefined,
        transport: updates.transport,
        routingMode: updates.routingMode,
        tlsEnabled: updates.tlsEnabled,
        certResolver: updates.certResolver,
        proxyProtocol: updates.proxyProtocol,
        forwardedHeaders: updates.forwardedHeaders,
        description: updates.description
      }
    });

    await logAudit({
      action: AuditAction.UPDATE,
      category: AuditCategory.TRAEFIK,
      resourceType: 'EntryPoint',
      resourceId: entryPoint.id,
      resourceName: entryPoint.name,
      previousState: previous,
      newState: entryPoint,
      userId: req.session?.user?.id
    });

    // Auto-apply config
    traefikService.autoApplyConfig(entryPoint.traefikId).catch(err => {
      console.error('[EntryPoint Update] Auto-apply failed:', err);
    });

    res.json(entryPoint);
  } catch (error) {
    console.error('Error updating entry point:', error);
    if (error.code === 'P2002') {
      res.status(400).json({ error: 'Entry point name or port already exists' });
    } else {
      res.status(500).json({ error: 'Failed to update entry point' });
    }
  }
});

// Delete entry point
router.delete('/instances/:id/entrypoints/:epId', async (req, res) => {
  try {
    const { epId } = req.params;

    const entryPoint = await prisma.entryPoint.findUnique({
      where: { id: epId }
    });

    if (!entryPoint) {
      return res.status(404).json({ error: 'Entry point not found' });
    }

    const traefikIdToUpdate = entryPoint.traefikId;

    await prisma.entryPoint.delete({ where: { id: epId } });

    await logAudit({
      action: AuditAction.DELETE,
      category: AuditCategory.TRAEFIK,
      resourceType: 'EntryPoint',
      resourceId: epId,
      resourceName: entryPoint.name,
      previousState: entryPoint,
      userId: req.session?.user?.id
    });

    // Auto-apply config
    traefikService.autoApplyConfig(traefikIdToUpdate).catch(err => {
      console.error('[EntryPoint Delete] Auto-apply failed:', err);
    });

    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting entry point:', error);
    res.status(500).json({ error: 'Failed to delete entry point' });
  }
});

// Bulk create default entry points for an instance
router.post('/instances/:id/entrypoints/defaults', async (req, res) => {
  try {
    const { id } = req.params;

    // Check if instance exists
    const instance = await prisma.traefikInstance.findUnique({
      where: { id },
      include: { entryPoints: true, parent: true }
    });

    if (!instance) {
      return res.status(404).json({ error: 'Instance not found' });
    }

    // Prevent default entry points for internal dispatchers (Bug #4)
    if (instance.role === 'DISPATCHER' && instance.parentId) {
      return res.status(400).json({
        error: 'Cannot create default entry points for a dispatcher with a parent Master. ' +
               'Internal dispatchers receive HTTP traffic from the Master, which handles all TLS termination and routing. ' +
               'Configure entry points on the parent Master instead.'
      });
    }

    // Only create if no entry points exist
    if (instance.entryPoints.length > 0) {
      return res.status(400).json({ error: 'Entry points already exist for this instance' });
    }

    // Create default HTTP and HTTPS entry points
    const defaults = await prisma.entryPoint.createMany({
      data: [
        {
          traefikId: id,
          name: 'web',
          port: instance.httpPort || 80,
          transport: 'TCP',
          routingMode: 'HTTP',
          description: 'HTTP traffic'
        },
        {
          traefikId: id,
          name: 'websecure',
          port: instance.httpsPort || 443,
          transport: 'TCP',
          routingMode: 'HTTPS',
          tlsEnabled: true,
          certResolver: 'letsencrypt',
          description: 'HTTPS traffic with TLS'
        }
      ]
    });

    const entryPoints = await prisma.entryPoint.findMany({
      where: { traefikId: id },
      orderBy: { port: 'asc' }
    });

    // Auto-apply config
    traefikService.autoApplyConfig(id).catch(err => {
      console.error('[EntryPoint Defaults] Auto-apply failed:', err);
    });

    res.status(201).json(entryPoints);
  } catch (error) {
    console.error('Error creating default entry points:', error);
    res.status(500).json({ error: 'Failed to create default entry points' });
  }
});

// Get generated config preview (without saving) - returns YAML strings
router.get('/instances/:id/config-preview', async (req, res) => {
  try {
    const { id } = req.params;
    const instance = await prisma.traefikInstance.findUnique({
      where: { id },
      include: { config: true, entryPoints: true }
    });

    if (!instance) {
      return res.status(404).json({ error: 'Instance not found' });
    }

    const config = await traefikService.generateConfig(id);

    // Generate docker-compose preview
    const path = await import('path');
    const configPath = path.join(traefikService.configBasePath, instance.containerName);
    const dockerCompose = traefikService.generateDockerCompose(instance, configPath);

    // Return as YAML strings for display
    res.json({
      staticConfig: yaml.dump(config.staticConfig),
      dynamicConfig: yaml.dump(config.dynamicConfig),
      dockerCompose: yaml.dump(dockerCompose)
    });
  } catch (error) {
    console.error('Error generating config preview:', error);
    res.status(500).json({ error: 'Failed to generate config preview' });
  }
});

// ===========================================
// Pending Changes Management
// ===========================================

// Get all instances with pending changes
router.get('/pending-changes', async (req, res) => {
  try {
    const dirtyInstances = await prisma.traefikInstance.findMany({
      where: { configDirty: true },
      select: {
        id: true,
        name: true,
        role: true,
        status: true,
        configDirty: true,
        lastConfigAppliedAt: true,
        updatedAt: true
      }
    });
    res.json({
      count: dirtyInstances.length,
      instances: dirtyInstances
    });
  } catch (error) {
    console.error('Error fetching pending changes:', error);
    res.status(500).json({ error: 'Failed to fetch pending changes' });
  }
});

// Mark instance as dirty (config needs regeneration)
router.patch('/instances/:id/mark-dirty', async (req, res) => {
  try {
    const { id } = req.params;
    const instance = await prisma.traefikInstance.update({
      where: { id },
      data: { configDirty: true }
    });
    res.json(instance);
  } catch (error) {
    console.error('Error marking instance dirty:', error);
    res.status(500).json({ error: 'Failed to mark instance' });
  }
});

// Apply changes to a single instance (generate config + hot reload)
router.post('/instances/:id/apply', async (req, res) => {
  try {
    const { id } = req.params;

    // Generate config
    const config = await traefikService.generateConfig(id);

    // Mark as clean
    await prisma.traefikInstance.update({
      where: { id },
      data: {
        configDirty: false,
        lastConfigAppliedAt: new Date()
      }
    });

    await logAudit({
      action: AuditAction.UPDATE,
      category: AuditCategory.TRAEFIK,
      resourceType: 'TraefikInstance',
      resourceId: id,
      message: 'Config applied',
      userId: req.session?.user?.id
    });

    res.json({ success: true, config });
  } catch (error) {
    console.error('Error applying config:', error);
    res.status(500).json({ error: 'Failed to apply config' });
  }
});

// Apply all pending changes (bulk operation)
router.post('/apply-all', async (req, res) => {
  try {
    const dirtyInstances = await prisma.traefikInstance.findMany({
      where: { configDirty: true }
    });

    if (dirtyInstances.length === 0) {
      return res.json({ success: true, applied: 0, message: 'No pending changes' });
    }

    const results = [];
    const errors = [];

    for (const instance of dirtyInstances) {
      try {
        // Generate config for this instance
        await traefikService.generateConfig(instance.id);

        // Mark as clean
        await prisma.traefikInstance.update({
          where: { id: instance.id },
          data: {
            configDirty: false,
            lastConfigAppliedAt: new Date()
          }
        });

        results.push({ id: instance.id, name: instance.name, success: true });
      } catch (err) {
        console.error(`Error applying config for ${instance.name}:`, err);
        errors.push({ id: instance.id, name: instance.name, error: err.message });
      }
    }

    await logAudit({
      action: AuditAction.UPDATE,
      category: AuditCategory.TRAEFIK,
      resourceType: 'TraefikInstance',
      message: `Bulk config apply: ${results.length} succeeded, ${errors.length} failed`,
      userId: req.session?.user?.id
    });

    res.json({
      success: errors.length === 0,
      applied: results.length,
      failed: errors.length,
      results,
      errors
    });
  } catch (error) {
    console.error('Error applying all configs:', error);
    res.status(500).json({ error: 'Failed to apply configs' });
  }
});

// ===========================================
// Docker Routes Discovery
// ===========================================

// Get Docker-discovered routes from Traefik API
router.get('/instances/:id/docker-routes', async (req, res) => {
  try {
    const { id } = req.params;

    const instance = await prisma.traefikInstance.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        containerName: true,
        dockerEnabled: true,
        dockerNetwork: true
      }
    });

    if (!instance) {
      return res.status(404).json({ error: 'Instance not found' });
    }

    if (!instance.dockerEnabled) {
      return res.json({ routes: [], message: 'Docker provider not enabled' });
    }

    // Query Traefik API for routers
    const dockerRoutes = await traefikService.getDockerRoutes(instance.containerName);

    res.json({
      instanceId: instance.id,
      instanceName: instance.name,
      dockerNetwork: instance.dockerNetwork,
      routes: dockerRoutes
    });
  } catch (error) {
    console.error('Error fetching Docker routes:', error);
    res.status(500).json({ error: 'Failed to fetch Docker routes' });
  }
});

// Get all Docker routes across all instances with Docker provider enabled
router.get('/docker-routes', async (req, res) => {
  try {
    const instances = await prisma.traefikInstance.findMany({
      where: { dockerEnabled: true },
      select: {
        id: true,
        name: true,
        containerName: true,
        dockerNetwork: true
      }
    });

    const allRoutes = [];

    for (const instance of instances) {
      try {
        const routes = await traefikService.getDockerRoutes(instance.containerName);
        allRoutes.push({
          instanceId: instance.id,
          instanceName: instance.name,
          dockerNetwork: instance.dockerNetwork,
          routes
        });
      } catch (err) {
        console.error(`Error fetching Docker routes for ${instance.name}:`, err);
        allRoutes.push({
          instanceId: instance.id,
          instanceName: instance.name,
          routes: [],
          error: err.message
        });
      }
    }

    res.json(allRoutes);
  } catch (error) {
    console.error('Error fetching all Docker routes:', error);
    res.status(500).json({ error: 'Failed to fetch Docker routes' });
  }
});

// ===========================================
// WAF (NGINX + ModSecurity) Management
// ===========================================

// Get WAF status for a dispatcher
router.get('/instances/:id/waf/status', async (req, res) => {
  try {
    const { id } = req.params;
    const status = await wafService.getStatus(id);
    res.json(status);
  } catch (error) {
    console.error('Error getting WAF status:', error);
    res.status(500).json({ error: 'Failed to get WAF status' });
  }
});

// Deploy WAF container for a dispatcher
router.post('/instances/:id/waf/deploy', async (req, res) => {
  try {
    const { id } = req.params;

    const instance = await prisma.traefikInstance.findUnique({
      where: { id },
      select: { role: true, wafEnabled: true, name: true }
    });

    if (!instance) {
      return res.status(404).json({ error: 'Instance not found' });
    }

    if (instance.role !== 'DISPATCHER') {
      return res.status(400).json({ error: 'WAF can only be deployed on DISPATCHER instances' });
    }

    if (!instance.wafEnabled) {
      return res.status(400).json({ error: 'WAF is not enabled on this instance. Enable it first.' });
    }

    const result = await wafService.deploy(id);

    // Auto-apply parent config to route through WAF
    const dispatcher = await prisma.traefikInstance.findUnique({
      where: { id },
      select: { parentId: true }
    });
    if (dispatcher?.parentId) {
      traefikService.autoApplyConfig(dispatcher.parentId).catch(err => {
        console.error('[WAF Deploy] Auto-apply parent failed:', err);
      });
    }

    await logAudit({
      action: AuditAction.DEPLOY,
      category: AuditCategory.TRAEFIK,
      resourceType: 'WAF',
      resourceId: id,
      resourceName: result.containerName,
      message: 'WAF container deployed',
      userId: req.session?.user?.id
    });

    res.json(result);
  } catch (error) {
    console.error('Error deploying WAF:', error);
    res.status(500).json({ error: error.message || 'Failed to deploy WAF' });
  }
});

// Undeploy WAF container
router.post('/instances/:id/waf/undeploy', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await wafService.undeploy(id);

    // Auto-apply parent config to route directly to dispatcher
    const dispatcher = await prisma.traefikInstance.findUnique({
      where: { id },
      select: { parentId: true }
    });
    if (dispatcher?.parentId) {
      traefikService.autoApplyConfig(dispatcher.parentId).catch(err => {
        console.error('[WAF Undeploy] Auto-apply parent failed:', err);
      });
    }

    await logAudit({
      action: AuditAction.DELETE,
      category: AuditCategory.TRAEFIK,
      resourceType: 'WAF',
      resourceId: id,
      message: 'WAF container undeployed',
      userId: req.session?.user?.id
    });

    res.json(result);
  } catch (error) {
    console.error('Error undeploying WAF:', error);
    res.status(500).json({ error: error.message || 'Failed to undeploy WAF' });
  }
});

// Get WAF logs
router.get('/instances/:id/waf/logs', async (req, res) => {
  try {
    const { id } = req.params;
    const { lines = 100 } = req.query;
    const result = await wafService.getLogs(id, parseInt(lines));
    res.json(result);
  } catch (error) {
    console.error('Error getting WAF logs:', error);
    res.status(500).json({ error: 'Failed to get WAF logs' });
  }
});

// Update WAF settings
router.patch('/instances/:id/waf/settings', async (req, res) => {
  try {
    const { id } = req.params;
    const { wafEnabled, wafMode, wafLevel } = req.body;

    const instance = await prisma.traefikInstance.findUnique({
      where: { id },
      select: { role: true }
    });

    if (!instance) {
      return res.status(404).json({ error: 'Instance not found' });
    }

    if (instance.role !== 'DISPATCHER') {
      return res.status(400).json({ error: 'WAF settings can only be modified on DISPATCHER instances' });
    }

    const updated = await prisma.traefikInstance.update({
      where: { id },
      data: {
        wafEnabled: wafEnabled !== undefined ? wafEnabled : undefined,
        wafMode: wafMode || undefined,
        wafLevel: wafLevel || undefined
      },
      select: {
        id: true,
        wafEnabled: true,
        wafMode: true,
        wafLevel: true,
        wafContainerName: true
      }
    });

    // If WAF is enabled and container exists, redeploy with new settings
    if (updated.wafEnabled && updated.wafContainerName) {
      await wafService.deploy(id);
    }

    // Auto-apply parent config
    const dispatcher = await prisma.traefikInstance.findUnique({
      where: { id },
      select: { parentId: true }
    });
    if (dispatcher?.parentId) {
      traefikService.autoApplyConfig(dispatcher.parentId).catch(err => {
        console.error('[WAF Settings] Auto-apply parent failed:', err);
      });
    }

    await logAudit({
      action: AuditAction.UPDATE,
      category: AuditCategory.TRAEFIK,
      resourceType: 'WAF',
      resourceId: id,
      message: `WAF settings updated: enabled=${updated.wafEnabled}, mode=${updated.wafMode}, level=${updated.wafLevel}`,
      userId: req.session?.user?.id
    });

    res.json(updated);
  } catch (error) {
    console.error('Error updating WAF settings:', error);
    res.status(500).json({ error: 'Failed to update WAF settings' });
  }
});

// Redeploy WAF container (useful when routes change)
router.post('/instances/:id/waf/redeploy', async (req, res) => {
  try {
    const { id } = req.params;

    const instance = await prisma.traefikInstance.findUnique({
      where: { id },
      select: { role: true, wafEnabled: true, wafContainerName: true, name: true }
    });

    if (!instance) {
      return res.status(404).json({ error: 'Instance not found' });
    }

    if (instance.role !== 'DISPATCHER') {
      return res.status(400).json({ error: 'WAF can only be redeployed on DISPATCHER instances' });
    }

    if (!instance.wafEnabled) {
      return res.status(400).json({ error: 'WAF is not enabled on this instance' });
    }

    if (!instance.wafContainerName) {
      return res.status(400).json({ error: 'WAF container not deployed. Deploy it first.' });
    }

    const result = await wafService.redeploy(id);

    await logAudit({
      action: AuditAction.UPDATE,
      category: AuditCategory.TRAEFIK,
      resourceType: 'WAF',
      resourceId: id,
      resourceName: instance.wafContainerName,
      message: 'WAF container redeployed with updated route configuration',
      userId: req.session?.user?.id
    });

    res.json(result);
  } catch (error) {
    console.error('Error redeploying WAF:', error);
    res.status(500).json({ error: error.message || 'Failed to redeploy WAF' });
  }
});

// Get WAF exclusions for a dispatcher
router.get('/instances/:id/waf/exclusions', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await wafService.getExclusions(id);
    res.json(result);
  } catch (error) {
    console.error('Error getting WAF exclusions:', error);
    res.status(500).json({ error: 'Failed to get WAF exclusions' });
  }
});

// Update WAF exclusions
router.put('/instances/:id/waf/exclusions', async (req, res) => {
  try {
    const { id } = req.params;
    const { exclusions } = req.body;

    const instance = await prisma.traefikInstance.findUnique({
      where: { id },
      select: { role: true, name: true }
    });

    if (!instance) {
      return res.status(404).json({ error: 'Instance not found' });
    }

    if (instance.role !== 'DISPATCHER') {
      return res.status(400).json({ error: 'WAF exclusions can only be set on DISPATCHER instances' });
    }

    const result = await wafService.updateExclusions(id, exclusions);

    await logAudit({
      action: AuditAction.UPDATE,
      category: AuditCategory.TRAEFIK,
      resourceType: 'WAF',
      resourceId: id,
      resourceName: instance.name,
      message: `WAF exclusions updated: ${exclusions.length} rule(s)`,
      userId: req.session?.user?.id
    });

    res.json(result);
  } catch (error) {
    console.error('Error updating WAF exclusions:', error);
    res.status(500).json({ error: error.message || 'Failed to update WAF exclusions' });
  }
});

// Get WAF exclusion presets
router.get('/waf/exclusion-presets', async (req, res) => {
  try {
    const presets = wafService.getExclusionPresets();
    res.json(presets);
  } catch (error) {
    console.error('Error getting WAF exclusion presets:', error);
    res.status(500).json({ error: 'Failed to get exclusion presets' });
  }
});

export default router;
