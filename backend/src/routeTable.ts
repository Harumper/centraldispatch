// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * THE table of everything mounted under the API. index.ts mounts from it, and the
 * route-inventory test enumerates it — so the test sees exactly what is served, and the
 * delegation gate's allow-list can be checked against every registered route.
 * Opt-in modules are lazy loaders: a disabled module is never imported.
 */
import type { Router } from 'express';
import authRoutes from './routes/auth.js';
import setupRoutes from './routes/setup.js';
import healthRoutes from './routes/health.js';
import traefikRoutes from './routes/traefik.js';
import domainRoutes from './routes/domains.js';
import routeRoutes from './routes/routes.js';
import ovhRoutes from './routes/ovh.js';
import dnsRoutes from './routes/dns.js';
import systemRoutes from './routes/system.js';
import serviceRoutes from './routes/services.js';
import backendRoutes from './routes/backends.js';
import dynhostRoutes from './routes/dynhost.js';
import certificateRoutes from './routes/certificates.js';
import importRoutes from './routes/import.js';
import middlewareRoutes from './routes/middlewares.js';
import canvasRoutes from './routes/canvas.js';
import settingsRoutes from './routes/settings.js';
import notificationRoutes from './routes/notifications.js';
import containerUpdateRoutes from './routes/containerUpdates.js';
import usersRoutes from './routes/users.js';
import errorRoutes from './routes/errors.js';
import snapshotsRoutes from './routes/snapshots.js';
import metricsRoute from './routes/metrics.js';
import prometheusSdRoute from './routes/prometheusSd.js';

export interface Mount { prefix: string; router: Router }

/** Token-authenticated scrape endpoints (mounted before the session: no user session there). */
export const TOKEN_MOUNTS: Mount[] = [
  { prefix: '/metrics', router: metricsRoute },
  { prefix: '/prometheus-sd', router: prometheusSdRoute },
];

/** Public (or self-guarded) API routes. */
export const PUBLIC_MOUNTS: Mount[] = [
  { prefix: '/api/auth', router: authRoutes },
  { prefix: '/api/setup', router: setupRoutes },
  { prefix: '/api/health', router: healthRoutes },
];

/** Session-authenticated API routes. */
export const PROTECTED_MOUNTS: Mount[] = [
  { prefix: '/api/traefik', router: traefikRoutes },
  { prefix: '/api/domains', router: domainRoutes },
  { prefix: '/api/routes', router: routeRoutes },
  { prefix: '/api/ovh', router: ovhRoutes },
  { prefix: '/api/dns', router: dnsRoutes },
  { prefix: '/api/system', router: systemRoutes },
  { prefix: '/api/services', router: serviceRoutes },
  { prefix: '/api/backends', router: backendRoutes },
  { prefix: '/api/dynhost', router: dynhostRoutes },
  { prefix: '/api/certificates', router: certificateRoutes },
  { prefix: '/api/import', router: importRoutes },
  { prefix: '/api/middlewares', router: middlewareRoutes },
  { prefix: '/api/canvas', router: canvasRoutes },
  { prefix: '/api/settings', router: settingsRoutes },
  { prefix: '/api/notifications', router: notificationRoutes },
  { prefix: '/api/container-updates', router: containerUpdateRoutes },
  { prefix: '/api/users', router: usersRoutes },
  { prefix: '/api/errors', router: errorRoutes },
  { prefix: '/api/snapshots', router: snapshotsRoutes },
];

/** Opt-in modules (session-authenticated), loaded only when their flag is on. */
/** A module may also expose PUBLIC routes (no session): mounted under its prefix, before its protected router. */
export interface ModuleExports { router: Router; publicRoutes?: Mount[]; startBackground?: () => void }
export const MODULE_MOUNTS: Array<{ prefix: string; flag: 'vpn' | 'delegation'; load: () => Promise<ModuleExports> }> = [
  { prefix: '/api/vpn', flag: 'vpn', load: () => import('./modules/vpn/vpnModule.js') },
  { prefix: '/api/delegation', flag: 'delegation', load: () => import('./modules/delegation/delegationModule.js') },
];
