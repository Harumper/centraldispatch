/**
 * API Key Authentication Middleware
 * Authenticates requests using Bearer tokens (tm_sk_xxx format)
 */

import crypto from 'crypto';
import prisma from '../config/database.js';

/**
 * Authenticates a request via API Key (Bearer tm_sk_xxx)
 * Attaches apiKey object to req if valid
 */
export async function apiKeyAuth(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader?.startsWith('Bearer ')) {
    return res.status(401).json({
      error: 'Authorization header required',
      format: 'Bearer tm_sk_...',
      code: 'AUTH_REQUIRED'
    });
  }

  const token = authHeader.slice(7); // Remove "Bearer "

  if (!token.startsWith('tm_sk_')) {
    return res.status(401).json({
      error: 'Invalid API key format',
      expected: 'tm_sk_...',
      code: 'INVALID_FORMAT'
    });
  }

  // Hash the token for comparison
  const hash = crypto.createHash('sha256').update(token).digest('hex');

  try {
    const apiKey = await prisma.apiKey.findUnique({
      where: { keyHash: hash }
    });

    if (!apiKey) {
      return res.status(401).json({
        error: 'Invalid API key',
        code: 'INVALID_KEY'
      });
    }

    if (!apiKey.isActive) {
      return res.status(401).json({
        error: 'API key is disabled',
        code: 'KEY_DISABLED'
      });
    }

    if (apiKey.expiresAt && apiKey.expiresAt < new Date()) {
      return res.status(401).json({
        error: 'API key has expired',
        expiredAt: apiKey.expiresAt,
        code: 'KEY_EXPIRED'
      });
    }

    // Check IP restriction
    if (apiKey.allowedIps.length > 0) {
      const clientIp = getClientIp(req);

      if (!apiKey.allowedIps.includes(clientIp)) {
        return res.status(403).json({
          error: 'IP not allowed for this API key',
          yourIp: clientIp,
          code: 'IP_NOT_ALLOWED'
        });
      }
    }

    // Update usage stats (async, non-blocking)
    updateUsageStats(apiKey.id, getClientIp(req));

    // Attach API key info to request
    req.apiKey = apiKey;

    next();
  } catch (error) {
    console.error('API Key auth error:', error);
    return res.status(500).json({
      error: 'Authentication error',
      code: 'AUTH_ERROR'
    });
  }
}

/**
 * Middleware to require specific scopes
 * @param {...string} requiredScopes - Scopes required for access
 */
export function requireScope(...requiredScopes) {
  return (req, res, next) => {
    const keyScopes = req.apiKey?.scopes || [];

    // 'export:read' grants access to all export endpoints
    if (keyScopes.includes('export:read')) {
      return next();
    }

    // Check if any required scope is granted
    const hasScope = requiredScopes.some(s => keyScopes.includes(s));

    if (!hasScope) {
      return res.status(403).json({
        error: 'Insufficient permissions',
        required: requiredScopes,
        granted: keyScopes,
        code: 'INSUFFICIENT_SCOPE'
      });
    }

    next();
  };
}

/**
 * Optional API key auth - doesn't fail if no key provided
 * Useful for endpoints that support both session and API key auth
 */
export async function optionalApiKeyAuth(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader?.startsWith('Bearer tm_sk_')) {
    return next();
  }

  // Delegate to main auth
  return apiKeyAuth(req, res, next);
}

/**
 * Get client IP from request (handles proxies)
 */
function getClientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (forwarded) {
    return forwarded.split(',')[0].trim();
  }

  const realIp = req.headers['x-real-ip'];
  if (realIp) {
    return realIp;
  }

  // Remove IPv6 prefix for IPv4-mapped addresses
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  return ip.replace('::ffff:', '');
}

/**
 * Update API key usage statistics (async)
 */
async function updateUsageStats(keyId, ip) {
  try {
    await prisma.apiKey.update({
      where: { id: keyId },
      data: {
        lastUsedAt: new Date(),
        lastUsedIp: ip,
        usageCount: { increment: 1 }
      }
    });
  } catch (error) {
    // Log but don't fail the request
    console.error('Failed to update API key stats:', error.message);
  }
}

export default {
  apiKeyAuth,
  requireScope,
  optionalApiKeyAuth
};
