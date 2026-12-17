// Study site + chat solver + code access. One origin, one deploy.
// Env: GEMINI_API_KEY, GROQ_API_KEY, OPENROUTER_API_KEY, SOLVER_DAILY_PER_DEVICE,
//      SESSION_SECRET, ADMIN_TOKEN, SUPABASE_URL, SUPABASE_SERVICE_KEY, SUPABASE_TABLE
'use strict';
const express = require('express');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const { solveWithFallback, providerHealth, listModels } = require('./providers');
const A = require('./auth');

const app = express();
const ROOT = process.env.SITE_ROOT || path.resolve(__dirname, '..');
const CAP = Number(process.env.SOLVER_DAILY_PER_DEVICE || 4);
const MAX_TURNS = Number(process.env.SOLVER_MAX_TURNS || 12);
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || '';

app.set('trust proxy', 1);
app.use(express.json({ limit: '14mb' }));
app.use(express.urlencoded({ extended: false }));

/* ---------------- quota (unchanged) ---------------- */
const convs = new Map();
const dayKey = () => new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10);
function identity(req) {
  const device = String(req.get('x-device') || '').slice(0, 64);
  const s = A.sessionOf(req);
  const base = (s && s.id) ? ('code:' + s.id) : ('ip:' + String(req.ip || req.socket.remoteAddress || ''));
  return crypto.createHash('sha256').update(base + '|' + device).digest('hex').slice(0, 32);
}
async function usedToday(key) {
  try { return await A.usage.get(key, dayKey()); }
  catch (e) { let n = 0; convs.forEach(c => { if (c.key === key && c.day === dayKey()) n++; }); return n; }
}
const newId = () => crypto.randomBytes(9).toString('hex');

/* ---------------- access control ---------------- */
function safeNext(v) {
  const s = String(v || '');
  return s.startsWith('/') && !s.startsWith('//') ? s : '/';
}

// /welcome is served by the html middleware below, so it gets the footer line too

app.post('/api/login', async (req, res) => {
  try {
    const rec = await A.findByCode(req.body && req.body.code);
    if (!rec || !rec.active || rec.deleted_at) {
      return res.status(401).json({ error: 'bad_code', message: 'الكود ده مش شغال. اتأكد منه أو كلّم مستر عمر.' });
    }
    if (A.isExpired(rec)) {
      return res.status(401).json({ error: 'expired', message: 'الشهر بتاع الكود ده خلص. كلّم مستر عمر يجددلك كود جديد.' });
    }
    const started = await A.startMonth(rec);
    const left = A.daysLeft(started);
    const cookieDays = started.permanent ? 365 : Math.max(1, left);
    const c = A.mint(A.COOKIE, { id: rec.id, label: rec.label || '' }, cookieDays);
    A.setCookie(res, c);
    A.touch(rec.id);
    res.json({ ok: true, next: safeNext(req.body && req.body.next), days_left: left, permanent: !!started.permanent });
  } catch (e) {
    res.status(500).json({ error: 'store', message: 'في مشكلة مؤقتة. جرّب تاني.' });
  }
});

app.post('/api/logout', (req, res) => { A.clearCookie(res, A.COOKIE); res.json({ ok: true }); });

// Open access: the site is public, no code gate. Only the admin area is protected.
// Set CODE_GATE=on in the environment to bring the code gate back (kept intact below).
const CODE_GATE = String(process.env.CODE_GATE || '').toLowerCase() === 'on';

app.use(async (req, res, next) => {
  const adminPath = (req.path === '/admin' || req.path.startsWith('/api/admin'));
  if (!adminPath && !CODE_GATE) return next();          // public site

  // admin: a token in the URL sets an admin cookie, then /admin works
  if (req.query && req.query.k && ADMIN_TOKEN && req.query.k === ADMIN_TOKEN) {
    // the token authorises this request itself, so it works even in a browser that drops cookies
    A.setCookie(res, A.mint(A.ADMIN_COOKIE, { admin: true }, 365));
    return next();
  }
  if (A.isAdmin(req)) return next();            // his own link opens the admin area
  if (adminPath) return res.redirect('/welcome');

  if (req.path.startsWith('/api/health') || req.path.startsWith('/api/models')) return next();
  if (req.path.startsWith('/api/bot/')) return next();   // bot channel: shared secret, checked in its own handler
  if (req.path === '/welcome' || req.path === '/api/login' || req.path === '/api/logout') return next();
  if (req.path === '/favicon.ico') return next();

  const s = A.sessionOf(req);
  if (s) {
    const st = await A.codeState(s);
    if (st === 'ok') return next();
    if (st === 'expired') {
      if (req.path.startsWith('/api/')) return res.status(401).json({ error: 'expired', message: 'الشهر بتاع الكود ده خلص. كلّم مستر عمر يجددلك كود جديد.' });
      A.clearCookie(res, A.COOKIE);
      return res.redirect('/welcome?expired=1');
    }
    if (st === 'inactive') {
      if (req.path.startsWith('/api/')) return res.status(401).json({ error: 'inactive', message: 'الكود ده متوقف. كلّم مستر عمر.' });
      A.clearCookie(res, A.COOKIE);
      return res.redirect('/welcome?blocked=1');
    }
  }
  if (req.path.startsWith('/api/')) return res.status(401).json({ error: 'locked', message: 'لازم كود الدخول الأول.' });
  return res.redirect('/welcome?next=' + encodeURIComponent(req.originalUrl));
});

