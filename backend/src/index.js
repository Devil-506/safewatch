// ═══════════════════════════════════════════════════════════════════
//  SafeWatch Backend – src/index.js
//  Node.js / Express – Deploy on Render.com
// ═══════════════════════════════════════════════════════════════════

require('dotenv').config();

const express    = require('express');
const http       = require('http');
const cors       = require('cors');
const helmet     = require('helmet');
const morgan     = require('morgan');
const rateLimit  = require('express-rate-limit');
const { Server } = require('socket.io');
const logger     = require('./utils/logger');

// ── Routes ──────────────────────────────────────────────────────────
const authRoutes      = require('./routes/auth');
const sensorRoutes    = require('./routes/sensor');
const analysisRoutes  = require('./routes/analysis');
const patientRoutes   = require('./routes/patients');
const alertRoutes     = require('./routes/alerts');
const adminRoutes     = require('./routes/admin');
const aiRoutes        = require('./routes/ai');
const notifyRoutes    = require('./routes/notify');

// ── Socket handler ──────────────────────────────────────────────────
const setupSocketIO   = require('./services/socketService');

const app    = express();
const server = http.createServer(app);

// ── CORS ────────────────────────────────────────────────────────────
const allowedOrigins = [
  process.env.FRONTEND_URL,
  'http://localhost:5173',
  'http://localhost:3000',
  'capacitor://localhost',   // Capacitor Android APK
  'ionic://localhost',
].filter(Boolean);

app.use(cors({
  origin: (origin, cb) => {
    if (
      !origin ||
      allowedOrigins.includes(origin) ||
      /\.vercel\.app$/.test(origin) ||
      origin === 'https://localhost'
    ) return cb(null, true);
    cb(new Error(`CORS blocked: ${origin}`));
  },
  credentials: true,
}));

// ── Security & Middleware ────────────────────────────────────────────
app.use(helmet());
app.use(morgan('combined', { stream: { write: msg => logger.info(msg.trim()) } }));
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));

// ── Rate limiting ────────────────────────────────────────────────────
const limiter = rateLimit({
  windowMs: 60 * 1000,   // 1 minute
  max: 200,
  standardHeaders: true,
  message: { error: 'Too many requests, please slow down.' },
});
app.use(limiter);

// Strict limit for auth routes
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20 });

// ── Health check ─────────────────────────────────────────────────────
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'SafeWatch Backend',
    version: '2.0.0',
    timestamp: new Date().toISOString(),
    env: process.env.NODE_ENV,
  });
});

// ── API Routes ────────────────────────────────────────────────────────
app.use('/api/auth',     authLimiter, authRoutes);
app.use('/api/sensor',   sensorRoutes);
app.use('/api/analysis', analysisRoutes);
app.use('/api/patients', patientRoutes);
app.use('/api/alerts',   alertRoutes);
app.use('/api/admin',    adminRoutes);
app.use('/api/ai',       aiRoutes);
app.use('/api/notify',   notifyRoutes);

// ── 404 ───────────────────────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ error: 'Route not found', path: req.path });
});

// ── Global error handler ──────────────────────────────────────────────
app.use((err, req, res, _next) => {
  logger.error(`[${req.method}] ${req.path} → ${err.message}`);
  const status = err.status || 500;
  res.status(status).json({
    error: err.message || 'Internal server error',
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack }),
  });
});

// ── Socket.IO (real-time sensor streaming) ────────────────────────────
const io = new Server(server, {
  cors: {
    origin: allowedOrigins,
    methods: ['GET', 'POST'],
    credentials: true,
  },
});
setupSocketIO(io);

// ── Start server ──────────────────────────────────────────────────────
const PORT = process.env.PORT || 4000;
server.listen(PORT, () => {
  logger.info(`🚀 SafeWatch Backend running on port ${PORT}`);
  logger.info(`🌐 CORS allowed: ${allowedOrigins.join(', ')}`);
  logger.info(`🤖 Default AI mode: ${process.env.DEFAULT_AI_MODE || 'auto'}`);
});

module.exports = { app, server };
