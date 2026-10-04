// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * App-wide rate limiting, recalibrated after the canvas recette locked the app out:
 * the old single 200/15min limiter counted the dashboard's LEGITIMATE read polling
 * (per-popover stats every 5 s, pending-changes, lists, SSE) and, once exhausted,
 * answered 429 to EVERYTHING — auth/check included — so the UI read "server
 * unreachable" and bounced to login.
 *
 * Principle: rate limiting protects against ABUSE (brute force, mutation floods),
 * never against by-design read polling.
 *  - READS (GET/HEAD/OPTIONS): a high runaway guard — a busy canvas legitimately
 *    makes thousands of calls per window.
 *  - WRITES (POST/PUT/PATCH/DELETE): the strict budget stays.
 *  - AVAILABILITY endpoints (health, auth/check, auth/me, auth/providers,
 *    setup/status): never limited — if they 429, the app looks dead.
 * The 10/15min login limiter (index.ts authLimiter) stays on top, unchanged.
 */
import rateLimit, { type RateLimitRequestHandler } from 'express-rate-limit';
import type { Request } from 'express';

export const WINDOW_MS = 15 * 60 * 1000;
export const READ_MAX = 3000;
export const WRITE_MAX = 200;

/** Polled by the UI to know whether the server/session is alive: a 429 here = "app dead". */
export const NEVER_LIMITED = new Set([
  '/api/health',
  '/api/auth/check',
  '/api/auth/me',
  '/api/auth/providers',
  '/api/setup/status',
]);

export const isReadMethod = (method: string): boolean =>
  method === 'GET' || method === 'HEAD' || method === 'OPTIONS';

export interface AppLimiters { readLimiter: RateLimitRequestHandler; writeLimiter: RateLimitRequestHandler }

export function createAppLimiters(opts: { windowMs?: number; readMax?: number; writeMax?: number } = {}): AppLimiters {
  const windowMs = opts.windowMs ?? WINDOW_MS;
  const common = { windowMs, standardHeaders: true as const, legacyHeaders: false };
  const readLimiter = rateLimit({
    ...common,
    max: opts.readMax ?? READ_MAX,
    skip: (req: Request) => !isReadMethod(req.method) || NEVER_LIMITED.has(req.path),
    message: { error: 'Too many requests, slow down the polling and try again shortly', code: 'RATE_LIMITED' },
  });
  const writeLimiter = rateLimit({
    ...common,
    max: opts.writeMax ?? WRITE_MAX,
    skip: (req: Request) => isReadMethod(req.method) || NEVER_LIMITED.has(req.path),
    message: { error: 'Too many write requests, please try again later', code: 'RATE_LIMITED' },
  });
  return { readLimiter, writeLimiter };
}