/* ---------------- admin ---------------- */
app.get('/admin', (req, res) => res.sendFile(path.join(ROOT, 'admin.html')));

app.get('/api/admin/codes', async (req, res) => {
  try {
    const all = await A.store.all();
    const base = (process.env.PUBLIC_URL || (req.protocol + '://' + req.get('host'))).replace(/\/$/, '');
    res.json({
      store: A.store.kind,
      codes: all.map(c => ({
        id: c.id, code: c.code, label: c.label, active: !!c.active,
        created_at: c.created_at, last_used_at: c.last_used_at,
        first_used_at: c.first_used_at || null,
        deleted_at: c.deleted_at || null,
        deleted: !!c.deleted_at,
        permanent: !!c.permanent,
        expires_at: A.expiresAt(c) ? A.expiresAt(c).toISOString() : null,
        days_left: A.daysLeft(c),
        state: c.deleted_at ? 'deleted' : (!c.active ? 'blocked' : (A.isExpired(c) ? 'expired' : (c.permanent ? 'permanent' : (c.first_used_at ? 'running' : 'unused')))),
        link: base + '/welcome?code=' + encodeURIComponent(c.code)
      }))
    });
  } catch (e) { res.status(500).json({ error: String(e.message) }); }
});

app.post('/api/admin/codes', async (req, res) => {
  try {
    const label = String((req.body && req.body.label) || '').trim();
    if (!label) return res.status(400).json({ error: 'label', message: 'اكتب اسم الشخص الأول.' });
    const permanent = !!(req.body && req.body.permanent);
    const rec = await A.createCode(label, permanent);
    A.audit('create', rec, permanent ? 'permanent' : 'monthly');
    const base = (process.env.PUBLIC_URL || (req.protocol + '://' + req.get('host'))).replace(/\/$/, '');
    res.json({ ok: true, code: rec.code, label: rec.label, id: rec.id, permanent: !!rec.permanent, link: base + '/welcome?code=' + encodeURIComponent(rec.code) });
  } catch (e) { res.status(500).json({ error: String(e.message) }); }
});

app.post('/api/admin/codes/:id/delete', async (req, res) => {
  try {
    const all = await A.store.all();
    const rec = all.find(c => c.id === req.params.id);
    if (!rec) return res.status(404).json({ error: 'not_found' });
    await A.store.softDelete(rec.id);
    A.audit('delete', rec);
    res.json({ ok: true, id: rec.id, code: rec.code, label: rec.label, deleted: true });
  } catch (e) { res.status(500).json({ error: String(e.message) }); }
});

app.post('/api/admin/codes/:id/restore', async (req, res) => {
  try {
    const all = await A.store.all();
    const rec = all.find(c => c.id === req.params.id);
    if (!rec) return res.status(404).json({ error: 'not_found' });
    await A.store.restore(rec.id);
    A.audit('restore', rec);
    res.json({ ok: true, id: rec.id, code: rec.code, label: rec.label, deleted: false });
  } catch (e) { res.status(500).json({ error: String(e.message) }); }
});

app.post('/api/admin/codes/:id/toggle', async (req, res) => {
  try {
    const all = await A.store.all();
    const rec = all.find(c => c.id === req.params.id);
    if (!rec) return res.status(404).json({ error: 'not_found' });
    const want = typeof req.body.active === 'boolean' ? req.body.active : !rec.active;
    await A.store.patch(rec.id, { active: want });
    A.audit(want ? 'unblock' : 'block', rec);
    res.json({ ok: true, id: rec.id, active: want });
  } catch (e) { res.status(500).json({ error: String(e.message) }); }
});

/* ---------------- verse of the visit ---------------- */
const DHIKR = require('./dhikr');
app.get('/api/verse', (req, res) => {
  res.set('cache-control', 'no-store');
  res.json(DHIKR.randomVerse());
});

