import { Router } from 'express';
import { Issuer, generators } from 'openid-client';

const router = Router();

let keycloakClient = null;

// Get URLs from environment
const getServerHost = () => process.env.SERVER_HOST || 'localhost';
const getApiPort = () => process.env.API_PORT || '3000';
const getFrontendPort = () => process.env.FRONTEND_PORT || '23001';

const getApiUrl = () => process.env.VITE_API_URL || `http://${getServerHost()}:${getApiPort()}`;
const getFrontendUrl = () => process.env.FRONTEND_URL || `http://${getServerHost()}:${getFrontendPort()}`;

// Initialize Keycloak client
async function getKeycloakClient() {
  if (keycloakClient) return keycloakClient;

  if (process.env.KEYCLOAK_ENABLED !== 'true') {
    return null;
  }

  try {
    const issuer = await Issuer.discover(
      `${process.env.KEYCLOAK_URL}/realms/${process.env.KEYCLOAK_REALM}`
    );

    keycloakClient = new issuer.Client({
      client_id: process.env.KEYCLOAK_CLIENT_ID,
      client_secret: process.env.KEYCLOAK_CLIENT_SECRET,
      redirect_uris: [`${getApiUrl()}/api/auth/callback`],
      response_types: ['code']
    });

    return keycloakClient;
  } catch (error) {
    console.error('Failed to initialize Keycloak:', error);
    return null;
  }
}

// Login - redirect to Keycloak
router.get('/login', async (req, res) => {
  try {
    console.log('[Auth Login] Starting login flow...');
    console.log('[Auth Login] Session ID:', req.sessionID);
    console.log('[Auth Login] API URL:', getApiUrl());
    console.log('[Auth Login] Frontend URL:', getFrontendUrl());

    const client = await getKeycloakClient();

    if (!client) {
      // Dev mode - auto login
      console.log('[Auth Login] No Keycloak client, using dev mode');
      req.session.user = {
        id: 'dev-user',
        email: 'dev@local',
        name: 'Developer'
      };
      return res.redirect(getFrontendUrl());
    }

    const codeVerifier = generators.codeVerifier();
    const codeChallenge = generators.codeChallenge(codeVerifier);

    req.session.codeVerifier = codeVerifier;

    // Explicitly save session before redirect
    await new Promise((resolve, reject) => {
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
    const userinfo = await client.userinfo(tokenSet.access_token);
    console.log('[Auth Callback] User:', userinfo.email || userinfo.preferred_username);

    req.session.user = {
      id: userinfo.sub,
      email: userinfo.email,
      name: userinfo.name || userinfo.preferred_username
    };

    req.session.tokens = {
      access_token: tokenSet.access_token,
      refresh_token: tokenSet.refresh_token,
      expires_at: tokenSet.expires_at
    };

    res.redirect(getFrontendUrl());
  } catch (error) {
    console.error('[Auth Callback] Error:', error.message);
    console.error('[Auth Callback] Error name:', error.name);
    if (error.error) console.error('[Auth Callback] OAuth error:', error.error);
    if (error.error_description) console.error('[Auth Callback] OAuth error desc:', error.error_description);
    console.error('[Auth Callback] Full error:', error);

    // Include more detail in error redirect
    const errorType = error.error || 'auth_failed';
    res.redirect(`${getFrontendUrl()}/login?error=${errorType}`);
  }
});

// Check auth status
router.get('/check', (req, res) => {
  if (req.session.user) {
    res.json({
      authenticated: true,
      user: req.session.user
    });
  } else {
    res.json({ authenticated: false });
  }
});

// Get current user
router.get('/me', (req, res) => {
  if (!req.session.user) {
    return res.status(401).json({ error: 'Not authenticated' });
  }
  res.json(req.session.user);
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

    req.session.destroy();
    res.json({ success: true });
  } catch (error) {
    console.error('Logout error:', error);
    res.json({ success: true }); // Still logout locally
  }
});

export default router;
