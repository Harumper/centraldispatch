import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import session from 'express-session';
import dotenv from 'dotenv';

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

// Services
import { initScheduler } from './services/schedulerService.js';
import middlewareService from './services/middlewareService.js';

// Config
dotenv.config();

const app = express();
// Internal port (inside container) - different from API_PORT which is external
const PORT = process.env.INTERNAL_PORT || 3000;

// ===========================================
// Middleware
// ===========================================

// Security headers (relaxed for development)
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" },
  crossOriginOpenerPolicy: process.env.NODE_ENV === 'development' ? false : { policy: "same-origin" },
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
  secret: process.env.SESSION_SECRET || 'traefik-manager-session-secret',
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: false, // Set to true when using HTTPS
    httpOnly: true,
    maxAge: 24 * 60 * 60 * 1000, // 24 hours
    sameSite: 'lax'
  }
}));

// ===========================================
// Routes
// ===========================================

app.use('/api/auth', authRoutes);
app.use('/api/traefik', traefikRoutes);
app.use('/api/domains', domainRoutes);
app.use('/api/routes', routeRoutes);
app.use('/api/ovh', ovhRoutes);
app.use('/api/dns', dnsRoutes);
app.use('/api/system', systemRoutes);
app.use('/api/services', serviceRoutes);
app.use('/api/dynhost', dynhostRoutes);
app.use('/api/certificates', certificateRoutes);
app.use('/api/import', importRoutes);
app.use('/api/middlewares', middlewareRoutes);
app.use('/api/canvas', canvasRoutes);
app.use('/api/settings', settingsRoutes);

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    version: '2.0.0'
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

// Error handler
app.use((err, req, res, next) => {
  console.error('Error:', err);
  res.status(err.status || 500).json({
    error: err.message || 'Internal server error',
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
  });
});

// ===========================================
// Start Server
// ===========================================

app.listen(PORT, '0.0.0.0', async () => {
  console.log(`
╔═══════════════════════════════════════════╗
║     Traefik Manager API v2.0.0            ║
║     Running on port ${PORT}                  ║
╚═══════════════════════════════════════════╝
  `);

  // Initialize scheduled tasks (DynHost, etc.)
  initScheduler();

  // Seed middleware presets
  try {
    await middlewareService.seedPresets();
  } catch (error) {
    console.error('Failed to seed middleware presets:', error);
  }
});

export default app;
