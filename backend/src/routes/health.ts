// SPDX-License-Identifier: AGPL-3.0-or-later
import { Router } from 'express';

const router = Router();

// Health check - for monitoring. No version or auth mode: the endpoint is public and that
// is reconnaissance data.
router.get('/', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

export default router;