/* ---------------- salawat counter (tied to the person's code) ---------------- */
app.get('/api/tasbih', async (req, res) => {
  res.set('cache-control', 'no-store');
  try {
    const s = A.sessionOf(req);
    if (!s || !s.id) return res.json({ today: 0, total: 0 });
    const row = await A.tasbih.get('code:' + s.id);
    const today = row && row.day === dayKey() ? Number(row.day_n || 0) : 0;
    res.json({ today: today, total: Number((row && row.total) || 0) });
  } catch (e) {
    res.json({ today: 0, total: 0, offline: true });
  }
});

app.post('/api/tasbih', async (req, res) => {
  res.set('cache-control', 'no-store');
  try {
    const s = A.sessionOf(req);
    if (!s || !s.id) return res.status(401).json({ error: 'no_session' });
    const raw = Number((req.body && req.body.n) || 1);
    const n = Math.max(1, Math.min(50, Math.floor(isFinite(raw) ? raw : 1)));
    const out = await A.tasbih.bump('code:' + s.id, dayKey(), n);
    res.json({ today: out.today, total: out.total });
  } catch (e) {
    res.status(503).json({ error: 'store' });
  }
});

/* ---------------- solver API (session required by the gate above) ---------------- */
app.get('/api/health', async (req, res) => {
  try { res.json(await providerHealth()); } catch (e) { res.status(500).json({ error: 'health check failed' }); }
});
app.get('/api/models', async (req, res) => {
  try { res.json(await listModels(req.query.provider || 'all')); } catch (e) { res.status(500).json({ error: String(e.message) }); }
});
async function isPermanent(req) {
  try {
    const s = A.sessionOf(req);
    if (!s) return false;
    const all = await A.store.all();
    const rec = all.find(c => c.id === s.id);
    return !!(rec && rec.permanent && rec.active);
  } catch (e) { return false; }
}

app.get('/api/quota', async (req, res) => {
  const used = await usedToday(identity(req));
  if (await isPermanent(req)) return res.json({ used, left: null, cap: null, unlimited: true });
  res.json({ used, left: Math.max(0, CAP - used), cap: CAP });
});
app.post('/api/ask', async (req, res) => {
  const body = req.body || {};
  const text = typeof body.text === 'string' ? body.text.trim().slice(0, 2000) : '';
  const image = typeof body.image === 'string' ? body.image : '';
  if (!text && !image) return res.status(400).json({ error: 'empty', message: 'ابعت صورة السؤال أو اكتب سؤالك.' });
  const key = identity(req);
  let id = typeof body.convId === 'string' ? body.convId.slice(0, 40) : '';
  let conv = id ? convs.get(id) : null;
  if (conv && conv.key !== key) conv = null;
  if (!conv) {
    const unlimited = await isPermanent(req);
    const usedNow = await usedToday(key);
    if (!unlimited && usedNow >= CAP) return res.status(429).json({ error: 'limit', message: 'خلصت مسموحك النهارده. بيتجدد بكرة الصبح.', used: usedNow, cap: CAP });
    id = newId(); conv = { key, day: dayKey(), turns: [], last: Date.now() }; convs.set(id, conv);
  } else if (conv.turns.length >= MAX_TURNS * 2) {
    return res.status(429).json({ error: 'long', message: 'المحادثة دي طوّلت. ابدأ مسألة جديدة.', cap: CAP, left: Math.max(0, CAP - await usedToday(key)) });
  }
  const history = conv.turns.slice(-8);
  let result;
  try { result = await solveWithFallback({ image, text, history }); }
  catch (e) {
    if (!conv.turns.length) convs.delete(id);
    console.error('[ask] all providers failed', new Date().toISOString(), String((e && e.message) || e).slice(0, 500));
    return res.status(503).json({
      error: 'providers',
      retry: true,
      message: 'السؤال وصل بس الإجابة اتأخرت. دوس «ابعت» تاني وهيكمّل.',
      detail: String((e && e.message) || e).slice(0, 400)
    });
  }
  conv.turns.push({ role: 'user', text: text || '[صورة سؤال]' });
  conv.turns.push({ role: 'assistant', text: result.answer });
  conv.last = Date.now();
  const usedAfter = await A.usage.inc(key, dayKey());
  const unlimitedNow = await isPermanent(req);
  const quota = unlimitedNow
    ? { used: usedAfter, left: null, cap: null, unlimited: true }
    : { used: usedAfter, left: Math.max(0, CAP - usedAfter), cap: CAP };
  res.json(Object.assign({ convId: id, intro: result.intro, answer: result.answer, steps: result.steps, trap: result.trap, confidence: result.confidence, provider: result.provider }, quota));
});

