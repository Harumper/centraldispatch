// SPDX-License-Identifier: AGPL-3.0-or-later
import { Router } from 'express';
import systemCoreRouter from './system/systemCore.js';
import systemServicesRouter from './system/systemServices.js';
import globalLatencyRouter from './system/globalLatency.js'; // G1: Globalping proxy

const router = Router();

// Core routes: /stats, /audit, /database, /preferences
router.use('/', systemCoreRouter);

// Service routes: /validation/*, /backups/*, /scheduler/*, /certificates/*
router.use('/', systemServicesRouter);

// World latency (Globalping proxy, opt-in): /global-latency
router.use('/', globalLatencyRouter);

export default router;
