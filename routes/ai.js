const router = require('express').Router();
const multer = require('multer');
const rateLimit = require('express-rate-limit');
const Anthropic = require('@anthropic-ai/sdk');
const { Plot, AiLog } = require('../models');
const { HttpError, str, logActivity } = require('../lib/util');

const MODEL = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5';
const client = process.env.ANTHROPIC_API_KEY ? new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY }) : null;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => cb(null, ['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.mimetype)),
});

// Each AI call costs money: limit per farmer.
const limiter = rateLimit({
  windowMs: 60 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req) => String(req.user._id),
  message: { error: 'You have used the AI many times this hour. Please try again later.' },
});

const LANG = {
  en: 'English, in simple words a farmer can follow',
  kn: 'Kannada (ಕನ್ನಡ script), in simple spoken-style words a farmer can follow. Keep product and chemical names in English letters, with the Kannada word next to them where one exists',
};

const COMMON = (lang) => `You are an agricultural advisor helping small grape farmers in Karnataka, India.
Write the whole answer in ${LANG[lang]}.
Be practical and honest. Never invent facts. If you are unsure, say so and say what would help (a clearer photo, the exact name, a closer look at the underside of the leaf).
Never give exact doses or mixing ratios: tell the farmer to follow the product label and to confirm with the local Horticulture Department or Krishi Vigyan Kendra (KVK).
Use short sections with **bold** headings and short bullet points starting with "- ". Keep the answer under 300 words.`;

function productPrompt(lang, name, hasPhoto) {
  return `${COMMON(lang)}

The farmer wants to understand a spray or fertiliser used on grapes.
${name ? `Name typed by the farmer: "${name}"` : ''}
${hasPhoto ? 'A photo of the pack or label is attached. Read the product name, active ingredient or nutrient ratio from it.' : ''}

Explain with these sections:
**What it is** (type: fungicide, insecticide, growth regulator, nutrient, bio-product... and the main ingredient)
**What it does for grapes** (the disease, pest or nutrient need it is meant for, in plain words)
**When it is usually used** (growth stage or situation in the vine's cycle)
**Take care** (safety, waiting period before harvest, things not to mix it with, weather to avoid)
If the product cannot be identified, say so clearly instead of guessing.`;
}

function diseasePrompt(lang, note, plotName) {
  return `${COMMON(lang)}

A photo of a grape plant (leaf, bunch, shoot or stem) is attached. The farmer cannot tell what is wrong.
${plotName ? `Plot: ${plotName}` : ''}
${note ? `The farmer says: "${note}"` : ''}

If the photo is not a grape plant or is too unclear to judge, say so and ask for a better photo.
Otherwise answer with these sections:
**What I can see** (the visible signs only)
**Most likely problem** (the best match, plus one or two other possibilities; say how sure you are: high, medium or low)
**Why it happens** (weather, humidity, pests, nutrient shortage...)
**What to do now** (cultural steps first, then which kind of treatment is normally used; do not give doses)
**How to prevent it next time**
**When to ask an expert** (signs that mean the farmer should show the plant to a horticulture officer)
Add one line saying this is advice from a photo and not a lab test.`;
}

async function ask(prompt, file) {
  if (!client) throw new HttpError(503, 'AI is not set up yet. The server needs an ANTHROPIC_API_KEY.');
  const content = [];
  if (file) {
    content.push({ type: 'image', source: { type: 'base64', media_type: file.mimetype, data: file.buffer.toString('base64') } });
  }
  content.push({ type: 'text', text: prompt });
  let msg;
  try {
    msg = await client.messages.create({ model: MODEL, max_tokens: 1500, messages: [{ role: 'user', content }] });
  } catch (e) {
    console.error('AI error', e.status, e.message);
    throw new HttpError(502, 'The AI could not answer right now. Please try again.');
  }
  const text = msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
  if (!text) throw new HttpError(502, 'The AI gave no answer. Please try again.');
  return text;
}

function pickLang(req) {
  const l = req.body.lang;
  return l === 'kn' || l === 'en' ? l : req.user.lang;
}

function uploadOne(req, res, next) {
  upload.single('image')(req, res, (err) => {
    if (err) return next(new HttpError(400, err.code === 'LIMIT_FILE_SIZE' ? 'Photo is too large (max 5 MB)' : 'Could not read the photo'));
    next();
  });
}

router.post('/product', limiter, uploadOne, async (req, res) => {
  const name = str(req.body.name, 120);
  if (!name && !req.file) throw new HttpError(400, 'Type the name or add a photo');
  const lang = pickLang(req);
  const answer = await ask(productPrompt(lang, name, !!req.file), req.file);
  await AiLog.create({ user: req.user._id, mode: 'product', query: name, hadPhoto: !!req.file, lang, answer });
  await logActivity(req.user._id, { type: 'ai_product', name: name || undefined });
  res.json({ answer });
});

router.post('/disease', limiter, uploadOne, async (req, res) => {
  if (!req.file) throw new HttpError(400, 'Add a photo of the leaf or bunch');
  const lang = pickLang(req);
  const note = str(req.body.note, 400);
  let plotName = '';
  if (req.body.plot) {
    const p = await Plot.findOne({ _id: str(req.body.plot, 40), user: req.user._id }).select('name').lean().catch(() => null);
    plotName = p ? p.name : '';
  }
  const answer = await ask(diseasePrompt(lang, note, plotName), req.file);
  await AiLog.create({ user: req.user._id, mode: 'disease', query: note, hadPhoto: true, plotName, lang, answer });
  await logActivity(req.user._id, { type: 'ai_disease', plotName: plotName || undefined });
  res.json({ answer });
});

router.get('/history', async (req, res) => {
  const logs = await AiLog.find({ user: req.user._id }).sort({ at: -1 }).limit(50).lean();
  res.json({
    items: logs.map((l) => ({
      id: String(l._id), mode: l.mode, query: l.query, hadPhoto: l.hadPhoto, plotName: l.plotName,
      lang: l.lang, answer: l.answer, at: l.at,
    })),
  });
});

module.exports = router;
