const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const formRoutes = require('./routes/formRoutes');
const transcribeRoutes = require('./routes/transcribeRoutes');
const authRoutes = require('./routes/authRoutes');
const adminRoutes = require('./routes/adminRoutes');
const voiceAiService = require('./services/voiceAiService');
const { securityHeaders, createRateLimiter } = require('./middleware/security');
const db = require('./db');

const app = express();
const PORT = process.env.PORT || 5000;

app.disable('x-powered-by');
app.set('trust proxy', 1);

// Apply HTTP security headers across all responses
app.use(securityHeaders);

// Strict CORS origin allowlist (local dev, configured production origins, browser extensions)
const configuredOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map(o => o.trim())
  .filter(Boolean);

const defaultAllowedOrigins = [
  'http://localhost:5000',
  'http://localhost:5173',
  'http://localhost:3000',
  'http://127.0.0.1:5000',
  'http://127.0.0.1:5173',
  'https://voice-to-text-form.onrender.com'
];

const allowedOriginsSet = new Set([...defaultAllowedOrigins, ...configuredOrigins]);

app.use(cors({
  origin: (origin, callback) => {
    // Allow same-origin / server-to-server / curl requests (no Origin header)
    if (!origin) return callback(null, true);
    if (allowedOriginsSet.has(origin)) return callback(null, true);
    // Allow installed VoxForm Chrome / Firefox extensions
    if (origin.startsWith('chrome-extension://') || origin.startsWith('moz-extension://')) {
      return callback(null, true);
    }
    return callback(new Error('Origin not allowed by CORS policy.'));
  },
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-admin-key', 'x-addon-secret', 'x-voice-ai-key', 'x-gemini-api-key']
}));

// Apply a larger body parser strictly for /api/transcribe audio payloads, and keep global JSON small (2 MB)
app.use('/api/transcribe', express.json({ limit: '15mb' }));
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));

// Rate limiters for sensitive / high-cost endpoints
const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: 'Too many authentication attempts. Please wait 15 minutes and try again.'
});
const adminLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 25,
  message: 'Too many admin requests. Please try again later.'
});
const transcribeLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 60,
  message: 'Voice transcription rate limit exceeded. Please wait a few minutes and try again.'
});
const uploadLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: 'File upload rate limit exceeded. Please wait before uploading more files.'
});

// Request logging middleware (never logs query strings to prevent accidental secret leakage)
app.use((req, res, next) => {
  if (req.path !== '/api/health') {
    console.log(`[API] ${req.method} ${req.path}`);
  }
  next();
});

// Short Link Direct Redirect Handler: /s/:slug or /f/:slug
app.get(['/s/:slug', '/f/:slug'], async (req, res, next) => {
  try {
    const slug = req.params.slug;
    const form = await db.getFormBySlug(slug);
    if (form) {
      return res.redirect(`/#form/${form.id}`);
    }
    return res.redirect('/#landing');
  } catch (err) {
    next(err);
  }
});

// Health & System Status check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    aiConfigured: voiceAiService.isConfigured(),
    aiModel: 'neural-voice-engine'
  });
});

// API Routes with targeted rate limiting
app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/forms/upload', uploadLimiter);
app.use('/api/forms', formRoutes);
app.use('/api/transcribe', transcribeLimiter, transcribeRoutes);
app.use('/api/admin', adminLimiter, adminRoutes);

// Static uploads storage hardened against Stored XSS (forces download + sandbox CSP + nosniff)
const uploadsPath = path.join(__dirname, '../uploads');
if (!fs.existsSync(uploadsPath)) {
  fs.mkdirSync(uploadsPath, { recursive: true });
}
app.use('/uploads', express.static(uploadsPath, {
  dotfiles: 'deny',
  setHeaders: (res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Content-Disposition', 'attachment');
  }
}));

// Serve static frontend assets if built with optimized caching
const clientDistPath = path.join(__dirname, '../../client/dist');
app.use(express.static(clientDistPath, {
  maxAge: '1d',
  setHeaders: (res, filePath) => {
    if (filePath.includes(path.sep + 'assets' + path.sep)) {
      // Immutable long-term cache for Vite hashed assets
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    }
  }
}));

// Catch-all fallback for client-side SPA routing
app.use((req, res, next) => {
  if (req.method === 'GET' && !req.path.startsWith('/api')) {
    const indexPath = path.join(clientDistPath, 'index.html');
    return res.sendFile(indexPath, (err) => {
      if (err) next();
    });
  }
  next();
});

// Error handling middleware (avoid leaking internal stack details in production)
app.use((err, req, res, next) => {
  console.error('[Unhandled Server Error]', err);
  if (err && err.message === 'Origin not allowed by CORS policy.') {
    return res.status(403).json({ error: 'Cross-origin request blocked.' });
  }
  const status = err.status || 500;
  res.status(status).json({
    error: status >= 500 && process.env.NODE_ENV === 'production'
      ? 'Internal Server Error'
      : (err.message || 'Internal Server Error')
  });
});

// Start Server
app.listen(PORT, () => {
  console.log(`===============================================`);
  console.log(` VoxForm AI Studio Backend Server`);
  console.log(` Listening on: http://localhost:${PORT}`);
  console.log(` Voice AI status: ${voiceAiService.isConfigured() ? 'Active (API Key loaded)' : 'Browser Engine Mode'}`);
  console.log(`===============================================`);
});