/* ---------------- bot channel (Telegram bot, shared secret, no code gate) ---------------- */
const BOT_SECRET = process.env.BOT_SECRET || '';
function botOK(req) {
  const got = String(req.get('x-bot-key') || '');
  if (!BOT_SECRET || got.length !== BOT_SECRET.length) return false;
  try { return crypto.timingSafeEqual(Buffer.from(got), Buffer.from(BOT_SECRET)); } catch (e) { return false; }
}
const botHits = new Map();   // simple per-minute guard so one leaked key cannot burn the day
function botLimited(key) {
  const now = Date.now();
  const rec = botHits.get(key) || { n: 0, t: now };
  if (now - rec.t > 60e3) { rec.n = 0; rec.t = now; }
  rec.n++; botHits.set(key, rec);
  return rec.n > 30;
}
app.post('/api/bot/ask', async (req, res) => {
  if (!botOK(req)) return res.status(401).json({ error: 'unauthorised' });
  const body = req.body || {};
  const text = typeof body.text === 'string' ? body.text.trim().slice(0, 2000) : '';
  if (!text) return res.status(400).json({ error: 'empty' });
  const chat = String(body.chat || 'anon').slice(0, 40);
  if (botLimited(chat)) return res.status(429).json({ error: 'busy', message: 'استنى شوية وجرب تاني.' });
  const history = Array.isArray(body.history)
    ? body.history.slice(-8).map(m => ({ role: m && m.role === 'assistant' ? 'assistant' : 'user', text: String((m && m.text) || '').slice(0, 1500) }))
    : [];
  try {
    const r = await solveWithFallback({ image: '', text, history });
    return res.json({ intro: r.intro, steps: r.steps, answer: r.answer, trap: r.trap, confidence: r.confidence, provider: r.provider });
  } catch (e) {
    console.error('[bot] providers failed', new Date().toISOString(), String((e && e.message) || e).slice(0, 400));
    return res.status(503).json({ error: 'providers', retry: true, message: 'الإجابة اتأخرت. ابعت تاني بعد شوية.' });
  }
});

/* telegram bot: same service, webhook on a secret path */
try { require('./telegram').register(app); }
catch (e) { console.error('[tg] init failed', String((e && e.message) || e).slice(0, 200)); }

setInterval(() => { const cut = Date.now() - 3 * 3600e3; convs.forEach((c, k) => { if (c.last < cut) convs.delete(k); }); }, 10 * 60e3).unref();

/* one WhatsApp line in the footer of every page, injected in one place so no
   page can miss it and no page has to be edited by hand */
const WA_LINE = '<p class="wa-line" style="margin:22px auto 0;text-align:center;font-size:13.5px;line-height:1.9;'
  + 'font-family:inherit;color:#cbbf9f">واتساب: '
  + '<a href="https://wa.me/201522068037?text=%D8%B9%D8%A7%D9%8A%D8%B2%20%D9%83%D9%88%D8%AF%20%D8%B0%D8%A7%D9%83%D8%B1%20%D8%A8%D8%B3%D9%87%D9%88%D9%84%D8%A9" '
  + 'target="_blank" rel="noopener" style="color:#e8c98a;font-weight:800;text-decoration:none;letter-spacing:.02em">01522068037</a></p>';
const htmlCache = new Map();   // file -> {src, body}

app.use(function (req, res, next) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  let rel = req.path;
  try { rel = decodeURIComponent(rel); } catch (e) { return next(); }
  if (rel.endsWith('/')) rel += 'index.html';          // /programming/ -> /programming/index.html
  if (!/\.[a-z0-9]+$/i.test(rel)) rel += '.html';       // /welcome -> /welcome.html
  if (!/\.html$/.test(rel)) return next();
  if (rel === '/admin.html') return next();          // the admin screen stays as it is
  const file = path.join(ROOT, rel);
  if (!file.startsWith(ROOT)) return next();
  fs.readFile(file, 'utf8', function (err, html) {
    if (err) return next();
    let hit = htmlCache.get(file);
    if (!hit || hit.src !== html) {
      hit = { src: html, body: html.replace(/<\/body>/i, WA_LINE + '</body>') };
      htmlCache.set(file, hit);
    }
    res.set('content-type', 'text/html; charset=utf-8');
    res.send(hit.body);
  });
});

app.use(express.static(ROOT, { extensions: ['html'], maxAge: 0 }));
app.use((req, res) => res.status(404).sendFile(path.join(ROOT, 'index.html')));

const port = process.env.PORT || 10000;
app.listen(port, function () {
  console.log('site up on ' + port + ' serving ' + ROOT + ' | store: ' + A.store.kind + ' | admin: ' + (ADMIN_TOKEN ? 'on' : 'OFF'));
});
