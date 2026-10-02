// SPDX-License-Identifier: AGPL-3.0-or-later
import { Router } from 'express';
import prisma from '../../config/database.js';
import traefikService from '../../services/traefikService.js';
import { requirePermission } from '../../middleware/roleAuth.js';

const router = Router();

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
    interface InstanceTreeNode {
      id: string;
      name: string;
      [key: string]: unknown;
      children: InstanceTreeNode[];
    }

    const buildTree = (parentId: string | null = null): InstanceTreeNode[] => {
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

// Sync Docker-discovered backends into the Backend pool
// Writes Backend rows → same permission as the other Backend-writing routes.
router.post('/instances/:id/docker-backends/sync', requirePermission('backends:write'), async (req, res) => {
  try {
    const { id } = req.params;
    const instance = await prisma.traefikInstance.findUnique({
      where: { id },
      select: { id: true, containerName: true, dockerEnabled: true }
    });
    if (!instance) return res.status(404).json({ error: 'Instance not found' });
    if (!instance.dockerEnabled) {
      return res.status(400).json({ error: 'Docker provider not enabled on this instance' });
    }

    const synced = await traefikService.syncDockerBackends(instance.containerName);
    res.json({
      synced: synced.length,
      created: synced.filter((s) => s.created).length,
      backends: synced
    });
  } catch (error) {
    console.error('Error syncing Docker backends:', error);
    res.status(500).json({ error: 'Failed to sync Docker backends' });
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

    const allRoutes = await Promise.all(
      instances.map(async (instance) => {
        try {
          const routes = await traefikService.getDockerRoutes(instance.containerName);
          return {
            instanceId: instance.id,
            instanceName: instance.name,
            dockerNetwork: instance.dockerNetwork,
            routes
          };
        } catch (err) {
          console.error(`Error fetching Docker routes for ${instance.name}:`, err);
          return {
            instanceId: instance.id,
            instanceName: instance.name,
            routes: [],
            error: (err as Error).message
          };
        }
      })
    );

    res.json(allRoutes);
  } catch (error) {
    console.error('Error fetching all Docker routes:', error);
    res.status(500).json({ error: 'Failed to fetch Docker routes' });
  }
});

export default router;
