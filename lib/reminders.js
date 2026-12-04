const cron = require('node-cron');
const { Task, User } = require('../models');
const { notifyUser, enabled } = require('./push');
const { TZ, todayStr, addDays } = require('./dates');

const TEXT = {
  en: {
    kind: { spray: 'Spray', fert: 'Fertiliser' },
    onDay: 'Today on your farm',
    dayBefore: 'Tomorrow on your farm',
    evening: 'Did you finish today’s work?',
    overdue: 'Please confirm past work',
    tapHint: 'Open the app to confirm.',
  },
  kn: {
    kind: { spray: 'ಸಿಂಪರಣೆ', fert: 'ಗೊಬ್ಬರ' },
    onDay: 'ಇಂದಿನ ತೋಟದ ಕೆಲಸ',
    dayBefore: 'ನಾಳೆಯ ತೋಟದ ಕೆಲಸ',
    evening: 'ಇಂದಿನ ಕೆಲಸ ಮುಗಿಯಿತೇ?',
    overdue: 'ಹಿಂದಿನ ಕೆಲಸವನ್ನು ಖಡಿತಪಡಿಸಿ',
    tapHint: 'ಖಚಿತಪಡಿಸಲು ಆಪ್ ತೆರೆಯಿರಿ.',
  },
};

// flag = which reminder this is; filter = which tasks qualify today
const KINDS = {
  onDay: (today) => ({ date: today }),
  dayBefore: (today) => ({ date: addDays(today, 1) }),
  evening: (today) => ({ date: today }),
  overdue: (today) => ({ date: { $lt: today } }),
};

async function run(flag) {
  const today = todayStr();
  const tasks = await Task.find({
    status: 'pending',
    ...KINDS[flag](today),
    [`reminders.${flag}`]: { $ne: today },
  }).populate('plot', 'name').lean();
  if (!tasks.length) return;

  const byUser = new Map();
  for (const t of tasks) {
    const k = String(t.user);
    if (!byUser.has(k)) byUser.set(k, []);
    byUser.get(k).push(t);
  }
  const users = await User.find({ _id: { $in: [...byUser.keys()] } }).select('lang').lean();
  const langOf = new Map(users.map((u) => [String(u._id), u.lang]));

  for (const [userId, list] of byUser) {
    const T = TEXT[langOf.get(userId)] || TEXT.en;
    const lines = list.slice(0, 4).map((t) => `${T.kind[t.kind]}: ${t.name} (${t.plot ? t.plot.name : ''})`);
    if (list.length > 4) lines.push(`+${list.length - 4}`);
    if (flag === 'evening' || flag === 'overdue') lines.push(T.tapHint);
    const sent = await notifyUser(userId, { title: T[flag], body: lines.join('\n'), tag: `dm-${flag}`, url: '/' });
    // Mark as handled even if no device is subscribed, so we do not retry all day.
    await Task.updateMany({ _id: { $in: list.map((t) => t._id) } }, { $set: { [`reminders.${flag}`]: today } });
    if (sent) console.log(`[reminders] ${flag}: notified user ${userId} (${list.length} tasks)`);
  }
}

function start() {
  if (process.env.ENABLE_CRON === 'false') return;
  if (!enabled) return;
  const job = (flag) => () => run(flag).catch((e) => console.error(`[reminders] ${flag} failed`, e.message));
  const opts = { timezone: TZ };
  cron.schedule('30 6 * * *', job('onDay'), opts);       // 6:30 am: today's work
  cron.schedule('0 8 * * *', job('overdue'), opts);      // 8:00 am: please confirm past work
  cron.schedule('0 18 * * *', job('dayBefore'), opts);   // 6:00 pm: tomorrow's work
  cron.schedule('30 19 * * *', job('evening'), opts);    // 7:30 pm: did you finish today's work?
  console.log(`[reminders] scheduled (${TZ})`);
}

module.exports = { start, run };
