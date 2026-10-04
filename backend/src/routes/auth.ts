// SPDX-License-Identifier: AGPL-3.0-or-later
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import prisma from '../config/database.js';
import { getEffectiveRole, getPermissionsForRole } from '../middleware/roleAuth.js';
import { logAudit, AuditAction, AuditCategory } from '../utils/audit.js';
import {
  getKeycloakConfig,
  syncUserFromKeycloak,
  getApiUrl,
  getFrontendUrl,
  generateCodeVerifier,
  generateState,
  generateCodeChallenge,
  buildAuthorizationUrl,
  handleCallback,
  fetchUserInfo,
  revokeToken,
} from './auth/keycloak.js';
import { attemptEmergencyLogin } from '../services/emergencyAccess.js';
import { isDevAutoLoginActive } from '../middleware/auth.js';
import { validateBody } from '../middleware/validateBody.js';
import { EmergencyLoginSchema } from '../schemas/auth.js';
import { establishSession } from './auth/session.js';
import localAuthRoutes from './auth/local.js';
import keycloakDiagnoseRoutes from './auth/diagnose.js';
import { needsSetup } from '../services/setupService.js';

const router = Router();

// Local login (POST /login/local) + provider discovery (GET /providers)
router.use(localAuthRoutes);
// Keycloak diagnostic (POST /keycloak/diagnose, admin-only)
router.use(keycloakDiagnoseRoutes);

// Strict rate limit for emergency login: 3 attempts per 15 minutes per IP
const emergencyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 3,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many emergency login attempts, please try again later' },
});

// Login - redirect to Keycloak
router.get('/login', async (req, res) => {
  try {
    console.log('[Auth Login] Starting login flow...');

    const config = await getKeycloakConfig();

    if (!config) {
      // No Keycloak configured. FAIL-CLOSED: only auto-login when the dedicated
      // dev backdoor is explicitly enabled — otherwise refuse rather than hand
      // out an unauthenticated ADMIN session (mirrors devModeAuth).
      if (!isDevAutoLoginActive()) {
        console.warn('[Auth Login] No Keycloak config and dev auto-login disabled — refusing to auto-login.');
        return res.redirect(`${getFrontendUrl()}/login?error=auth_not_configured`);
      }

      // Dev mode - auto login and sync dev user
      console.warn('[Auth Login] ⚠️  DEV AUTO-LOGIN ACTIVE — creating an ADMIN session WITHOUT authentication. NEVER enable ALLOW_DEV_AUTOLOGIN on a production or exposed instance.');

      let devUser = await prisma.user.findUnique({
        where: { email: 'dev@local' }
      });

      if (!devUser) {
        devUser = await prisma.user.create({
          data: {
            email: 'dev@local',
            name: 'Developer (Dev Mode)',
            role: 'ADMIN',
            status: 'ACTIVE',
            useKeycloakRole: false,
            lastLoginAt: new Date(),
            loginCount: 1
          }
        });
      } else {
        await prisma.user.update({
          where: { id: devUser.id },
          data: { lastLoginAt: new Date(), loginCount: { increment: 1 } }
        });
      }

      req.session.user = {
        id: devUser.id, email: devUser.email,
        name: devUser.name ?? undefined, devMode: true, dbUserId: devUser.id
      };
      return res.redirect(getFrontendUrl());
    }

    const codeVerifier = generateCodeVerifier();
    const codeChallenge = await generateCodeChallenge(codeVerifier);
    const state = generateState();

    req.session.codeVerifier = codeVerifier;
    req.session.oauthState = state;

    await new Promise<void>((resolve, reject) => {
      req.session.save((err) => {
        if (err) reject(err); else resolve();
      });
    });

    const authUrl = buildAuthorizationUrl(config, codeChallenge, state);

    console.log('[Auth Login] Redirecting to Keycloak...');
    res.redirect(authUrl.href);
  } catch (error) {
    console.error('[Auth Login] Error:', error);
    res.status(500).json({ error: 'Authentication failed' });
  }
});

