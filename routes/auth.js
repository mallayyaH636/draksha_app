const router = require('express').Router();
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const { User } = require('../models');
const { HttpError, str, parseIdentifier, signToken, requireAuth, publicUser } = require('../lib/util');

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false,
  message: { error: 'Too many attempts. Please try again in a few minutes.' },
});

const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

router.post('/register', limiter, async (req, res) => {
  const name = str(req.body.name, 60);
  const id = parseIdentifier(req.body.identifier);
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  const lang = req.body.lang === 'kn' ? 'kn' : 'en';
  if (!name) throw new HttpError(400, 'Please enter your name');
  if (!id) throw new HttpError(400, 'Enter a valid email or 10-digit mobile number');
  if (password.length < 6 || password.length > 100) throw new HttpError(400, 'Password must be at least 6 characters');

  if (await User.exists(id)) throw new HttpError(409, 'This email or mobile number is already registered. Please log in.');
  const user = await User.create({ name, ...id, lang, passwordHash: await bcrypt.hash(password, 10) });
  res.status(201).json({ token: signToken(user), user: publicUser(user) });
});

router.post('/login', limiter, async (req, res) => {
  const id = parseIdentifier(req.body.identifier);
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  const user = id ? await User.findOne(id) : null;
  const ok = await bcrypt.compare(password, user ? user.passwordHash : DUMMY_HASH);
  if (!user || !ok) throw new HttpError(401, 'Wrong email/mobile or password');
  res.json({ token: signToken(user), user: publicUser(user) });
});

router.get('/me', requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));

router.patch('/me', requireAuth, async (req, res) => {
  const u = req.user;
  if (req.body.name !== undefined) {
    const name = str(req.body.name, 60);
    if (!name) throw new HttpError(400, 'Name cannot be empty');
    u.name = name;
  }
  if (req.body.lang === 'en' || req.body.lang === 'kn') u.lang = req.body.lang;
  const loc = req.body.location;
  if (loc && typeof loc === 'object') {
    const lat = Number(loc.lat), lon = Number(loc.lon);
    if (!(lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180)) throw new HttpError(400, 'Invalid location');
    u.location = { name: str(loc.name, 120) || 'My farm', lat, lon };
  }
  await u.save();
  res.json({ user: publicUser(u) });
});

module.exports = router;
