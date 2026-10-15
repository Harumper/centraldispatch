// SPDX-License-Identifier: AGPL-3.0-or-later
import { Router } from 'express';
import domainsRouter from './domains/domains.js';
import assignmentRouter from './domains/assignment.js';
import wildcardsRouter from './domains/wildcards.js';
import delegationRouter from './domains/delegation.js';
import domainWafRouter from './domains/domainWaf.js';

const router = Router();

// Assignment routes (GET /unassigned) must be registered before
// parameterized routes so that /unassigned is not matched as /:id
router.use('/', assignmentRouter);
// GET /check-delegation (lot 3 ACME) — before /:id for the same reason.
router.use('/', delegationRouter);
router.use('/', domainsRouter);
router.use('/', wildcardsRouter);
router.use('/', domainWafRouter); // brique 4: the WAF per domain

export default router;
