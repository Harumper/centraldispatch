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
    const client = await getKeycloakClient();

    if (!client) {
      // Dev mode - auto login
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

    const authUrl = client.authorizationUrl({
      scope: 'openid email profile',
      code_challenge: codeChallenge,
      code_challenge_method: 'S256'
    });

    res.redirect(authUrl);
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Authentication failed' });
  }
});

// OAuth callback
router.get('/callback', async (req, res) => {
  try {
    const client = await getKeycloakClient();

    if (!client) {
      return res.redirect(getFrontendUrl());
    }

    const params = client.callbackParams(req);
    const tokenSet = await client.callback(
      `${getApiUrl()}/api/auth/callback`,
      params,
      { code_verifier: req.session.codeVerifier }
    );

    const userinfo = await client.userinfo(tokenSet.access_token);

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
    console.error('Callback error:', error);
    res.redirect(`${getFrontendUrl()}/login?error=auth_failed`);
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
