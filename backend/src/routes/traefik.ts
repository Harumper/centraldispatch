import { Router } from 'express';
import instancesRouter from './traefik/instances.js';
import instanceActionsRouter from './traefik/instanceActions.js';
import deploymentRouter from './traefik/deployment.js';
import entrypointsRouter from './traefik/entrypoints.js';
import configRouter from './traefik/config.js';
import discoveryRouter from './traefik/discovery.js';
import wafRouter from './traefik/waf.js';

const router = Router();

router.use('/', instancesRouter);
router.use('/', instanceActionsRouter);
router.use('/', deploymentRouter);
router.use('/', entrypointsRouter);
router.use('/', configRouter);
router.use('/', discoveryRouter);
router.use('/', wafRouter);

export default router;
