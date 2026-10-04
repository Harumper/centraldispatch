// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Local login (email + password) and the public provider discovery endpoint.
 * Mounted under /api/auth (the authLimiter applies; /providers is skipped there).
 */
import { Router } from 'express';
import { isLocalAuthEnabled } from '../../config/secrets.js';
import { validateBody } from '../../middleware/validateBody.js';
import { LocalLoginSchema } from '../../schemas/auth.js';
import { attemptLocalLogin } from '../../services/localAuth.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';
import { establishSession } from './session.js';
import { isKeycloakUsable } from './keycloak.js';

const router = Router();

/**
 * Which login methods the UI should offer. Public: carries no secret. `keycloak` means
 * REALLY usable (enabled AND discovery answers — 3 s cap, failures cached 60 s);
 * `keycloakUnavailable` flags an enabled but unreachable Keycloak so the login page can
 * say so discreetly instead of showing a button that fails on click.
 */
router.get('/providers', async (_req, res) => {
  const enabled = process.env.KEYCLOAK_ENABLED === 'true';
  const keycloak = enabled && await isKeycloakUsable();
  res.json({ keycloak, keycloakUnavailable: enabled && !keycloak, local: isLocalAuthEnabled() });
});

router.post('/login/local', validateBody(LocalLoginSchema), async (req, res) => {
  if (!isLocalAuthEnabled()) {
    return res.status(403).json({ error: 'Local login is disabled', code: 'LOCAL_AUTH_DISABLED' });
  }
  try {
    const { email, password } = req.body as { email: string; password: string };
    const result = await attemptLocalLogin(email, password, req.ip);
    if (!result.ok) {
      // One status for every refusal; the code tells the UI what to say.
      return res.status(401).json({
        error: 'Authentication failed', code: result.code,
        ...(result.lockedUntil ? { lockedUntil: result.lockedUntil.toISOString() } : {}),
      });
    }
    const { user } = result;
    await establishSession(req, () => {
      req.session.user = { id: user.id, email: user.email, name: user.name ?? undefined, dbUserId: user.id, localAuth: true };
    });
    await logAudit({
      action: AuditAction.CREATE, category: AuditCategory.AUTH,
      resourceType: 'LocalLogin', resourceId: user.id, resourceName: user.email,
      userId: user.id, userEmail: user.email, userIp: req.ip ?? null, message: 'Local login',
    });
    res.json({ success: true, user: { email: user.email, name: user.name } });
  } catch (error) {
    console.error('[LocalAuth] Login error:', (error as Error).message);
    res.status(500).json({ error: 'Login failed' });
  }
});

export default router;
