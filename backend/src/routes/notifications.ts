// ===========================================
// Notification Routes — Aggregator
// ===========================================

import { Router } from 'express';
import channelsRouter from './notifications/channels.js';
import logsRouter from './notifications/logs.js';

const router = Router();

router.use('/', channelsRouter);
router.use('/', logsRouter);

export default router;
