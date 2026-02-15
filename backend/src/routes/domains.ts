import { Router } from 'express';
import domainsRouter from './domains/domains.js';
import assignmentRouter from './domains/assignment.js';
import wildcardsRouter from './domains/wildcards.js';

const router = Router();

// Assignment routes (GET /unassigned) must be registered before
// parameterized routes so that /unassigned is not matched as /:id
router.use('/', assignmentRouter);
router.use('/', domainsRouter);
router.use('/', wildcardsRouter);

export default router;
