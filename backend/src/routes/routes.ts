// SPDX-License-Identifier: AGPL-3.0-or-later
import { Router } from 'express';
import routeCrudRouter from './routes/routeCrud.js';
import routeActionsRouter from './routes/routeActions.js';

const router = Router();

// CRUD operations: GET /, GET /:id, POST /, PUT /:id
router.use('/', routeCrudRouter);

// Actions: PATCH /:id/toggle, DELETE /:id, POST /bulk
router.use('/', routeActionsRouter);

export default router;
