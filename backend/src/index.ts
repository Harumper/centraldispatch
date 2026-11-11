// SPDX-License-Identifier: AGPL-3.0-or-later
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import pg from 'pg';
import crypto from 'crypto';
import { readFileSync } from 'fs';
import dotenv from 'dotenv';
import rateLimit from 'express-rate-limit';

// Config
import { validateSecrets } from './config/secrets.js';

// Middleware
import { devModeAuth } from './middleware/auth.js';
import { metricsAuth } from './middleware/metricsAuth.js';
import { errorHandler } from './middleware/errorHandler.js';
import { createAppLimiters } from './middleware/rateLimiting.js';
import { isVpnEnabled, isDelegationEnabled } from './utils/features.js';

// Routes
import { ACME_MOUNTS, TOKEN_MOUNTS, PUBLIC_MOUNTS, PROTECTED_MOUNTS, MODULE_MOUNTS, MASTER_HA_MOUNT } from './routeTable.js';
import { clientGate } from './middleware/clientGate.js';
import { loadEeModule } from './eeRegistry.js';

// Services
import { initScheduler } from './services/schedulerService.js';
import middlewareService from './services/middlewareService.js';
import { startArchiveCleanup } from './services/archiveCleanup.js';
import { startHealthCheckScheduler } from './services/healthCheckScheduler.js';
import { metricsMiddleware } from './middleware/metrics.js';

// Config
dotenv.config();

// Fail fast on missing / weak secrets before any route is registered.
validateSecrets();

const app = express();
// The UI's nginx is the single entry point in front of /api (1 hop). Without this,
// req.ip is nginx's address: per-IP rate limits become global and lastLoginIp is wrong.
// TRUST_PROXY_HOPS adjusts the hop count for an extra proxy; 0 = no proxy (dev direct).
const trustProxyHops = Number.parseInt(process.env.TRUST_PROXY_HOPS ?? '1', 10);
app.set('trust proxy', Number.isNaN(trustProxyHops) || trustProxyHops < 0 ? 1 : trustProxyHops);
// Internal port (inside container) - different from API_PORT which is external
const PORT = process.env.INTERNAL_PORT || 3000;
const useSecureCookies = process.env.SECURE_COOKIES === 'true'; // Explicit opt-in for HTTPS

// Validate critical environment variables in production
if (process.env.NODE_ENV === 'production') {
  if (!process.env.ENCRYPTION_KEY) {
    throw new Error('CRITICAL: ENCRYPTION_KEY must be set in production (used for encrypting secrets at rest)');
  }
  if (!process.env.FRONTEND_URL) {
    console.warn('⚠ WARNING: FRONTEND_URL not set — CORS will use default localhost origin');
  }
}

// Session secret validation
const sessionSecret: string = (() => {
  const secret = process.env.SESSION_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('CRITICAL: SESSION_SECRET must be set in production');
    }
    const generated = crypto.randomBytes(32).toString('hex');
    console.warn('⚠ CRITICAL: SESSION_SECRET not set — using random secret (sessions will not survive restarts). Set SESSION_SECRET in .env');
    return generated;
  }
  return secret;
})();

// PostgreSQL session store
const PgSession = connectPgSimple(session);
const pgPool = new pg.Pool({
  connectionString: process.env.DATABASE_URL
});

// ===========================================
// Middleware
// ===========================================

// Security headers
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "data:", "blob:"],
      connectSrc: ["'self'", "ws:", "wss:"],
      fontSrc: ["'self'"],
    }
  },
  crossOriginResourcePolicy: { policy: "cross-origin" },
  crossOriginOpenerPolicy: false,
  crossOriginEmbedderPolicy: false,
  strictTransportSecurity: {
    maxAge: 31536000,
    includeSubDomains: true,
  },
}));

app.use(cors({
  origin: process.env.FRONTEND_URL || `http://${process.env.SERVER_HOST || 'localhost'}:${process.env.FRONTEND_PORT || '23001'}`,
  credentials: true
}));

