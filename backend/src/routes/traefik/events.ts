// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * GET /traefik/events — Server-Sent Events: one `topology` event per coalesced batch of
 * topology writes (model names only; the client refetches). Permission traefik:read. A comment
 * heartbeat every 25 s keeps nginx (proxy_read_timeout 300s) from closing the idle stream.
 * Listener and timer are released when the client disconnects.
 */
import { Router } from 'express';
import { requirePermission } from '../../middleware/roleAuth.js';
import { topologyEvents, type TopologyEmitter } from '../../services/topologyEvents.js';

export const HEARTBEAT_MS = 25_000;

export function createEventsRouter({ emitter = topologyEvents, heartbeatMs = HEARTBEAT_MS }: { emitter?: TopologyEmitter; heartbeatMs?: number } = {}) {
  const router = Router();
  router.get('/events', requirePermission('traefik:read'), (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();
    res.write(`: connected ${new Date().toISOString()}\n\n`);

    const unsubscribe = emitter.onTopology((event) => {
      res.write(`event: topology\ndata: ${JSON.stringify(event)}\n\n`);
    });
    const heartbeat = setInterval(() => { res.write(': ping\n\n'); }, heartbeatMs);

    req.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  });
  return router;
}

export default createEventsRouter();
