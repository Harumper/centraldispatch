// SPDX-License-Identifier: AGPL-3.0-or-later
import { Router } from 'express';
import instancesRouter from './traefik/instances.js';
import instanceActionsRouter from './traefik/instanceActions.js';
import customConfigRouter from './traefik/customConfig.js'; // FEAT-CUSTOMCFG (extracted, Q1)
import deploymentRouter from './traefik/deployment.js';
import restartRouter from './traefik/restart.js';
import entrypointsRouter from './traefik/entrypoints.js';
import configRouter from './traefik/config.js';
import discoveryRouter from './traefik/discovery.js';
import wafRouter from './traefik/waf.js';
import versionsRouter from './traefik/versions.js';
import acmeRouter from './traefik/acme.js'; // EXP02-ACME (B2 staging run)
import statsRouter from './traefik/stats.js'; // canvas: live Docker stats per container
import metricsRouter from './traefik/metrics.js'; // canvas: Traefik flow metrics per edge
import eventsRouter from './traefik/events.js'; // SSE: topology change notifications
import hostPortsRouter from './traefik/hostPorts.js'; // ports taken on the Docker host (all containers)

const router = Router();

router.use('/', instancesRouter);
router.use('/', instanceActionsRouter);
router.use('/', customConfigRouter);
router.use('/', deploymentRouter);
router.use('/', restartRouter);
router.use('/', statsRouter);
router.use('/', metricsRouter);
router.use('/', eventsRouter);
router.use('/', entrypointsRouter);
router.use('/', configRouter);
router.use('/', discoveryRouter);
router.use('/', wafRouter);
router.use('/', versionsRouter);
router.use('/', hostPortsRouter);
router.use('/', acmeRouter); // EXP02-ACME

export default router;