// OAuth callback
router.get('/callback', async (req, res) => {
  try {
    console.log('[Auth Callback] Starting callback processing...');

    const config = await getKeycloakConfig();

    if (!config) {
      return res.redirect(getFrontendUrl());
    }

    if (!req.session?.codeVerifier || !req.session?.oauthState) {
      console.error('[Auth Callback] No codeVerifier/state in session!');
      return res.redirect(`${getFrontendUrl()}/login?error=session_lost`);
    }

    const callbackUrl = new URL(`${getApiUrl()}/api/auth/callback`);
    // Append the query params from the callback request
    for (const [key, val] of Object.entries(req.query)) {
      if (val) callbackUrl.searchParams.set(key, String(val));
    }

    const tokenResponse = await handleCallback(config, callbackUrl, req.session.codeVerifier, req.session.oauthState);
    // Both are single-use: consumed, whatever happens next.
    delete req.session.codeVerifier;
    delete req.session.oauthState;

    console.log('[Auth Callback] Token received, fetching user info...');
    const userinfo = await fetchUserInfo(config, tokenResponse.access_token);
    console.log('[Auth Callback] User:', userinfo.email || userinfo.preferred_username);

    // req.ip only: the API is reached directly (no trust proxy), so a hand-read
    // X-Forwarded-For would be attacker-controlled.
    const clientIp = req.ip || 'unknown';
    const { user: dbUser, keycloakRoles, refused } = await syncUserFromKeycloak(
      userinfo as Record<string, unknown> & { sub: string },
      {
        access_token: tokenResponse.access_token,
        refresh_token: tokenResponse.refresh_token as string | undefined,
        expires_at: tokenResponse.expires_in ? Math.floor(Date.now() / 1000) + tokenResponse.expires_in : undefined,
      },
      clientIp,
    );

    // Unsafe link (unverified email / account owned by another identity): no session at all.
    if (refused) return res.redirect(`${getFrontendUrl()}/login?error=${refused}`);
    if (dbUser && dbUser.status === 'INACTIVE') {
      return res.redirect(`${getFrontendUrl()}/login?error=account_inactive`);
    }
    // First run: a pending account gets a session that can do nothing but claim admin with the install token.
    const claimSetup = dbUser?.status === 'PENDING' && await needsSetup();
    if (dbUser && dbUser.status === 'PENDING' && !claimSetup) {
      return res.redirect(`${getFrontendUrl()}/login?error=pending_approval`);
    }

    // codeVerifier was consumed above; nothing else from the pre-login session
    // is needed, so it is dropped with the old id.
    await establishSession(req, () => {
      req.session.user = {
        id: (userinfo as { sub: string }).sub,
        email: String(userinfo.email ?? '').trim().toLowerCase(),
        name: (userinfo.name || userinfo.preferred_username) as string | undefined,
        roles: keycloakRoles,
        dbUserId: dbUser?.id
      };
      req.session.tokens = {
        access_token: tokenResponse.access_token,
        refresh_token: tokenResponse.refresh_token as string | undefined,
        expires_at: tokenResponse.expires_in ? Math.floor(Date.now() / 1000) + tokenResponse.expires_in : undefined,
      };
    });

    res.redirect(claimSetup ? `${getFrontendUrl()}/setup` : getFrontendUrl());
  } catch (error: unknown) {
    const err = error as Record<string, string>;
    console.error('[Auth Callback] Error:', err.message || error);
    const errorType = err.error || 'auth_failed';
    res.redirect(`${getFrontendUrl()}/login?error=${errorType}`);
  }
});

