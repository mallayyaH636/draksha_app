const router = require('express').Router();
const mongoose = require('mongoose');
const { Plot, Task } = require('../models');
const { HttpError, str, logActivity } = require('../lib/util');

const MAX_PLOTS = 50;

function view(p) {
  return { id: String(p._id), name: p.name, acres: p.acres ?? null, order: p.order };
}

async function findOwn(req) {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Plot not found');
  const plot = await Plot.findOne({ _id: req.params.id, user: req.user._id });
  if (!plot) throw new HttpError(404, 'Plot not found');
  return plot;
}

router.get('/', async (req, res) => {
  const plots = await Plot.find({ user: req.user._id }).sort({ order: 1, createdAt: 1 });
  res.json({ plots: plots.map(view) });
});

// First-time setup: "How many plots do you manage?" creates Plot 1..N.
router.post('/setup', async (req, res) => {
  const count = Number(req.body.count);
  if (!Number.isInteger(count) || count < 1 || count > MAX_PLOTS) {
    throw new HttpError(400, `Enter a number between 1 and ${MAX_PLOTS}`);
  }
  if (await Plot.exists({ user: req.user._id })) throw new HttpError(409, 'Plots are already set up');
  const docs = Array.from({ length: count }, (_, i) => ({ user: req.user._id, name: `Plot ${i + 1}`, order: i }));
  const plots = await Plot.insertMany(docs);
  req.user.plotsSetupDone = true;
  await req.user.save();
  await logActivity(req.user._id, { type: 'plots_setup', name: String(count) });
  res.status(201).json({ plots: plots.map(view) });
});

router.post('/', async (req, res) => {
  const n = await Plot.countDocuments({ user: req.user._id });
  if (n >= MAX_PLOTS) throw new HttpError(400, `You can have up to ${MAX_PLOTS} plots`);
  const name = str(req.body.name, 60) || `Plot ${n + 1}`;
  const plot = await Plot.create({ user: req.user._id, name, order: n });
  req.user.plotsSetupDone = true;
  await req.user.save();
  await logActivity(req.user._id, { type: 'plot_created', plotName: name });
  res.status(201).json({ plot: view(plot) });
});

router.patch('/:id', async (req, res) => {
  const plot = await findOwn(req);
  if (req.body.name !== undefined) {
    const name = str(req.body.name, 60);
    if (!name) throw new HttpError(400, 'Plot name cannot be empty');
    if (name !== plot.name) {
      plot.name = name;
      await logActivity(req.user._id, { type: 'plot_renamed', plotName: name });
    }
  }
  if (req.body.acres !== undefined) {
    const a = req.body.acres === null || req.body.acres === '' ? undefined : Number(req.body.acres);
    if (a !== undefined && !(a >= 0 && a <= 100000)) throw new HttpError(400, 'Invalid acres');
    plot.acres = a;
  }
  await plot.save();
  res.json({ plot: view(plot) });
});

router.delete('/:id', async (req, res) => {
  const plot = await findOwn(req);
  await Task.deleteMany({ plot: plot._id, user: req.user._id });
  await plot.deleteOne();
  await logActivity(req.user._id, { type: 'plot_deleted', plotName: plot.name });
  res.json({ ok: true });
});

module.exports = router;
