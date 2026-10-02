// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Access gate for the scrape endpoints (/metrics, /prometheus-sd).
 *
 * They are mounted before the session/rate-limit stack (a scraper cannot log
 * in and polls every ~15 s), which left them fully anonymous: every hit ran
 * eight Prisma queries and /prometheus-sd exposed the internal topology.
 *
 * FAIL-CLOSED, two explicit modes:
 *   - METRICS_TOKEN set  → `Authorization: Bearer <token>` required
 *     (Prometheus: `authorization: { credentials: "<token>" }`).
 *   - METRICS_PUBLIC=true → anonymous access, an explicit opt-in for a scraper
 *     on a trusted network.
 *   - neither             → 403 with a hint; nothing is computed.
 * The check runs before any DB work, so an unauthenticated scrape costs nothing.
 */
import type { Request, Response, NextFunction } from 'express';
import { timingSafeEqual } from 'crypto';

export type MetricsAccessMode = 'token' | 'public' | 'closed';

export function metricsAccessMode(env: NodeJS.ProcessEnv = process.env): MetricsAccessMode {
  if (env.METRICS_TOKEN) return 'token';
  if (env.METRICS_PUBLIC === 'true') return 'public';
  return 'closed';
}

function bearerMatches(header: string | undefined, token: string): boolean {
  if (!header || !header.startsWith('Bearer ')) return false;
  const presented = Buffer.from(header.slice(7).trim());
  const expected = Buffer.from(token);
  return presented.length === expected.length && timingSafeEqual(presented, expected);
}

export function metricsAuth(req: Request, res: Response, next: NextFunction): void {
  const mode = metricsAccessMode();
  if (mode === 'public') return next();
  if (mode === 'closed') {
    res.status(403).json({ error: 'Scrape endpoints are disabled: set METRICS_TOKEN (recommended) or METRICS_PUBLIC=true' });
    return;
  }
  if (!bearerMatches(req.headers.authorization, process.env.METRICS_TOKEN!)) {
    res.set('WWW-Authenticate', 'Bearer realm="metrics"');
    res.status(401).json({ error: 'Invalid or missing metrics token' });
    return;
  }
  next();
}