// Check auth status
router.get('/check', async (req, res) => {
  if (req.session.user) {
    try {
      const role = await getEffectiveRole(req.session.user);
      const permissions = getPermissionsForRole(role || 'VIEWER');

      let account: { hasLocalPassword?: boolean; hasKeycloak?: boolean; mustChangePassword?: boolean; onboardingDone?: boolean; checklistHidden?: boolean } = {};
      if (req.session.user.dbUserId) {
        const dbUser = await prisma.user.findUnique({ where: { id: req.session.user.dbUserId } });
        if (dbUser && dbUser.status !== 'ACTIVE') {
          return res.json({
            authenticated: false,
            error: dbUser.status === 'PENDING' ? 'pending_approval' : 'account_inactive'
          });
        }
        // Local-account facts for the UI (password form / forced change); the hash itself never leaves.
        if (dbUser) account = { hasLocalPassword: !!dbUser.passwordHash, hasKeycloak: !!dbUser.keycloakId, mustChangePassword: dbUser.mustChangePassword, onboardingDone: !!dbUser.onboardingDoneAt, checklistHidden: !!dbUser.checklistHiddenAt };
      }

      res.json({ authenticated: true, user: { ...req.session.user, role, permissions, ...account } });
    } catch (error) {
      console.error('[Auth Check] Error:', error);
      res.json({ authenticated: true, user: req.session.user });
    }
  } else {
    res.json({ authenticated: false });
  }
});

// Get current user
router.get('/me', async (req, res) => {
  if (!req.session.user) {
    return res.status(401).json({ error: 'Not authenticated' });
  }
  try {
    const role = await getEffectiveRole(req.session.user);
    const permissions = getPermissionsForRole(role || 'VIEWER');
    res.json({ ...req.session.user, role, permissions });
  } catch (error) {
    console.error('[Auth Me] Error:', error);
    res.json(req.session.user);
  }
});

// Emergency local login (break glass)
router.post('/emergency-login', emergencyLimiter, validateBody(EmergencyLoginSchema), async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password required' });
    }

    const result = await attemptEmergencyLogin(email, password);
    if (!result.success || !result.user) {
      return res.status(401).json({ error: result.error || 'Invalid credentials' });
    }

    await establishSession(req, () => {
      req.session.user = {
        id: result.user!.id, email: result.user!.email,
        name: result.user!.name ?? undefined, dbUserId: result.user!.id,
        emergencyAccess: true,
      };
    });

    await logAudit({
      action: AuditAction.CREATE, category: AuditCategory.AUTH,
      resourceType: 'EmergencyAccess', resourceId: result.user.id,
      resourceName: 'Emergency Login',
      message: `BREAK GLASS: Emergency admin login from ${req.ip}`,
      userId: result.user.id,
    });

    // Fire-and-forget, but RETURN the promise so a notifier failure is caught
    // instead of surfacing as an unhandled rejection.
    import('../services/notification/eventNotifiers.js')
      .then(({ notifySystemError }) => notifySystemError('Emergency Access', `BREAK GLASS: Emergency admin login activated from IP ${req.ip}`))
      .catch(() => {});

    console.warn(`[EMERGENCY] Break glass login activated from ${req.ip}`);
    res.json({ success: true, user: { email: result.user.email, name: result.user.name } });
  } catch (error) {
    console.error('[Emergency Login] Error:', error);
    res.status(500).json({ error: 'Emergency login failed' });
  }
});

// Logout
router.post('/logout', async (req, res) => {
  // Best-effort Keycloak revocation. Log on failure but still invalidate the
  // server-side session and clear the cookie so the user is effectively out.
  try {
    const config = await getKeycloakConfig();
    if (config && req.session.tokens?.access_token) {
      await revokeToken(config, req.session.tokens.access_token);
    }
  } catch (error) {
    console.error('[logout] Keycloak token revocation failed:', (error as Error).message);
  }

  await new Promise<void>(resolve => {
    req.session.destroy(err => {
      if (err) console.error('[logout] session destroy failed:', err.message);
      resolve();
    });
  });

  res.clearCookie('connect.sid', { path: '/' });
  res.json({ success: true });
});

export default router;
