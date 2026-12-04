const router = require('express').Router();
const { User } = require('../models');
const { HttpError, str } = require('../lib/util');
const push = require('../lib/push');

router.get('/key', (req, res) => {
  if (!push.enabled) throw new HttpError(503, 'Notifications are not set up on the server');
  res.json({ key: push.publicKey });
});

router.post('/subscribe', async (req, res) => {
  const sub = req.body.subscription || {};
  const endpoint = str(sub.endpoint, 1000);
  const p256dh = str(sub.keys && sub.keys.p256dh, 200);
  const auth = str(sub.keys && sub.keys.auth, 100);
  if (!/^https:\/\//.test(endpoint) || !p256dh || !auth) throw new HttpError(400, 'Invalid subscription');
  // one entry per device
  await User.updateOne({ _id: req.user._id }, { $pull: { pushSubs: { endpoint } } });
  await User.updateOne({ _id: req.user._id }, { $push: { pushSubs: { $each: [{ endpoint, keys: { p256dh, auth } }], $slice: -5 } } });
  res.json({ ok: true });
});

router.post('/unsubscribe', async (req, res) => {
  const endpoint = str(req.body.endpoint, 1000);
  await User.updateOne({ _id: req.user._id }, { $pull: { pushSubs: { endpoint } } });
  res.json({ ok: true });
});

module.exports = router;
