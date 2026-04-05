import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import pg from 'pg';
import dotenv from 'dotenv';

// Middleware
import { devModeAuth } from './middleware/auth.js';

// Routes
import authRoutes from './routes/auth.js';
import traefikRoutes from './routes/traefik.js';
import domainRoutes from './routes/domains.js';
import routeRoutes from './routes/routes.js';
import ovhRoutes from './routes/ovh.js';
import dnsRoutes from './routes/dns.js';
import systemRoutes from './routes/system.js';
import serviceRoutes from './routes/services.js';
import dynhostRoutes from './routes/dynhost.js';
import certificateRoutes from './routes/certificates.js';
import importRoutes from './routes/import.js';
import middlewareRoutes from './routes/middlewares.js';
import canvasRoutes from './routes/canvas.js';
import settingsRoutes from './routes/settings.js';
import apiKeysRoutes from './routes/apiKeys.js';
import exportRoutes from './routes/export.js';
import notificationRoutes from './routes/notifications.js';
import containerUpdateRoutes from './routes/containerUpdates.js';
import usersRoutes from './routes/users.js';
import errorRoutes from './routes/errors.js';

// Services
import { initScheduler } from './services/schedulerService.js';
import middlewareService from './services/middlewareService.js';
import { startArchiveCleanup } from './services/archiveCleanup.js';
import { startHealthCheckScheduler } from './services/healthCheckScheduler.js';

// Config
dotenv.config();

const app = express();
// Internal port (inside container) - different from API_PORT which is external
const PORT = process.env.INTERNAL_PORT || 3000;
const useSecureCookies = process.env.SECURE_COOKIES === 'true'; // Explicit opt-in for HTTPS

// PostgreSQL session store
const PgSession = connectPgSimple(session);
const pgPool = new pg.Pool({
  connectionString: process.env.DATABASE_URL
});

// ===========================================
// Middleware
// ===========================================

// Security headers (relaxed - no HTTPS in this deployment)
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" },
  crossOriginOpenerPolicy: false, // Disabled - not useful without HTTPS
  crossOriginEmbedderPolicy: false,
  contentSecurityPolicy: false
}));

app.use(cors({
  origin: process.env.FRONTEND_URL || `http://${process.env.SERVER_HOST || 'localhost'}:${process.env.FRONTEND_PORT || '23001'}`,
  credentials: true
}));

app.use(morgan('dev'));
app.use(express.json());
app.use(cookieParser());

app.use(session({
  store: new PgSession({
    pool: pgPool,
    tableName: 'user_sessions',
    createTableIfMissing: true
  }),
  secret: process.env.SESSION_SECRET || 'traefik-manager-session-secret',
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: useSecureCookies, // Only true when HTTPS is configured (SECURE_COOKIES=true)
    httpOnly: true,
    maxAge: 24 * 60 * 60 * 1000, // 24 hours
    sameSite: 'lax' // Allow cookies on OAuth redirects
  }
}));

// ===========================================
// Public Routes (no auth required)
// ===========================================

// Auth routes - must be public for login/logout
app.use('/api/auth', authRoutes);

// Health check - for monitoring
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    version: '2.0.0',
    auth: process.env.KEYCLOAK_ENABLED === 'true' ? 'keycloak' : 'dev-mode'
  });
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
app.use('/api/dynhost', devModeAuth, dynhostRoutes);
app.use('/api/certificates', devModeAuth, certificateRoutes);
app.use('/api/import', devModeAuth, importRoutes);
app.use('/api/middlewares', devModeAuth, middlewareRoutes);
app.use('/api/canvas', devModeAuth, canvasRoutes);
app.use('/api/settings', devModeAuth, settingsRoutes);
app.use('/api/api-keys', devModeAuth, apiKeysRoutes);
app.use('/api/notifications', devModeAuth, notificationRoutes);
app.use('/api/container-updates', devModeAuth, containerUpdateRoutes);
app.use('/api/users', devModeAuth, usersRoutes);
app.use('/api/errors', devModeAuth, errorRoutes);

// ===========================================
// API Key Protected Routes (external access)
// ===========================================

// Export routes - protected by API Key (not session)
// These don't use devModeAuth, they use apiKeyAuth internally
app.use('/api/export', exportRoutes);

// ===========================================
// Error Handlers
// ===========================================

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

// Error handler
app.use((err: Error & { status?: number }, req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('Error:', err);
  res.status(err.status || 500).json({
    error: err.message || 'Internal server error',
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
  });
});

// ===========================================
// Start Server
// ===========================================

app.listen(Number(PORT), '0.0.0.0', async () => {
  const authMode = process.env.KEYCLOAK_ENABLED === 'true' ? 'Keycloak SSO' : 'Dev Mode (auto-login)';

  console.log(`
╔═══════════════════════════════════════════╗
║     Traefik Manager API v2.0.0            ║
║     Running on port ${PORT}                  ║
║     Auth: ${authMode.padEnd(29)}║
╚═══════════════════════════════════════════╝
  `);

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
