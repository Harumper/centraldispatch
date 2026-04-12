import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import prisma from '../config/database.js';
import { getEffectiveRole, getPermissionsForRole } from '../middleware/roleAuth.js';
import { logAudit, AuditAction, AuditCategory } from '../utils/audit.js';
import {
  getKeycloakClient,
  syncUserFromKeycloak,
  getApiUrl,
  getFrontendUrl,
  generators
} from './auth/keycloak.js';
import { attemptEmergencyLogin } from '../services/emergencyAccess.js';

const router = Router();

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
    console.log('[Auth Login] Session ID:', req.sessionID);
    console.log('[Auth Login] API URL:', getApiUrl());
    console.log('[Auth Login] Frontend URL:', getFrontendUrl());

    const client = await getKeycloakClient();

    if (!client) {
      // Dev mode - auto login and sync dev user
      console.log('[Auth Login] No Keycloak client, using dev mode');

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
        console.log('[Auth Login] Created dev user in database');
      } else {
        await prisma.user.update({
          where: { id: devUser.id },
          data: {
            lastLoginAt: new Date(),
            loginCount: { increment: 1 }
          }
        });
      }

      req.session.user = {
        id: devUser.id,
        email: devUser.email,
        name: devUser.name ?? undefined,
        devMode: true,
        dbUserId: devUser.id
      };
      return res.redirect(getFrontendUrl());
    }

    const codeVerifier = generators.codeVerifier();
    const codeChallenge = generators.codeChallenge(codeVerifier);

    req.session.codeVerifier = codeVerifier;

    // Explicitly save session before redirect
    await new Promise<void>((resolve, reject) => {
      req.session.save((err) => {
        if (err) {
          console.error('[Auth Login] Session save error:', err);
          reject(err);
        } else {
          console.log('[Auth Login] Session saved with codeVerifier');
          resolve();
        }
      });
    });

    const authUrl = client.authorizationUrl({
      scope: 'openid email profile',
      code_challenge: codeChallenge,
      code_challenge_method: 'S256'
    });

    console.log('[Auth Login] Redirecting to Keycloak...');
    res.redirect(authUrl);
  } catch (error) {
    console.error('[Auth Login] Error:', error);
    res.status(500).json({ error: 'Authentication failed' });
  }
});