// Read/write split (middleware/rateLimiting.ts): the old single 200/15min limiter made
// normal canvas polling exhaust the quota and 429 the whole app, auth/check included.
const { readLimiter, writeLimiter } = createAppLimiters();

// Auth rate limiter: 10 login/logout attempts per 15 minutes per IP.
// Applied only to sensitive endpoints (login, callback, logout), NOT to /check
// which is polled by the frontend to detect session expiry.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  // /keycloak/* is admin-gated (settings:write): config tests must not burn login attempts.
  skip: (req) => req.path === '/check' || req.path === '/me' || req.path === '/providers' || req.path.startsWith('/keycloak/'),
  message: { error: 'Too many authentication attempts, please try again later' }
});

// Prometheus scrape endpoints — before the rate limiter (a scraper polls every
// ~15 s and cannot log in), gated by metricsAuth: bearer token, explicit
// METRICS_PUBLIC opt-in, or 403 (see middleware/metricsAuth.ts).
for (const m of TOKEN_MOUNTS) app.use(m.prefix, metricsAuth, m.router);
// Certificate socle: HTTP-01 answers — anonymous, before the limiters (multi-vantage validation).
for (const m of ACME_MOUNTS) app.use(m.prefix, m.router);
app.use(metricsMiddleware);

app.use(readLimiter);
app.use(writeLimiter);
app.use(morgan(process.env.NODE_ENV === 'production' ? 'tiny' : 'dev'));
app.use(express.json({ limit: '10mb' }));
app.use(cookieParser());

app.use(session({
  store: new PgSession({
    pool: pgPool,
    tableName: 'user_sessions',
    createTableIfMissing: true
  }),
  secret: sessionSecret,
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: useSecureCookies, // Only true when HTTPS is configured (SECURE_COOKIES=true)
    httpOnly: true,
    maxAge: 2 * 60 * 60 * 1000, // 2 hours
    sameSite: 'lax' // Allow cookies on OAuth redirects
  }
}));

// ===========================================
// Delegation — FAIL-CLOSED gate, before EVERY route below: a CLIENT session only reaches
// its allow-list (middleware/clientGate.ts); other roles pass untouched.
// ===========================================
app.use(clientGate);

// ===========================================
// Public Routes (no auth required)
// ===========================================

// Auth routes — public for login/logout (stricter rate limit); setup: public status +
// token-guarded first admin (own limiter inside); health: monitoring.
for (const m of PUBLIC_MOUNTS) {
  if (m.prefix === '/api/auth') app.use(m.prefix, authLimiter, m.router);
  else app.use(m.prefix, m.router);
}

// ===========================================
// Protected Routes (auth required)
// ===========================================

// Apply authentication middleware to all protected routes (routeTable.ts)
for (const m of PROTECTED_MOUNTS) app.use(m.prefix, devModeAuth, m.router);

// Opt-in modules: a disabled module is never even imported.
const moduleOn = { vpn: isVpnEnabled(), delegation: isDelegationEnabled() };
for (const m of MODULE_MOUNTS.filter((x) => moduleOn[x.name])) {
  const mod = await loadEeModule(m.name);
  if (!mod) {
    console.warn(`[Core] ${m.name.toUpperCase()}_ENABLED is set but the ${m.name} module is not available in this edition — ignored.`);
    continue;
  }
  for (const pub of mod.publicRoutes ?? []) app.use(`${m.prefix}${pub.prefix}`, pub.router);
  for (const extra of mod.protectedMounts ?? []) app.use(extra.prefix, devModeAuth, extra.router);
  app.use(m.prefix, devModeAuth, mod.router);
  mod.startBackground?.();
}
// ee Master HA: its hooks registered whenever this edition carries it — inert until enabled by its CLI
// (masterReplicas ≥ 2); absent → the single Master, unchanged. Lot UI-4c: its read-only state route
// (+ the admin edge recreate) under /api/master-ha.
const masterHaModule = await loadEeModule(MASTER_HA_MOUNT.name);
if (masterHaModule) app.use(MASTER_HA_MOUNT.prefix, devModeAuth, masterHaModule.router);

// ===========================================
// Error Handlers
// ===========================================

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

