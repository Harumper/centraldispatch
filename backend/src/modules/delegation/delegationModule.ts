// SPDX-License-Identifier: AGPL-3.0-or-later
/** Entry point of the opt-in delegation module — imported only when DELEGATION_ENABLED=true. */
import { Router } from 'express';
import grantRoutes from './grantRoutes.js';

export const router = Router();
router.use('/', grantRoutes);
