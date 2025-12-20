/**
 * Authentication Middleware
 * Protects API routes by requiring a valid session
 */

/**
 * Require authentication for a route
 * Returns 401 if user is not authenticated
 */
export function requireAuth(req, res, next) {
  // Check if user session exists
  if (!req.session?.user) {
    return res.status(401).json({
      error: 'Authentication required',
      code: 'AUTH_REQUIRED'
    });
  }
  next();
}

/**
 * Optional authentication - attaches user to request if available
 * Does not block unauthenticated requests
 */
export function optionalAuth(req, res, next) {
  // User info is already attached via session middleware
  // Just continue
  next();
}

/**
 * Check if Keycloak is enabled
 * In dev mode (Keycloak disabled), auto-create session on first request
 */
export function devModeAuth(req, res, next) {
  const keycloakEnabled = process.env.KEYCLOAK_ENABLED === 'true';

  // If Keycloak is enabled, require proper auth
  if (keycloakEnabled) {
    return requireAuth(req, res, next);
  }

  // Dev mode: auto-create session if not exists
  if (!req.session?.user) {
    req.session.user = {
      id: 'dev-user',
      email: 'dev@localhost',
      name: 'Developer (Dev Mode)',
      devMode: true
    };
  }

  next();
}

export default {
  requireAuth,
  optionalAuth,
  devModeAuth
};
