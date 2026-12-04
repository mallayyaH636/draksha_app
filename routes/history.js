const router = require('express').Router();
const mongoose = require('mongoose');
const { Plot, Task, Activity } = require('../models');
const { HttpError } = require('../lib/util');

async function plotNameMap(userId) {
  const plots = await Plot.find({ user: userId }).select('name').lean();
  return new Map(plots.map((p) => [String(p._id), p.name]));
}

function taskFilter(req) {
  const q = { user: req.user._id };
  if (req.query.plot) {
    if (!mongoose.isValidObjectId(req.query.plot)) throw new HttpError(400, 'Bad plot');
    q.plot = req.query.plot;
  }
  if (['spray', 'fert'].includes(req.query.kind)) q.kind = req.query.kind;
  // default: everything that has been answered (done or not done)
  if (['pending', 'done', 'skipped'].includes(req.query.status)) q.status = req.query.status;
  else q.status = { $in: ['done', 'skipped'] };
  return q;
}

router.get('/', async (req, res) => {
  const [tasks, activities, names, totals] = await Promise.all([
    Task.find(taskFilter(req)).sort({ date: -1, updatedAt: -1 }).limit(500).lean(),
    Activity.find({ user: req.user._id }).sort({ at: -1 }).limit(300).lean(),
    plotNameMap(req.user._id),
    Task.aggregate([
      { $match: { user: req.user._id } },
      { $group: { _id: { kind: '$kind', status: '$status' }, n: { $sum: 1 } } },
    ]),
  ]);
  const stats = { spray: { done: 0, skipped: 0, pending: 0 }, fert: { done: 0, skipped: 0, pending: 0 } };
  for (const r of totals) stats[r._id.kind][r._id.status] = r.n;
  res.json({
    stats,
    tasks: tasks.map((t) => ({
      id: String(t._id), plotName: names.get(String(t.plot)) || '', kind: t.kind, name: t.name,
      date: t.date, note: t.note || '', status: t.status, doneAt: t.doneAt || null,
    })),
    activities: activities.map((a) => ({
      id: String(a._id), type: a.type, plotName: a.plotName, kind: a.kind, name: a.name, date: a.date, at: a.at,
    })),
  });
});

// Spreadsheet-safe CSV (cells starting with = + - @ are neutralised).
function cell(v) {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

router.get('/export.csv', async (req, res) => {
  const q = { user: req.user._id };
  const [tasks, names] = await Promise.all([
    Task.find(q).sort({ date: -1 }).lean(),
    plotNameMap(req.user._id),
  ]);
  const rows = [['Date', 'Plot', 'Type', 'Name', 'Status', 'Done at', 'Note']];
  for (const t of tasks) {
    rows.push([
      t.date, names.get(String(t.plot)) || '', t.kind === 'spray' ? 'Spray' : 'Fertiliser', t.name,
      t.status, t.doneAt ? new Date(t.doneAt).toISOString() : '', t.note || '',
    ]);
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="spray-fertiliser-history.csv"');
  res.send('﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n'));
});

module.exports = router;
