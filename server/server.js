// Study site + chat solver. Serves the static pages unchanged and adds the chat API.
// Env: GEMINI_API_KEY, GROQ_API_KEY, OPENROUTER_API_KEY, SOLVER_DAILY_PER_DEVICE (default 4)
'use strict';
const express = require('express');
const crypto = require('crypto');
const path = require('path');
const { solveWithFallback, providerHealth, listModels } = require('./providers');

const app = express();
const ROOT = process.env.SITE_ROOT || path.resolve(__dirname, '..');
const CAP = Number(process.env.SOLVER_DAILY_PER_DEVICE || 4);
const MAX_TURNS = Number(process.env.SOLVER_MAX_TURNS || 12);

app.set('trust proxy', 1);
app.use(express.json({ limit: '14mb' }));

// conversations: convId -> { key, day, turns: [{role, text}], last }
const convs = new Map();
const dayKey = function () { return new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10); };

function identity(req) {
  const device = String(req.get('x-device') || '').slice(0, 64);
  const ip = String(req.ip || req.socket.remoteAddress || '');
  return crypto.createHash('sha256').update(ip + '|' + device).digest('hex').slice(0, 32);
}
function usedToday(key) {
  const today = dayKey();
  let n = 0;
  convs.forEach(function (c) { if (c.key === key && c.day === today) n++; });
  return n;
}
function newId() { return crypto.randomBytes(9).toString('hex'); }

app.get('/api/health', async function (req, res) {
  try { res.json(await providerHealth()); }
  catch (e) { res.status(500).json({ error: 'health check failed' }); }
});

app.get('/api/models', async function (req, res) {
  try { res.json(await listModels(req.query.provider || 'all')); }
  catch (e) { res.status(500).json({ error: String(e && e.message) }); }
});

app.get('/api/quota', function (req, res) {
  const used = usedToday(identity(req));
  res.json({ used: used, left: Math.max(0, CAP - used), cap: CAP });
});

// One chat = one solve unit. Follow-ups inside the same chat are free.
app.post('/api/ask', async function (req, res) {
  const body = req.body || {};
  const text = typeof body.text === 'string' ? body.text.trim().slice(0, 2000) : '';
  const image = typeof body.image === 'string' ? body.image : '';
  if (!text && !image) return res.status(400).json({ error: 'empty', message: 'ابعت صورة السؤال أو اكتب سؤالك.' });

  const key = identity(req);
  let id = typeof body.convId === 'string' ? body.convId.slice(0, 40) : '';
  let conv = id ? convs.get(id) : null;

  if (conv && conv.key !== key) conv = null;
  if (!conv) {
    if (usedToday(key) >= CAP) {
      return res.status(429).json({ error: 'limit', message: 'خلصت مسموحك النهارده. بيتجدد بكرة الصبح.', used: usedToday(key), cap: CAP });
    }
    id = newId();
    conv = { key: key, day: dayKey(), turns: [], last: Date.now() };
    convs.set(id, conv);
  } else if (conv.turns.length >= MAX_TURNS * 2) {
    return res.status(429).json({ error: 'long', message: 'المحادثة دي طوّلت. ابدأ مسألة جديدة.', cap: CAP, left: Math.max(0, CAP - usedToday(key)) });
  }

  const history = conv.turns.slice(-8);
  let result;
  try { result = await solveWithFallback({ image: image, text: text, history: history }); }
  catch (e) {
    if (!conv.turns.length) convs.delete(id);
    return res.status(503).json({ error: 'providers', message: 'الخدمة مش متاحة دلوقتي. جرّب تاني بعد شوية.', detail: String(e && e.message || e).slice(0, 400) });
  }

  conv.turns.push({ role: 'user', text: text || '[صورة سؤال]' });
  conv.turns.push({ role: 'assistant', text: result.answer });
  conv.last = Date.now();

  res.json({
    convId: id,
    answer: result.answer,
    steps: result.steps,
    confidence: result.confidence,
    provider: result.provider,
    used: usedToday(key),
    left: Math.max(0, CAP - usedToday(key)),
    cap: CAP
  });
});

// drop idle conversations after 3 hours so memory stays small
setInterval(function () {
  const cut = Date.now() - 3 * 3600e3;
  convs.forEach(function (c, k) { if (c.last < cut) convs.delete(k); });
}, 10 * 60e3).unref();

app.use(express.static(ROOT, { extensions: ['html'], maxAge: 0 }));
app.use(function (req, res) { res.status(404).sendFile(path.join(ROOT, 'index.html')); });

const port = process.env.PORT || 10000;
app.listen(port, function () { console.log('solver up on ' + port + ' serving ' + ROOT); });
