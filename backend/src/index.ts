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
import dotenv from 'dotenv';
import rateLimit from 'express-rate-limit';

// Config
import { validateSecrets } from './config/secrets.js';

// Middleware
import { devModeAuth, isDevAutoLoginActive } from './middleware/auth.js';
import { metricsAuth } from './middleware/metricsAuth.js';
import { errorHandler } from './middleware/errorHandler.js';
import { createAppLimiters } from './middleware/rateLimiting.js';
import { isVpnEnabled } from './utils/features.js';

// Routes
import authRoutes from './routes/auth.js';
import setupRoutes from './routes/setup.js';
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

// Services
import { initScheduler } from './services/schedulerService.js';
import middlewareService from './services/middlewareService.js';
import { startArchiveCleanup } from './services/archiveCleanup.js';
import { startHealthCheckScheduler } from './services/healthCheckScheduler.js';
import { metricsMiddleware } from './middleware/metrics.js';
import metricsRoute from './routes/metrics.js';
import prometheusSdRoute from './routes/prometheusSd.js';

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
app.use('/metrics', metricsAuth, metricsRoute);
app.use('/prometheus-sd', metricsAuth, prometheusSdRoute);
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
// Public Routes (no auth required)
// ===========================================

// Auth routes - must be public for login/logout (stricter rate limit)
app.use('/api/auth', authLimiter, authRoutes);
// First-run setup: public status + token-guarded first admin (own limiter inside)
app.use('/api/setup', setupRoutes);

// Health check - for monitoring
app.get('/api/health', (req, res) => {
  // No version or auth mode: the endpoint is public and that is reconnaissance data.
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ===========================================
// Protected Routes (auth required)
// ===========================================

// Apply authentication middleware to all protected routes
app.use('/api/traefik', devModeAuth, traefikRoutes);
app.use('/api/domains', devModeAuth, domainRoutes);
app.use('/api/routes', devModeAuth, routeRoutes);
app.use('/api/ovh', devModeAuth, ovhRoutes);
app.use('/api/dns', devModeAuth, dnsRoutes);
app.use('/api/system', devModeAuth, systemRoutes);
app.use('/api/services', devModeAuth, serviceRoutes);
app.use('/api/backends', devModeAuth, backendRoutes);
app.use('/api/dynhost', devModeAuth, dynhostRoutes);
app.use('/api/certificates', devModeAuth, certificateRoutes);
app.use('/api/import', devModeAuth, importRoutes);
app.use('/api/middlewares', devModeAuth, middlewareRoutes);
app.use('/api/canvas', devModeAuth, canvasRoutes);
app.use('/api/settings', devModeAuth, settingsRoutes);
app.use('/api/notifications', devModeAuth, notificationRoutes);
app.use('/api/container-updates', devModeAuth, containerUpdateRoutes);
app.use('/api/users', devModeAuth, usersRoutes);
app.use('/api/errors', devModeAuth, errorRoutes);
app.use('/api/snapshots', devModeAuth, snapshotsRoutes);

// Opt-in modules: a disabled module is never even imported.
if (isVpnEnabled()) {
  const vpn = await import('./modules/vpn/vpnModule.js');
  app.use('/api/vpn', devModeAuth, vpn.router);
  vpn.startBackground();
}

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

app.listen(Number(PORT), '0.0.0.0', async () => {
  const authMode = process.env.KEYCLOAK_ENABLED === 'true'
    ? 'Keycloak SSO'
    : (isDevAutoLoginActive() ? 'Dev Mode (auto-login)' : 'Session (login required)');

  console.log(`
╔═══════════════════════════════════════════╗
║     Traefik Manager API v2.0.0            ║
║     Running on port ${PORT}                  ║
║     Auth: ${authMode.padEnd(29)}║
╚═══════════════════════════════════════════╝
  `);

  if (isDevAutoLoginActive()) {
    console.warn('⚠️  DEV AUTO-LOGIN ACTIVE (ALLOW_DEV_AUTOLOGIN=true) — every request receives an ADMIN session with NO authentication. Local development only. NEVER enable on a production or internet-exposed instance.');
  }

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
});

export default app;
