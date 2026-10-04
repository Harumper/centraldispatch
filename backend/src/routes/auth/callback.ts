// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Keycloak OAuth callback (GET /api/auth/callback), extracted from routes/auth.ts (Q1):
 * same path, same state/PKCE verification, same session establishment and redirects.
 */
import { Router } from 'express';
import {
  getKeycloakConfig,
  syncUserFromKeycloak,
  getApiUrl,
  getFrontendUrl,
  handleCallback,
  fetchUserInfo,
} from './keycloak.js';
import { establishSession } from './session.js';
import { needsSetup } from '../../services/setupService.js';

const router = Router();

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

export default router;
