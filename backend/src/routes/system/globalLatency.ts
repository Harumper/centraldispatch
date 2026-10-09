// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * POST /api/system/global-latency (G1) — backend proxy for the Globalping world-latency
 * popover. Backend because the S2 CSP limits connect-src to 'self' (a direct front call
 * would be blocked), and so the cache protects the quota and the token stays server-side.
 * Explicit non-measuring states: disabled (opt-in off) and no_target.
 */
import { Router } from 'express';
import { requirePermission } from '../../middleware/roleAuth.js';
import { getSettings } from '../../services/appSettingsService.js';
import { measureGlobalLatency } from '../../services/globalpingService.js';
import { decrypt } from '../../utils/encryption.js';

const router = Router();

router.post('/global-latency', requirePermission('traefik:read'), async (_req, res) => {
  try {
    const settings = await getSettings();
    if (!settings.globalpingEnabled) return res.json({ status: 'disabled' });
    const target = settings.globalpingTarget?.trim();
    if (!target) return res.json({ status: 'no_target' });
    // Decrypted before use; a corrupt/undecryptable stored token (changed ENCRYPTION_KEY…)
    // degrades to an ANONYMOUS measurement instead of a broken Authorization header.
    let token: string | null = null;
    if (settings.globalpingToken) {
      try { token = decrypt(settings.globalpingToken) || null; }
      catch (error) { console.warn('[GlobalLatency] stored token cannot be decrypted — measuring anonymously:', (error as Error).message); }
    }
    res.json(await measureGlobalLatency(target, token, settings.globalpingMode === 'PING' ? 'PING' : 'HTTP'));
  } catch (error) {
    console.error('[GlobalLatency] failed:', (error as Error).message);
    res.status(500).json({ status: 'unavailable', reason: 'Internal error' });
  }
});

export default router;
