/**
 * Export Routes - Aggregator
 * Combines IPAM main endpoint and sub-endpoints into a single router
 */

import { Router } from 'express';
import ipamMainRouter from './export/ipamMain.js';
import ipamEndpointsRouter from './export/ipamEndpoints.js';

const router = Router();

router.use('/', ipamMainRouter);
router.use('/', ipamEndpointsRouter);

export default router;
