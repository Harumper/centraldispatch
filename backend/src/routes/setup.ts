// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * First-run setup endpoints (mounted at /api/setup):
 *   GET  /status    public — { needsSetup, setupCompleted, auth: { keycloak, local } }, nothing sensitive.
 *                   needsSetup = no admin yet (first-admin form); setupCompleted = wizard finished.
 *                   An admin with setupCompleted=false is resumed into the wizard by the UI.
 *   POST /admin     public, rate-limited, requires the install token printed in the logs;
 *                   creates the first admin once and opens its session
 *   POST /complete  protected (settings:write) — records the end of the wizard
 * Every later setup step (network, ACME, first Master) uses the existing protected routes.
 */
import { Router, type RequestHandler } from 'express';
import { isVpnEnabled, isDelegationEnabled, isAgentEnabled } from '../utils/features.js';
import { isEeLoaded } from '../eeRegistry.js';
import rateLimit from 'express-rate-limit';
import { isLocalAuthEnabled } from '../config/secrets.js';
import { devModeAuth } from '../middleware/auth.js';
import { requirePermission } from '../middleware/roleAuth.js';
import { validateBody } from '../middleware/validateBody.js';
import { SetupAdminSchema, SetupClaimSchema } from '../schemas/setup.js';
import { needsSetup, isSetupCompleted, createFirstAdmin, completeSetup, claimableAccount, claimAdminWithToken, type SetupFailure, type ClaimFailure } from '../services/setupService.js';
import { hasUsableAdmin } from '../utils/adminUsable.js';
import { getSettings } from '../services/appSettingsService.js';
import { isKeycloakUsable } from './auth/keycloak.js';
import { establishSession } from './auth/session.js';

/** 5 first-admin attempts per 15 min per IP: a token is 32 random chars, brute force is hopeless anyway. */
export const setupAdminLimiter: RequestHandler = rateLimit({
  windowMs: 15 * 60 * 1000, max: 5, standardHeaders: true, legacyHeaders: false,
  message: { error: 'Too many setup attempts, please try again later', code: 'RATE_LIMITED' },
});

const STATUS: Record<SetupFailure, number> = { INVALID_TOKEN: 403, WEAK_PASSWORD: 400, ADMIN_EXISTS: 409, EMAIL_TAKEN: 409 };
const MESSAGE: Record<SetupFailure, string> = {
  INVALID_TOKEN: 'Invalid install token (see the API container logs)', WEAK_PASSWORD: 'Password rejected',
  ADMIN_EXISTS: 'An administrator already exists', EMAIL_TAKEN: 'This email is already registered',
};

/** Router factory: the limiter is injectable so tests can exercise more than five attempts. */
export function createSetupRouter({ adminLimiter = setupAdminLimiter }: { adminLimiter?: RequestHandler } = {}) {
const router = Router();

router.get('/status', async (req, res) => {
  try {
    const [pending, completed, claimable] = await Promise.all([needsSetup(), isSetupCompleted(), claimableAccount(req.session?.user?.dbUserId)]);
    // claim: the caller is a signed-in pending Keycloak account that may claim admin with the token (its own email only).
    // auth.keycloak = really usable (flag + discovery), same meaning as /auth/providers.
    res.json({ needsSetup: pending, setupCompleted: completed, claim: claimable ? { email: claimable.email } : null, auth: { keycloak: await isKeycloakUsable(), local: isLocalAuthEnabled() }, features: { vpn: isVpnEnabled() && isEeLoaded('vpn'), delegation: isDelegationEnabled() && isEeLoaded('delegation'), agent: isAgentEnabled() && isEeLoaded('agent'), masterHa: isEeLoaded('masterHa') } });
  } catch (error) {
    console.error('[setup] status failed:', (error as Error).message);
    res.status(500).json({ error: 'Failed to read setup status' });
  }
});

router.post('/admin', adminLimiter, validateBody(SetupAdminSchema), async (req, res) => {
  try {
    if (!isLocalAuthEnabled()) return res.status(403).json({ error: 'Local login is disabled: sign in with Keycloak, then claim admin with the install token', code: 'LOCAL_AUTH_DISABLED' });
    if (!(await needsSetup())) return res.status(409).json({ error: 'Setup already done', code: 'SETUP_DONE' });
    const { email, name, password, token } = req.body as { email: string; name: string; password: string; token: string };
    const result = await createFirstAdmin({ email, name, password, token }, req.ip);
    if (!result.ok) return res.status(STATUS[result.code]).json({ error: result.message ?? MESSAGE[result.code], code: result.code });
    const { user } = result;
    await establishSession(req, () => {
      req.session.user = { id: user.id, email: user.email, name: user.name ?? undefined, dbUserId: user.id, localAuth: true };
    });
    res.status(201).json({ success: true, user: { email: user.email, name: user.name } });
  } catch (error) {
    console.error('[setup] first admin creation failed:', (error as Error).message);
    res.status(500).json({ error: 'Failed to create the first administrator' });
  }
});

router.post('/claim', adminLimiter, validateBody(SetupClaimSchema), async (req, res) => {
  try {
    const dbUserId = req.session?.user?.dbUserId;
    if (!dbUserId) return res.status(401).json({ error: 'Sign in with Keycloak first', code: 'AUTH_REQUIRED' });
    if (!(await needsSetup())) return res.status(409).json({ error: 'Setup already done', code: 'SETUP_DONE' });
    const result = await claimAdminWithToken(dbUserId, (req.body as { token: string }).token, req.ip);
    if (!result.ok) {
      const map: Record<ClaimFailure, [number, string]> = {
        INVALID_TOKEN: [403, 'Invalid install token (see the API container logs)'], NOT_CLAIMABLE: [403, 'This account cannot claim the administrator role'], ADMIN_EXISTS: [409, 'An administrator already exists'],
      };
      return res.status(map[result.code][0]).json({ error: map[result.code][1], code: result.code });
    }
    // Privilege change: new session id, same identity and Keycloak tokens.
    const prev = { user: req.session.user!, tokens: req.session.tokens };
    await establishSession(req, () => { req.session.user = prev.user; req.session.tokens = prev.tokens; });
    res.json({ success: true, user: { email: result.user.email } });
  } catch (error) {
    console.error('[setup] admin claim failed:', (error as Error).message);
    res.status(500).json({ error: 'Failed to claim the administrator role' });
  }
});

router.post('/complete', devModeAuth, requirePermission('settings:write'), async (req, res) => {
  try {
    // Never close the setup without an administrator able to sign in (Lot C notion).
    if (!(await hasUsableAdmin())) return res.status(409).json({ error: 'No administrator can sign in with the current login settings', code: 'NO_USABLE_ADMIN' });
    // Without an ACME email no Let's Encrypt resolver is generated: HTTPS would fail silently.
    if (!(await getSettings()).acmeEmail) return res.status(409).json({ error: 'Set the ACME contact email first (certificates step)', code: 'ACME_EMAIL_REQUIRED' });
    const me = req.session!.user!;
    const at = await completeSetup({ id: me.dbUserId ?? me.id, email: me.email, ip: req.ip });
    res.json({ success: true, setupCompletedAt: at.toISOString() });
  } catch (error) {
    console.error('[setup] completion failed:', (error as Error).message);
    res.status(500).json({ error: 'Failed to complete setup' });
  }
});

return router;
}

export default createSetupRouter();
