// SPDX-License-Identifier: AGPL-3.0-or-later
import { topologyEvents } from '../services/topologyEvents.js';
import express from 'express';
import fs from 'fs/promises';
import path from 'path';
import { requirePermission } from '../middleware/roleAuth.js';
import { validateBody } from '../middleware/validateBody.js';
import { UpdateCanvasStateSchema, UpdateConnectionSchema, UpdateInternetSchema } from '../schemas/canvas.js';

const router = express.Router();

// Path for canvas state storage
const CANVAS_STATE_PATH = process.env.CANVAS_STATE_PATH || '/app/data/canvas-state.json';

// Default canvas state
const defaultState = {
  internetNode: {
    enabled: true,
    position: { x: 100, y: -100 }
  },
  connections: {}, // edgeId -> { enabled: boolean, lastToggled: timestamp }
  serviceGroups: {} // groupId -> { position: { x, y } }
};

// Helper to ensure directory exists
async function ensureDir(filePath: string) {
  const dir = path.dirname(filePath);
  try {
    await fs.mkdir(dir, { recursive: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  }
}

// Helper to read state
async function readState() {
  try {
    const data = await fs.readFile(CANVAS_STATE_PATH, 'utf-8');
    return { ...defaultState, ...JSON.parse(data) };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return defaultState;
    }
    throw error;
  }
}

// Helper to write state
async function writeState(state: Record<string, unknown>) {
  await ensureDir(CANVAS_STATE_PATH);
  await fs.writeFile(CANVAS_STATE_PATH, JSON.stringify(state, null, 2));
  topologyEvents.touch('CanvasState'); // JSON file, not Prisma: tell the other clients to refetch
}

// GET /api/canvas/state - Get full canvas state
router.get('/state', async (req, res) => {
  try {
    const state = await readState();
    res.json(state);
  } catch (error) {
    console.error('Error reading canvas state:', error);
    res.status(500).json({ error: 'Failed to read canvas state' });
  }
});

// PUT /api/canvas/state - Update canvas state with deep merge for nested objects
router.put('/state', requirePermission('canvas:write'), validateBody(UpdateCanvasStateSchema), async (req, res) => {
  try {
    const currentState = await readState();

    // Deep merge for specific nested objects (serviceGroups, connections)
    const newState = { ...currentState };

    // Merge top-level properties
    Object.keys(req.body).forEach(key => {
      if (key === 'serviceGroups') {
        // Deep merge serviceGroups - preserve existing groups while updating/adding new ones
        newState.serviceGroups = {
          ...(currentState.serviceGroups || {}),
          ...req.body.serviceGroups
        };
      } else if (key === 'connections') {
        // Deep merge connections
        newState.connections = {
          ...(currentState.connections || {}),
          ...req.body.connections
        };
      } else {
        // Simple assignment for other properties
        newState[key] = req.body[key];
      }
    });

    await writeState(newState);
    res.json(newState);
  } catch (error) {
    console.error('Error writing canvas state:', error);
    res.status(500).json({ error: 'Failed to write canvas state' });
  }
});

// GET /api/canvas/connections - Get all connection states
router.get('/connections', async (req, res) => {
  try {
    const state = await readState();
    res.json(state.connections || {});
  } catch (error) {
    console.error('Error reading connections:', error);
    res.status(500).json({ error: 'Failed to read connections' });
  }
});

// PUT /api/canvas/connections/:edgeId - Toggle connection state
router.put('/connections/:edgeId', requirePermission('canvas:write'), validateBody(UpdateConnectionSchema), async (req, res) => {
  try {
    const { edgeId } = req.params;
    const { enabled } = req.body;

    const state = await readState();

    if (!state.connections) {
      state.connections = {};
    }

    state.connections[edgeId] = {
      enabled: enabled !== undefined ? enabled : !(state.connections[edgeId]?.enabled ?? true),
      lastToggled: new Date().toISOString()
    };

    await writeState(state);

    res.json({
      edgeId,
      ...state.connections[edgeId]
    });
  } catch (error) {
    console.error('Error toggling connection:', error);
    res.status(500).json({ error: 'Failed to toggle connection' });
  }
});

// DELETE /api/canvas/connections/:edgeId - Remove connection state
router.delete('/connections/:edgeId', requirePermission('canvas:write'), async (req, res) => {
  try {
    const { edgeId } = req.params;
    const state = await readState();

    if (state.connections && state.connections[edgeId]) {
      delete state.connections[edgeId];
      await writeState(state);
    }

    res.json({ success: true });
  } catch (error) {
    console.error('Error removing connection:', error);
    res.status(500).json({ error: 'Failed to remove connection' });
  }
});

// PUT /api/canvas/internet - Update internet node settings
router.put('/internet', requirePermission('canvas:write'), validateBody(UpdateInternetSchema), async (req, res) => {
  try {
    const state = await readState();

    state.internetNode = {
      ...state.internetNode,
      ...req.body
    };

    await writeState(state);

    res.json(state.internetNode);
  } catch (error) {
    console.error('Error updating internet node:', error);
    res.status(500).json({ error: 'Failed to update internet node' });
  }
});

// GET /api/canvas/internet - Get internet node settings
router.get('/internet', async (req, res) => {
  try {
    const state = await readState();
    res.json(state.internetNode || defaultState.internetNode);
  } catch (error) {
    console.error('Error reading internet node:', error);
    res.status(500).json({ error: 'Failed to read internet node' });
  }
});

export default router;
