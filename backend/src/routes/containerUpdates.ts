// SPDX-License-Identifier: AGPL-3.0-or-later
// ===========================================
// Container Update Routes — Aggregator
// Combines operations and logs/status sub-routes
// ===========================================

import { Router } from 'express';
import operationsRouter from './containerUpdates/operations.js';
import logsAndStatusRouter from './containerUpdates/logsAndStatus.js';

const router = Router();

// Configuration + Manual Operations (GET/PATCH /config, POST /check, POST /update)
router.use('/', operationsRouter);

// Logs, History, Status & Stats (GET /logs, GET /pending, DELETE /logs, GET /status, GET /schedules)
router.use('/', logsAndStatusRouter);

export default router;