// Error handler — generic 500s outside dev (middleware/errorHandler.ts)
app.use(errorHandler);

// ===========================================
// Start Server
// ===========================================

/** The banner's version, read from package.json (../ from src/ and from dist/ alike) — never hard-coded again. */
const { version: APP_PKG_VERSION } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };

/** Settles once the start-up sequence and its background tasks are done — the in-band test runner awaits it,
 * so no start-up import runs after the test file that booted the app (they used to fail the NEXT file). */
let markStartupSettled: () => void = () => {};
export const startupSettled = new Promise<void>((resolve) => { markStartupSettled = resolve; });

app.listen(Number(PORT), '0.0.0.0', async () => {
  const authMode = process.env.KEYCLOAK_ENABLED === 'true'
    ? 'Keycloak SSO'
    : 'Session (login required)';

  console.log(`
╔═══════════════════════════════════════════╗
║     ${`Traefik Manager API v${APP_PKG_VERSION}`.padEnd(38)}║
║     Running on port ${PORT}                  ║
║     Auth: ${authMode.padEnd(29)}║
╚═══════════════════════════════════════════╝
  `);

  // Push current DNS forwarders to Technitium and keep them in sync with
  // any future AppSettings change.
  const { initForwardersSync } = await import('./services/dns/forwardersSync.js');
  await initForwardersSync();
  // Split-DNS S6: local suffixes come from AppSettings.dnsLocalSuffixes (live-updated).
  const { initLocalSuffixes } = await import('./services/dns/localSuffixes.js');
  await initLocalSuffixes();
  // First run: mark pre-wizard installs as set up, then print the install token while no
  // administrator exists (see services/setupService).
  const { announceInstallToken, stampExistingInstall } = await import('./services/setupService.js');
  try { await stampExistingInstall(); } catch (error) { console.error('[setup] Existing-install check failed:', (error as Error).message); }
  // Lockout safety: warn (never block) when no admin can sign in with the current flags.
  try { await (await import('./utils/adminUsable.js')).warnAboutLockout(); } catch (error) { console.error('[lockout] check failed:', (error as Error).message); }
  await announceInstallToken();

  // Initialize scheduled tasks (DynHost, etc.)
  await initScheduler();

  // Lot UI-2b: a Master switch / import left running by the last stop is failed, never silently resumed
  const masterJobsCheck = import('./services/certManager/masterJobs.js').then(({ failInterruptedApiJobs }) => failInterruptedApiJobs())
    .catch((error) => console.error('[MasterSwitch] Start-up check not run:', (error as Error).message));

  // Lot CM: the cert-manager container (cd-certs, the certificate engine) — ensured, never replaced destructively
  const certManagerBootstrap = import('./services/certManager/certManagerBootstrap.js').then(({ bootstrapCertManager }) => bootstrapCertManager())
    .catch((error) => console.error('[CertManager] Start-up provisioning not run:', (error as Error).message));

  // Branded error pages on every deployed Master + its dispatchers — no manual edge redeploy (errorPagesBootstrap.ts)
  const errorPagesReconcile = Promise.all([import('./services/traefik/errorPagesBootstrap.js'), import('./services/traefikService.js')])
    .then(([{ reconcileErrorPagesOnStart }, { default: traefik }]) => reconcileErrorPagesOnStart({ build: (id) => traefik.buildConfigs(id), generate: (id) => traefik.generateConfig(id) }))
    .catch((error) => console.error('[ErrorPages] Start-up reconcile not run:', (error as Error).message)); // never an unhandled rejection

  // Start archive cleanup (purge services archived > 30 days)
  startArchiveCleanup();

  // Start periodic health check scheduler
  startHealthCheckScheduler();

  // Seed middleware presets
  try {
    await middlewareService.seedPresets();
  } catch (error) {
    console.error('Failed to seed middleware presets:', error);
  }
  // Background start-up tasks keep running on their own; this only tells a waiting test they are done.
  void Promise.allSettled([masterJobsCheck, certManagerBootstrap, errorPagesReconcile]).then(() => markStartupSettled());
});

export default app;
