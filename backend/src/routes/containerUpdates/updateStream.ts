// SPDX-License-Identifier: AGPL-3.0-or-later
import { Router } from 'express';
import type { Response } from 'express';
import prisma from '../../config/database.js';
import { updateProgressEmitter } from '../../services/containerUpdateService.js';
import type { UpdateProgressEvent } from '../../services/containerUpdate/updateProgressEmitter.js';

/** Comment heartbeat: keeps proxies and the browser from calling a silent long pull a dead stream. */
export const PROGRESS_HEARTBEAT_MS = 20_000;

const sseHeaders = (res: Response) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
};
const writeEvent = (res: Response, event: unknown) => res.write(`data: ${JSON.stringify(event)}\n\n`);
/**
 * Explicit end of stream, sent BEFORE res.end(): the browser reports any server close as an
 * `error` on the EventSource, so without this marker a finished job looked like a lost connection.
 */
const endStream = (res: Response) => { res.write('event: end\ndata: {}\n\n'); res.end(); };

/**
 * GET /api/container-updates/update/:instanceId/stream?jobId=xxx
 * SSE endpoint for streaming update progress events.
 * Falls back to DB logs if job has expired from memory.
 */
export function createUpdateStreamRouter({ heartbeatMs = PROGRESS_HEARTBEAT_MS }: { heartbeatMs?: number } = {}) {
  const router = Router();
  router.get('/update/:instanceId/stream', async (req, res) => {
    const { instanceId } = req.params;
    const jobId = String(req.query.jobId || '');

    if (!jobId) {
      res.status(400).json({ error: 'jobId query parameter is required' });
      return;
    }

    const job = updateProgressEmitter.getJob(jobId);
    if (!job || job.instanceId !== instanceId) {
      // Fallback: check DB for final state
      const lastLog = await prisma.containerUpdateLog.findFirst({
        where: { instanceId },
        orderBy: { checkedAt: 'desc' }
      });

      if (lastLog) {
        sseHeaders(res);
        writeEvent(res, {
          jobId, instanceId,
          step: lastLog.success ? 'complete' : 'error',
          status: lastLog.success ? 'done' : 'error',
          message: lastLog.success
            ? `Update completed (from logs)`
            : `Update failed: ${lastLog.error || 'Unknown error'}`,
          timestamp: lastLog.checkedAt.getTime(),
        });
        endStream(res);
        return;
      }

      res.status(404).json({ error: 'Job not found and no logs available' });
      return;
    }

    sseHeaders(res);
    res.flushHeaders();

    // Replay buffered events (a reconnecting client loses nothing)
    for (const event of updateProgressEmitter.getJobEvents(jobId)) writeEvent(res, event);

    // If job already finished, close immediately (after the explicit end marker)
    if (job.finished) { endStream(res); return; }

    const heartbeat = setInterval(() => { res.write(': ping\n\n'); }, heartbeatMs);
    const cleanup = () => { clearInterval(heartbeat); updateProgressEmitter.off('progress', onProgress); };

    // Listen for new events
    const onProgress = (event: UpdateProgressEvent) => {
      if (event.jobId !== jobId) return;
      writeEvent(res, event);
      if (event.step === 'complete' || event.step === 'error') { cleanup(); endStream(res); }
    };

    updateProgressEmitter.on('progress', onProgress);
    req.on('close', cleanup);
  });
  return router;
}

export default createUpdateStreamRouter();
