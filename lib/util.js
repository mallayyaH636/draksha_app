const jwt = require('jsonwebtoken');
const { User, Activity } = require('../models');

const SECRET = process.env.JWT_SECRET || (() => {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET must be set in production');
  }
  console.warn('[warn] JWT_SECRET not set; using a random one (logins reset on restart)');
  return require('crypto').randomBytes(32).toString('hex');
})();

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// Plain strings only: rejects objects like {"$gt": ""} (NoSQL injection).
function str(v, max = 200) {
  if (typeof v !== 'string') return '';
  return v.trim().slice(0, max);
}

// Accepts an email, or an Indian mobile number (10 digits, optional +91 / 0).
function parseIdentifier(raw) {
  const s = str(raw, 120);
  if (s.includes('@')) {
    const email = s.toLowerCase();
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) ? { email } : null;
  }
  let d = s.replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? { mobile: d } : null;
}

function signToken(user) {
  return jwt.sign({ sub: String(user._id) }, SECRET, { expiresIn: '30d' });
}

async function requireAuth(req, res, next) {
  const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
  if (!m) return res.status(401).json({ error: 'Please log in' });
  try {
    const { sub } = jwt.verify(m[1], SECRET);
    const user = await User.findById(sub);
    if (!user) return res.status(401).json({ error: 'Please log in' });
    req.user = user;
    next();
  } catch {
    res.status(401).json({ error: 'Please log in' });
  }
}

function publicUser(u) {
  return {
    id: String(u._id), name: u.name, email: u.email || null, mobile: u.mobile || null,
    lang: u.lang, location: u.location && u.location.name ? u.location : null,
    plotsSetupDone: u.plotsSetupDone,
    pushEnabled: (u.pushSubs || []).length > 0,
  };
}

function logActivity(userId, data) {
  return Activity.create({ user: userId, ...data }).catch((e) => console.error('activity log failed', e.message));
}

module.exports = { HttpError, str, parseIdentifier, signToken, requireAuth, publicUser, logActivity };
