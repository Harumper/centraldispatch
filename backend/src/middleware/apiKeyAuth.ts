/**
 * API Key Authentication Middleware
 * Authenticates requests using Bearer tokens (tm_sk_xxx format)
 */

import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import prisma from '../config/database.js';
import type { AuthenticatedRequest } from '../types/api.js';

/**
 * Authenticates a request via API Key (Bearer tm_sk_xxx)
 * Attaches apiKey object to req if valid
 */
export async function apiKeyAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;

  if (!authHeader?.startsWith('Bearer ')) {
    res.status(401).json({
      error: 'Authorization header required',
      format: 'Bearer tm_sk_...',
      code: 'AUTH_REQUIRED'
    });
    return;
  }

  const token = authHeader.slice(7); // Remove "Bearer "

  if (!token.startsWith('tm_sk_')) {
    res.status(401).json({
      error: 'Invalid API key format',
      expected: 'tm_sk_...',
      code: 'INVALID_FORMAT'
    });
    return;
  }

  // Hash the token for comparison
  const hash = crypto.createHash('sha256').update(token).digest('hex');

  try {
    const apiKey = await prisma.apiKey.findUnique({
      where: { keyHash: hash }
    });

    if (!apiKey) {
      res.status(401).json({
        error: 'Invalid API key',
        code: 'INVALID_KEY'
      });
      return;
    }

    if (!apiKey.isActive) {
      res.status(401).json({
        error: 'API key is disabled',
        code: 'KEY_DISABLED'
      });
      return;
    }

    if (apiKey.expiresAt && apiKey.expiresAt < new Date()) {
      res.status(401).json({
        error: 'API key has expired',
        expiredAt: apiKey.expiresAt,
        code: 'KEY_EXPIRED'
      });
      return;
    }

    // Check IP restriction
    if (apiKey.allowedIps.length > 0) {
      const clientIp = getClientIp(req);

      if (!apiKey.allowedIps.includes(clientIp)) {
        res.status(403).json({
          error: 'IP not allowed for this API key',
          yourIp: clientIp,
          code: 'IP_NOT_ALLOWED'
        });
        return;
      }
    }

    // Update usage stats (async, non-blocking)
    updateUsageStats(apiKey.id, getClientIp(req));

    // Attach API key info to request
    req.apiKey = apiKey;

    next();
  } catch (error: unknown) {
    console.error('API Key auth error:', error);
    res.status(500).json({
      error: 'Authentication error',
      code: 'AUTH_ERROR'
    });
    return;
  }
}

/**
 * Middleware factory to require specific scopes
 * @param requiredScopes - Scopes required for access
 */
export function requireScope(...requiredScopes: string[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const keyScopes = req.apiKey?.scopes || [];

    // 'export:read' grants access to all export endpoints
    if (keyScopes.includes('export:read')) {
      return next();
    }

    // Check if any required scope is granted
    const hasScope = requiredScopes.some(s => keyScopes.includes(s));

    if (!hasScope) {
      res.status(403).json({
        error: 'Insufficient permissions',
        required: requiredScopes,
        granted: keyScopes,
        code: 'INSUFFICIENT_SCOPE'
      });
      return;
    }

    next();
  };
}

/**
 * Optional API key auth - doesn't fail if no key provided
 * Useful for endpoints that support both session and API key auth
 */
export async function optionalApiKeyAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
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
function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (forwarded) {
    const forwardedStr = Array.isArray(forwarded) ? forwarded[0] : forwarded;
    return forwardedStr.split(',')[0].trim();
  }

  const realIp = req.headers['x-real-ip'];
  if (realIp) {
    return Array.isArray(realIp) ? realIp[0] : realIp;
  }

  // Remove IPv6 prefix for IPv4-mapped addresses
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  return ip.replace('::ffff:', '');
}

/**
 * Update API key usage statistics (async)
 */
async function updateUsageStats(keyId: string, ip: string): Promise<void> {
  try {
    await prisma.apiKey.update({
      where: { id: keyId },
      data: {
        lastUsedAt: new Date(),
        lastUsedIp: ip,
        usageCount: { increment: 1 }
      }
    });
  } catch (error: unknown) {
    // Log but don't fail the request
    const message = error instanceof Error ? error.message : String(error);
    console.error('Failed to update API key stats:', message);
  }
}

export default {
  apiKeyAuth,
  requireScope,
  optionalApiKeyAuth
};
