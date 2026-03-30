import { Router } from 'express';
import prisma from '../../config/database.js';
import { updateProgressEmitter } from '../../services/containerUpdateService.js';
import type { UpdateProgressEvent } from '../../services/containerUpdate/updateProgressEmitter.js';

const router = Router();

/**
 * GET /api/container-updates/update/:instanceId/stream?jobId=xxx
 * SSE endpoint for streaming update progress events.
 * Falls back to DB logs if job has expired from memory.
 */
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
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      const fallbackEvent = {
        jobId, instanceId,
        step: lastLog.success ? 'complete' : 'error',
        status: lastLog.success ? 'done' : 'error',
        message: lastLog.success
          ? `Update completed (from logs)`
          : `Update failed: ${lastLog.error || 'Unknown error'}`,
        timestamp: lastLog.checkedAt.getTime(),
      };
      res.write(`data: ${JSON.stringify(fallbackEvent)}\n\n`);
      res.end();
      return;
    }

    res.status(404).json({ error: 'Job not found and no logs available' });
    return;
  }

  // SSE headers
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');

  // Replay buffered events
  const pastEvents = updateProgressEmitter.getJobEvents(jobId);
  for (const event of pastEvents) {
    res.write(`data: ${JSON.stringify(event)}\n\n`);
  }

  // If job already finished, close immediately
  if (job.finished) {
    res.end();
    return;
  }

  // Listen for new events
  const onProgress = (event: UpdateProgressEvent) => {
    if (event.jobId !== jobId) return;
    res.write(`data: ${JSON.stringify(event)}\n\n`);

    if (event.step === 'complete' || event.step === 'error') {
      res.end();
    }
  };

  updateProgressEmitter.on('progress', onProgress);

  req.on('close', () => {
    updateProgressEmitter.off('progress', onProgress);
  });
});

export default router;