// OAuth callback
router.get('/callback', async (req, res) => {
  try {
    console.log('[Auth Callback] Starting callback processing...');
    console.log('[Auth Callback] Session ID:', req.sessionID);
    console.log('[Auth Callback] Has codeVerifier:', !!req.session?.codeVerifier);

    const client = await getKeycloakClient();

    if (!client) {
      console.log('[Auth Callback] No Keycloak client, redirecting to frontend');
      return res.redirect(getFrontendUrl());
    }

    const params = client.callbackParams(req);
    console.log('[Auth Callback] Callback params:', Object.keys(params));

    if (!req.session?.codeVerifier) {
      console.error('[Auth Callback] No codeVerifier in session! Session may have been lost.');
      return res.redirect(`${getFrontendUrl()}/login?error=session_lost`);
    }

    const callbackUrl = `${getApiUrl()}/api/auth/callback`;
    console.log('[Auth Callback] Using callback URL:', callbackUrl);

    const tokenSet = await client.callback(
      callbackUrl,
      params,
      { code_verifier: req.session.codeVerifier }
    );

    console.log('[Auth Callback] Token received, fetching user info...');
    const userinfo = await client.userinfo(tokenSet);
    console.log('[Auth Callback] User:', userinfo.email || userinfo.preferred_username);

    // Sync user to local database
    const clientIp = (req.headers['x-forwarded-for'] as string)?.split(',')[0] || req.ip || 'unknown';
    const { user: dbUser, keycloakRoles } = await syncUserFromKeycloak(userinfo, tokenSet, clientIp);

    // Check if user is allowed to login
    if (dbUser && dbUser.status === 'INACTIVE') {
      console.log('[Auth Callback] User is inactive:', userinfo.email);
      return res.redirect(`${getFrontendUrl()}/login?error=account_inactive`);
    }

    if (dbUser && dbUser.status === 'PENDING') {
      console.log('[Auth Callback] User is pending approval:', userinfo.email);
      return res.redirect(`${getFrontendUrl()}/login?error=pending_approval`);
    }

    req.session.user = {
      id: userinfo.sub,
      email: userinfo.email as string,
      name: userinfo.name || userinfo.preferred_username,
      roles: keycloakRoles,
      dbUserId: dbUser?.id
    };

    req.session.tokens = {
      access_token: tokenSet.access_token,
      refresh_token: tokenSet.refresh_token,
      expires_at: tokenSet.expires_at
    };

    res.redirect(getFrontendUrl());
  } catch (error: unknown) {
    const err = error as Record<string, string>;
    console.error('[Auth Callback] Error:', err.message);
    console.error('[Auth Callback] Error name:', err.name);
    if (err.error) console.error('[Auth Callback] OAuth error:', err.error);
    if (err.error_description) console.error('[Auth Callback] OAuth error desc:', err.error_description);
    console.error('[Auth Callback] Full error:', error);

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

      if (req.session.user.dbUserId) {
        const dbUser = await prisma.user.findUnique({
          where: { id: req.session.user.dbUserId }
        });

        if (dbUser && dbUser.status !== 'ACTIVE') {
          return res.json({
            authenticated: false,
            error: dbUser.status === 'PENDING' ? 'pending_approval' : 'account_inactive'
          });
        }
      }

      res.json({
        authenticated: true,
        user: {
          ...req.session.user,
          role,
          permissions
        }
      });
    } catch (error) {
      console.error('[Auth Check] Error:', error);
      res.json({
        authenticated: true,
        user: req.session.user
      });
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

    res.json({
      ...req.session.user,
      role,
      permissions
    });
  } catch (error) {
    console.error('[Auth Me] Error:', error);
    res.json(req.session.user);
  }
});

// Emergency local login (break glass)
router.post('/emergency-login', emergencyLimiter, async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password required' });
    }

    const result = await attemptEmergencyLogin(email, password);
    if (!result.success || !result.user) {
      return res.status(401).json({ error: result.error || 'Invalid credentials' });
    }

    // Create session
    req.session.user = {
      id: result.user.id,
      email: result.user.email,
      name: result.user.name ?? undefined,
      dbUserId: result.user.id,
      emergencyAccess: true,
    };

    // Audit log
    await logAudit({
      action: AuditAction.CREATE,
      category: AuditCategory.AUTH,
      resourceType: 'EmergencyAccess',
      resourceId: result.user.id,
      resourceName: 'Emergency Login',
      message: `BREAK GLASS: Emergency admin login from ${req.ip}`,
      userId: result.user.id,
    });

    // Fire-and-forget: notify all channels
    import('../services/notification/eventNotifiers.js').then(({ notifySystemError }) => {
      notifySystemError('Emergency Access', `BREAK GLASS: Emergency admin login activated from IP ${req.ip}`);
    }).catch(() => {});

    console.warn(`[EMERGENCY] Break glass login activated from ${req.ip}`);
    res.json({ success: true, user: { email: result.user.email, name: result.user.name } });
  } catch (error) {
    console.error('[Emergency Login] Error:', error);
    res.status(500).json({ error: 'Emergency login failed' });
  }
});

// Logout
router.post('/logout', async (req, res) => {
  try {
    const client = await getKeycloakClient();

    if (client && req.session.tokens?.access_token) {
      try {
        await client.revoke(req.session.tokens.access_token);
      } catch (e) {
        // Ignore revocation errors
      }
    }

    req.session.destroy(() => {});
    res.json({ success: true });
  } catch (error) {
    console.error('Logout error:', error);
    res.json({ success: true }); // Still logout locally
  }
});

export default router;
