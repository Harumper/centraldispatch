/**
 * API Keys Routes — Aggregator
 * Combines CRUD read/create and action routes
 */

import { Router } from 'express';
import apiKeysRouter from './apiKeys/apiKeys.js';
import apiKeyActionsRouter from './apiKeys/apiKeyActions.js';

const router = Router();

router.use('/', apiKeysRouter);
router.use('/', apiKeyActionsRouter);

export default router;
