const router = require('express').Router();
const mongoose = require('mongoose');
const { Plot, Task } = require('../models');
const { HttpError, str, logActivity } = require('../lib/util');
const { todayStr, addDays, isDateStr } = require('../lib/dates');

const KINDS = ['spray', 'fert'];

function view(t, plotNames) {
  return {
    id: String(t._id), plot: String(t.plot), plotName: plotNames.get(String(t.plot)) || '',
    kind: t.kind, name: t.name, date: t.date, note: t.note || '',
    status: t.status, doneAt: t.doneAt || null,
  };
}

async function plotNameMap(userId) {
  const plots = await Plot.find({ user: userId }).select('name').lean();
  return new Map(plots.map((p) => [String(p._id), p.name]));
}

async function ownTask(req) {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Not found');
  const t = await Task.findOne({ _id: req.params.id, user: req.user._id });
  if (!t) throw new HttpError(404, 'Not found');
  return t;
}

// What the home screen needs: work to confirm, work due today, and the next 7 days.
router.get('/overview', async (req, res) => {
  const today = todayStr();
  const horizon = addDays(today, 7);
  const [pending, names] = await Promise.all([
    Task.find({ user: req.user._id, status: 'pending', date: { $lte: horizon } }).sort({ date: 1, createdAt: 1 }),
    plotNameMap(req.user._id),
  ]);
  const rows = pending.map((t) => view(t, names));
  const countsAgg = await Task.aggregate([
    { $match: { user: req.user._id, status: 'pending' } },
    { $group: { _id: { plot: '$plot', kind: '$kind' }, n: { $sum: 1 } } },
  ]);
  const counts = {};
  for (const c of countsAgg) {
    const k = String(c._id.plot);
    counts[k] = counts[k] || { spray: 0, fert: 0 };
    counts[k][c._id.kind] = c.n;
  }
  res.json({
    today,
    overdue: rows.filter((t) => t.date < today),
    dueToday: rows.filter((t) => t.date === today),
    upcoming: rows.filter((t) => t.date > today),
    counts,
  });
});

router.get('/', async (req, res) => {
  const q = { user: req.user._id };
  if (req.query.plot) {
    if (!mongoose.isValidObjectId(req.query.plot)) throw new HttpError(400, 'Bad plot');
    q.plot = req.query.plot;
  }
  if (KINDS.includes(req.query.kind)) q.kind = req.query.kind;
  if (['pending', 'done', 'skipped'].includes(req.query.status)) q.status = req.query.status;
  const [tasks, names] = await Promise.all([
    Task.find(q).sort({ date: 1, createdAt: 1 }).limit(1000),
    plotNameMap(req.user._id),
  ]);
  res.json({ tasks: tasks.map((t) => view(t, names)) });
});

router.post('/', async (req, res) => {
  const kind = req.body.kind;
  const name = str(req.body.name, 80);
  const date = str(req.body.date, 10);
  const note = str(req.body.note, 300);
  if (!KINDS.includes(kind)) throw new HttpError(400, 'Choose spray or fertiliser');
  if (!name) throw new HttpError(400, 'Enter the name');
  if (!isDateStr(date)) throw new HttpError(400, 'Choose a valid date');
  if (!mongoose.isValidObjectId(req.body.plot)) throw new HttpError(400, 'Choose a plot');
  const plot = await Plot.findOne({ _id: req.body.plot, user: req.user._id });
  if (!plot) throw new HttpError(404, 'Plot not found');

  const t = await Task.create({ user: req.user._id, plot: plot._id, kind, name, date, note });
  await logActivity(req.user._id, { type: 'task_added', plotName: plot.name, kind, name, date });
  res.status(201).json({ task: view(t, new Map([[String(plot._id), plot.name]])) });
});

// Edit name / note / date (reschedule). Rescheduling re-arms the reminders.
router.patch('/:id', async (req, res) => {
  const t = await ownTask(req);
  const names = await plotNameMap(req.user._id);
  const plotName = names.get(String(t.plot)) || '';
  if (req.body.name !== undefined) {
    const name = str(req.body.name, 80);
    if (!name) throw new HttpError(400, 'Enter the name');
    t.name = name;
  }
  if (req.body.note !== undefined) t.note = str(req.body.note, 300);
  if (req.body.date !== undefined) {
    const date = str(req.body.date, 10);
    if (!isDateStr(date)) throw new HttpError(400, 'Choose a valid date');
    if (date !== t.date) {
      t.date = date;
      t.status = 'pending';
      t.doneAt = undefined;
      t.reminders = {};
      await logActivity(req.user._id, { type: 'task_moved', plotName, kind: t.kind, name: t.name, date });
    }
  }
  await t.save();
  res.json({ task: view(t, names) });
});

// "Did you do it?" -> { result: 'done' | 'skipped' }
router.post('/:id/confirm', async (req, res) => {
  const t = await ownTask(req);
  const result = req.body.result;
  if (!['done', 'skipped'].includes(result)) throw new HttpError(400, 'result must be done or skipped');
  const names = await plotNameMap(req.user._id);
  t.status = result;
  t.doneAt = result === 'done' ? new Date() : undefined;
  await t.save();
  await logActivity(req.user._id, {
    type: result === 'done' ? 'task_done' : 'task_skipped',
    plotName: names.get(String(t.plot)) || '', kind: t.kind, name: t.name, date: t.date,
  });
  res.json({ task: view(t, names) });
});

router.delete('/:id', async (req, res) => {
  const t = await ownTask(req);
  const names = await plotNameMap(req.user._id);
  await t.deleteOne();
  await logActivity(req.user._id, {
    type: 'task_deleted', plotName: names.get(String(t.plot)) || '', kind: t.kind, name: t.name, date: t.date,
  });
  res.json({ ok: true });
});

module.exports = router;
