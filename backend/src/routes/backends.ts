/**
 * Backends Routes — Aggregator
 * CRUD for reusable backend servers (hosts attached to N services)
 */
import { Router } from 'express';
import crudRouter from './backends/crud.js';
import actionsRouter from './backends/actions.js';

const router = Router();

router.use('/', crudRouter);
router.use('/', actionsRouter);

export default router;
