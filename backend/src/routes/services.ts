// SPDX-License-Identifier: AGPL-3.0-or-later
import { Router } from 'express';
import servicesRouter from './services/services.js';
import crudRouter from './services/crud.js';
import backendsRouter from './services/backends.js';
import migrateOrphansRouter from './services/migrateOrphans.js';
import tlsVerificationRouter from './services/tlsVerification.js';
import healthCheckRouter from './services/healthCheck.js';

const router = Router();

// Health check routes must be registered before parameterized routes
// so that POST /health/all is matched before POST /:id/health
router.use('/', healthCheckRouter);
router.use('/', servicesRouter);
router.use('/', crudRouter);
router.use('/', migrateOrphansRouter);
router.use('/', backendsRouter);
router.use('/', tlsVerificationRouter);

export default router;
