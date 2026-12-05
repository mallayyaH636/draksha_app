require('dotenv').config();
const path = require('path');
const express = require('express');
const mongoose = require('mongoose');
const helmet = require('helmet');
const { requireAuth, HttpError } = require('./lib/util');
const reminders = require('./lib/reminders');

const app = express();
app.set('trust proxy', 1);

app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", 'https://fonts.googleapis.com', "'unsafe-inline'"],
      fontSrc: ["'self'", 'https://fonts.gstatic.com'],
      imgSrc: ["'self'", 'data:', 'blob:'],
      connectSrc: ["'self'"],
      workerSrc: ["'self'"],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
      upgradeInsecureRequests: null, // allow plain http on a LAN / localhost
    },
  },
}));
app.use(express.json({ limit: '100kb' }));
app.use((req, res, next) => { if (!req.body) req.body = {}; next(); });

app.use('/api/auth', require('./routes/auth'));
app.use('/api/plots', requireAuth, require('./routes/plots'));
app.use('/api/tasks', requireAuth, require('./routes/tasks'));
app.use('/api/history', requireAuth, require('./routes/history'));
app.use('/api/expenses', requireAuth, require('./routes/expenses'));
app.use('/api/weather', requireAuth, require('./routes/weather'));
app.use('/api/ai', requireAuth, require('./routes/ai'));
app.use('/api/push', requireAuth, require('./routes/push'));
app.get('/api/health', (req, res) => res.json({ ok: true, db: mongoose.connection.readyState === 1 }));
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h', index: 'index.html' }));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err.code === 11000) return res.status(409).json({ error: 'Already exists' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Bad request' });
  if (err.name === 'ValidationError' || err.name === 'CastError') return res.status(400).json({ error: 'Invalid data' });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('MONGODB_URI is missing. Set it to your MongoDB Atlas connection string in the hosting provider environment variables.');
  }
  if (process.env.NODE_ENV === 'production' && /127\.0\.0\.1|localhost/.test(uri)) {
    throw new Error('MONGODB_URI points to localhost. Production hosting must use a reachable MongoDB Atlas connection string.');
  }

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
  console.log('[db] connected to MongoDB');

  const port = Number(process.env.PORT) || 3000;
  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`[server] listening on port ${port}`);
  });
  reminders.start();

  const shutdown = (signal) => {
    console.log(`[server] ${signal} received; shutting down`);
    server.close(async () => {
      await mongoose.disconnect();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));
}

if (require.main === module) {
  main().catch((e) => { console.error('Failed to start:', e.message); process.exit(1); });
}

module.exports = { app, main };
