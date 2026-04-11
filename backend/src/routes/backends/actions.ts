/**
 * Backends Actions — health/reachability check
 */
import { Router } from 'express';
import net from 'net';
import { promises as dns } from 'dns';
import prisma from '../../config/database.js';
import { requirePermission } from '../../middleware/roleAuth.js';

const router = Router();

async function checkHost(host: string): Promise<{ reachable: boolean; error?: string }> {
  try {
    // Try DNS resolve first (works for both IPs and hostnames)
    await dns.lookup(host);
  } catch (err) {
    return { reachable: false, error: `DNS lookup failed: ${(err as Error).message}` };
  }
  // Opportunistic TCP probe on port 80 (best-effort; a closed port on a reachable host still counts as reachable)
  return await new Promise((resolve) => {
    const socket = new net.Socket();
    const timeout = 2000;
    let done = false;
    socket.setTimeout(timeout);
    socket.once('connect', () => {
      if (!done) { done = true; socket.destroy(); resolve({ reachable: true }); }
    });
    socket.once('timeout', () => {
      if (!done) { done = true; socket.destroy(); resolve({ reachable: true }); } // timeout ≠ unreachable at host level
    });
    socket.once('error', () => {
      if (!done) { done = true; socket.destroy(); resolve({ reachable: true }); } // connection refused ≠ host down
    });
    socket.connect(80, host);
  });
}

// ===========================================
// POST /api/backends/:id/check
// ===========================================
router.post('/:id/check', requirePermission('backends:read'), async (req, res) => {
  try {
    const backend = await prisma.backend.findUnique({ where: { id: req.params.id } });
    if (!backend) return res.status(404).json({ error: 'Backend not found' });

    const result = await checkHost(backend.host);

    const updated = await prisma.backend.update({
      where: { id: backend.id },
      data: {
        reachable: result.reachable,
        lastCheckedAt: new Date(),
        lastError: result.error || null
      }
    });

    res.json(updated);
  } catch (error) {
    console.error('[Backends] Check error:', error);
    res.status(500).json({ error: 'Failed to check backend' });
  }
});

export default router;
