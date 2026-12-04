const webpush = require('web-push');
const { User } = require('../models');

const PUBLIC = process.env.VAPID_PUBLIC_KEY;
const PRIVATE = process.env.VAPID_PRIVATE_KEY;
const enabled = !!(PUBLIC && PRIVATE);

if (enabled) {
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:admin@example.com', PUBLIC, PRIVATE);
} else {
  console.warn('[warn] VAPID keys not set: phone notifications are off (run `npm run vapid`)');
}

// Sends to every device the farmer has enabled; drops devices that have gone away.
async function notifyUser(userId, payload) {
  if (!enabled) return 0;
  const user = await User.findById(userId);
  if (!user || !user.pushSubs.length) return 0;
  const dead = [];
  let sent = 0;
  await Promise.all(user.pushSubs.map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, JSON.stringify(payload));
      sent++;
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) dead.push(s.endpoint);
      else console.error('push failed', e.statusCode || e.message);
    }
  }));
  if (dead.length) await User.updateOne({ _id: userId }, { $pull: { pushSubs: { endpoint: { $in: dead } } } });
  return sent;
}

module.exports = { enabled, publicKey: PUBLIC, notifyUser };
