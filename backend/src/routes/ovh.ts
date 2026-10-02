// SPDX-License-Identifier: AGPL-3.0-or-later
import { Router } from 'express';
import credentialsRouter from './ovh/credentials.js';
import dnsRouter from './ovh/dns.js';

const router = Router();

router.use('/', credentialsRouter);
router.use('/', dnsRouter);

export default router;
