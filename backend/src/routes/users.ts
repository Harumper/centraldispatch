// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * User Management Routes — Aggregator
 * Combines user sub-routes from users/ directory
 */
import { Router } from 'express';
import usersRouter from './users/users.js';
import userActionsRouter from './users/userActions.js';
import userPasswordRouter from './users/password.js';
import userOnboardingRouter from './users/onboarding.js';

const router = Router();

// Public endpoints (me, roles) + admin read/create (list, get, create)
router.use('/', usersRouter);
router.use('/', userPasswordRouter);
router.use('/', userOnboardingRouter);

// Admin actions: update, delete, approve, reject, stats
router.use('/', userActionsRouter);

export default router;
