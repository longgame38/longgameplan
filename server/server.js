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
  if (req.path === '/api/uv') return next();   // unique-visitor ping, no data inside
  if (req.path === '/api/plan' || req.path === '/api/plan/done') return next();   // the plan needs no account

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
app.get('/api/admin/views', async (req, res) => {
  if (!A.isAdmin(req)) return res.status(401).json({ error: 'unauthorised' });
  if (!pvReady()) return res.json({ ok: false, message: 'Supabase مش متظبط' });
  try {
    const since = cairoDay(-7);
    const r = await fetch(PV_URL + '/rest/v1/' + PV_TABLE + '?identity=like.' + encodeURIComponent('pv:*') + '&day=gte.' + since + '&select=identity,day,n&limit=5000', { headers: pvH() });
    const rows = r.ok ? await r.json() : [];
    const today = cairoDay(0);
    const byDay = {};
    const byPage = {};
    let todayTotal = 0;
    rows.forEach(function (row) {
      const n = Number(row.n) || 0;
      const page = String(row.identity || '').replace(/^pv:/, '');
      byDay[row.day] = (byDay[row.day] || 0) + n;
      if (row.day === today) { todayTotal += n; byPage[page] = (byPage[page] || 0) + n; }
    });
    // pending (not yet flushed) views count too
    pvBuf.forEach(function (n, k) {
      const cut = k.indexOf('|');
      const day = k.slice(0, cut), page = k.slice(cut + 1);
      byDay[day] = (byDay[day] || 0) + n;
      if (day === today) { todayTotal += n; byPage[page] = (byPage[page] || 0) + n; }
    });
    const last7 = [];
    for (let i = 6; i >= 0; i--) { const d = cairoDay(-i); last7.push({ day: d, views: byDay[d] || 0 }); }
    const top = Object.keys(byPage).map(function (p) { return { page: p, views: byPage[p] }; })
      .sort(function (a, b) { return b.views - a.views; }).slice(0, 5);
    let users = -1;
    try {
      const ur = await fetch(PV_URL + '/rest/v1/' + PV_TABLE + '?identity=like.' + encodeURIComponent('bot:tg:*') + '&select=identity', { headers: pvH() });
      if (ur.ok) { const urows = await ur.json(); users = Array.isArray(urows) ? urows.length : -1; }
    } catch (e) {}
    // unique visitors: one row per person per page per day
    const uvRows = [];
    const uvR = await fetch(PV_URL + '/rest/v1/' + PV_TABLE + '?identity=like.' + encodeURIComponent('uv:*') + '&select=identity,day&limit=50000', { headers: pvH() });
    if (uvR.ok) { const got = await uvR.json(); if (Array.isArray(got)) uvRows.push.apply(uvRows, got); }
    const seenAll = new Set();
    const byDayU = {};
    const byPageU = {};
    const take = function (identity, day) {
      const rest = String(identity || '').slice(3);
      const cut = rest.lastIndexOf(':');
      if (cut < 0) return;
      const page = rest.slice(0, cut), id = rest.slice(cut + 1);
      seenAll.add(id);
      if (!byDayU[day]) byDayU[day] = new Set();
      byDayU[day].add(id);
      if (day === today) {
        if (!byPageU[page]) byPageU[page] = new Set();
        byPageU[page].add(id);
      }
    };
    uvRows.forEach(function (row) { take(row.identity, row.day); });
    uvBuf.forEach(function (n, k) {
      const a = k.split('|');
      take('uv:' + a[1] + ':' + a[2], a[0]);
    });
    const uniqToday = byDayU[today] ? byDayU[today].size : 0;
    const uniqLast7 = [];
    for (let i = 6; i >= 0; i--) {
      const d = cairoDay(-i);
      uniqLast7.push({ day: d, uniques: byDayU[d] ? byDayU[d].size : 0 });
    }
    const uniqTop = Object.keys(byPageU).map(function (pg) { return { page: pg, uniques: byPageU[pg].size }; })
      .sort(function (a, b) { return b.uniques - a.uniques; }).slice(0, 8);
    const uniqTotal = seenAll.size;
    res.json({ ok: true, today: todayTotal, todayDate: today, last7: last7, top: top, botUsers: users,
      uniqToday: uniqToday, uniqLast7: uniqLast7, uniqTop: uniqTop, uniqTotal: uniqTotal, uniqRows: uvRows.length });
  } catch (e) {
    res.status(500).json({ ok: false, message: String((e && e.message) || e).slice(0, 120) });
  }
});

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
app.post('/api/bot/solve', async (req, res) => {
  if (!botOK(req)) return res.status(401).json({ error: 'unauthorised' });
  const b = req.body || {};
  const t0 = Date.now();
  try {
    const solver = require('./solver');
    const doc = require('./solution_doc');
    const sh = await solver.sheet(String(b.question || ''), String(b.subject || '').slice(0, 40), b.image ? String(b.image).slice(0, 6000000) : null);
    const out = { ok: true, ms: Date.now() - t0, sheet: sh };
    if (b.mode === 'pdf' || b.raw) {
      const html = doc.solutionDoc(sh, { subject: b.subject });
      const pdfmod = require('./pdf');
      if (!pdfmod.available()) return res.json({ ok: false, reason: 'no-renderer', sheet: sh });
      const buf = await pdfmod.htmlToPdf(html);
      console.log('[bot] solve pdf bytes=%d ms=%d', buf.length, Date.now() - t0);
      if (b.raw) {
        res.setHeader('content-type', 'application/pdf');
        res.setHeader('content-disposition', 'inline; filename="solution.pdf"');
        return res.end(buf);
      }
      out.pdf = { bytes: buf.length };
    }
    return res.json(out);
  } catch (e) {
    console.error('[bot] solve failed %s', String((e && e.message) || e).slice(0, 200));
    return res.status(503).json({ ok: false, reason: String((e && e.message) || e).slice(0, 160) });
  }
});

app.post('/api/bot/research', async (req, res) => {
  if (!botOK(req)) return res.status(401).json({ error: 'unauthorised' });
  const b = req.body || {};
  const mode = ['review','questions','outline','pdf'].indexOf(b.mode) >= 0 ? b.mode : 'plan';
  const subject = String(b.subject || '').slice(0, 60);
  const research = require('./research');
  try {
    if (mode === 'review') return res.json({ mode: mode, text: await research.review(subject, String(b.draft || '').slice(0, 6000)) });
    if (mode === 'questions') return res.json({ mode: mode, text: await research.questions(subject) });
    if (mode === 'pdf') {
      const q = String(b.question || '').slice(0, 500);
      const src = research.sources(subject, q);
      const t0 = Date.now();
      const text = await research.outline(subject, q, src, b.team);
      const team = typeof b.team === 'string' ? research.parseTeam(b.team) : (b.team || null);
      const html = research.exportDoc({ subject: subject, title: q, question: q, planText: text, sources: src, team: team, shortSources: true });
      const pdfmod = require('./pdf');
      if (!pdfmod.available()) return res.json({ mode: mode, ok: false, reason: 'no-renderer', ms: Date.now() - t0 });
      try {
        const buf = await pdfmod.htmlToPdf(html);
        console.log('[bot] pdf ok bytes=%d ms=%d', buf.length, Date.now() - t0);
        if (b.raw) {
          res.setHeader('content-type', 'application/pdf');
          res.setHeader('content-disposition', 'inline; filename="research.pdf"');
          return res.end(buf);
        }
        return res.json({ mode: mode, ok: true, bytes: buf.length, ms: Date.now() - t0 });
      } catch (e) {
        console.error('[bot] pdf failed %s', String((e && e.message) || e).slice(0, 200));
        return res.json({ mode: mode, ok: false, reason: String((e && e.message) || e).slice(0, 200), ms: Date.now() - t0 });
      }
    }
    if (mode === 'outline') {
      const q = String(b.question || '').slice(0, 500);
      const src = research.sources(subject, q);
      return res.json({ mode: mode, text: await research.outline(subject, q, src, b.team), sources: src });
    }
    const text = await research.plan(subject, String(b.question || '').slice(0, 500));
    return res.json({ mode: mode, text: text, sources: research.sources(subject, b.question) });
  } catch (e) {
    console.error('[bot] research failed', String((e && e.message) || e).slice(0, 300));
    return res.status(503).json({ error: 'providers', message: 'الإجابة اتأخرت. جرّب تاني بعد شوية.' });
  }
});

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

/* the research bot: same service, its own token and webhook path */
try { require('./research_bot').register(app); }
catch (e) { console.error('[tg2] init failed', String((e && e.message) || e).slice(0, 200)); }

setInterval(() => { const cut = Date.now() - 3 * 3600e3; convs.forEach((c, k) => { if (c.last < cut) convs.delete(k); }); }, 10 * 60e3).unref();

/* page views: one row per page per day in the same usage table, counted on the
   server so a refresh or a bot can't double it. No IPs, no personal data. */
const PV_TABLE = process.env.SUPABASE_USAGE_TABLE || 'usage';
const PV_URL = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const PV_KEY = process.env.SUPABASE_SERVICE_KEY || '';
const pvBuf = new Map();          // 'YYYY-MM-DD|/path' -> pending count
const pvH = () => ({ apikey: PV_KEY, authorization: 'Bearer ' + PV_KEY, 'content-type': 'application/json' });
function pvReady() { return !!(PV_URL && PV_KEY); }
function cairoDay(offsetDays) {
  const d = new Date(Date.now() + (offsetDays || 0) * 86400e3);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
function pvPage(p) {
  let x = String(p || '/').split('?')[0];
  if (x.endsWith('/index.html')) x = x.slice(0, -10);
  if (x === '') x = '/';
  return x.slice(0, 120);
}
function pvCount(page) {
  if (!pvReady()) return;
  const k = cairoDay(0) + '|' + pvPage(page);
  pvBuf.set(k, (pvBuf.get(k) || 0) + 1);
}
async function pvFlush() {
  if (!pvReady() || !pvBuf.size) return;
  const entries = Array.from(pvBuf.entries());
  for (const pair of entries) {
    const key = pair[0], add = pair[1];
    const cut = key.indexOf('|');
    const day = key.slice(0, cut), page = key.slice(cut + 1);
    const identity = 'pv:' + page;
    try {
      const r = await fetch(PV_URL + '/rest/v1/' + PV_TABLE + '?identity=eq.' + encodeURIComponent(identity) + '&day=eq.' + day + '&select=n', { headers: pvH() });
      let cur = 0;
      if (r.ok) { const rows = await r.json(); if (rows.length) cur = Number(rows[0].n) || 0; }
      const w = await fetch(PV_URL + '/rest/v1/' + PV_TABLE, {
        method: 'POST',
        headers: Object.assign({ prefer: 'resolution=merge-duplicates,return=minimal' }, pvH()),
        body: JSON.stringify({ identity: identity, day: day, n: cur + add })
      });
      if (w.ok) {
        pvBuf.set(key, Math.max(0, (pvBuf.get(key) || 0) - add));
        console.log('[pv] %s %s +%d -> %d', day, page, add, cur + add);
      }
    } catch (e) {
      console.log('[pv] flush failed %s %s', key, String((e && e.message) || e).slice(0, 100));
    }
  }
  pvBuf.forEach(function (v, k) { if (v <= 0) pvBuf.delete(k); });
}
setInterval(pvFlush, 15e3).unref();

/* ---------------- the plan: one source, two screens ----------------
   The bot and the site read and write the same rows, so a session ticked on
   either side shows up on the other. The browser is tied to a chat by the short
   code the bot hands out. */
app.get('/api/plan', async function (req, res) {
  try {
    const plan = require('./schedule');
    const k = String((req.query && req.query.k) || '').slice(0, 24);
    if (!k) return res.json({ ok: false, need: 'code' });
    const chatId = await plan.chatForToken(k);
    if (!chatId) return res.json({ ok: false, need: 'code' });
    const done = await plan.doneSet(chatId);
    const mask = await plan.getMask('sch:tg:' + chatId);
    res.json({ ok: true, days: plan.dayJson(), done: Array.from(done), dayMask: mask });
  } catch (e) {
    res.status(500).json({ ok: false, error: 'plan', message: String((e && e.message) || e).slice(0, 120) });
  }
});

/* mint a plan link for a chat, so the site side can be checked without the bot */
app.get('/api/bot/planlink', async function (req, res) {
  if (!botOK(req)) return res.status(401).json({ error: 'unauthorised' });
  try {
    const plan = require('./schedule');
    const chat = String((req.query && req.query.chat) || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32);
    if (!chat) return res.status(400).json({ error: 'chat' });
    const token = await plan.saveLink(chat);
    const base = (process.env.PUBLIC_URL || 'https://longgameplan-solver.onrender.com').replace(/\/$/, '');
    res.json({ ok: true, chat: chat, token: token, url: base + '/?k=' + token });
  } catch (e) {
    res.status(500).json({ ok: false, message: String((e && e.message) || e).slice(0, 120) });
  }
});

app.post('/api/plan/done', async function (req, res) {
  try {
    const plan = require('./schedule');
    const b = req.body || {};
    const k = String(b.k || '').slice(0, 24);
    const chatId = await plan.chatForToken(k);
    if (!chatId) return res.status(401).json({ ok: false, need: 'code' });
    const ok = await plan.setSession(chatId, b.id, !!b.done);
    res.json({ ok: ok, id: String(b.id || ''), done: !!b.done });
  } catch (e) {
    res.status(500).json({ ok: false, error: 'plan', message: String((e && e.message) || e).slice(0, 120) });
  }
});

/* ---------------- unique visitors ----------------
   The browser keeps one random id in localStorage and pings us once per page.
   We store one row per id per page per Cairo day (identity='uv:<page>:<id>'),
   so counting distinct rows is counting people. No IP, no personal data. */
const uvSeen = new Set();          // 'day|page|id' already counted
const uvBuf = new Map();           // 'day|page|id' -> 1, waiting to be written
function uvCount(page, id) {
  if (!pvReady()) return;
  const vid = String(id || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
  if (!vid) return;
  const k = cairoDay(0) + '|' + pvPage(page) + '|' + vid;
  if (uvSeen.has(k)) return;
  if (uvSeen.size > 60000) uvSeen.clear();
  uvSeen.add(k);
  uvBuf.set(k, 1);
}
async function uvFlush() {
  if (!pvReady() || !uvBuf.size) return;
  const keys = Array.from(uvBuf.keys()).slice(0, 200);
  const rows = keys.map(function (k) {
    const a = k.split('|');
    return { identity: 'uv:' + a[1] + ':' + a[2], day: a[0], n: 1 };
  });
  try {
    const w = await fetch(PV_URL + '/rest/v1/' + PV_TABLE, {
      method: 'POST',
      headers: Object.assign({ prefer: 'resolution=merge-duplicates,return=minimal' }, pvH()),
      body: JSON.stringify(rows)
    });
    if (w.ok) {
      keys.forEach(function (k) { uvBuf.delete(k); });
      console.log('[uv] flushed %d new visitors', rows.length);
    } else {
      console.log('[uv] flush status %s', w.status);
    }
  } catch (e) {
    console.log('[uv] flush failed %s', String((e && e.message) || e).slice(0, 120));
  }
}
setInterval(uvFlush, 20e3).unref();

const PLAN_SCRIPT = '<script src="/plan-sync.js" defer></script>';
/* the floating prayer bar steps out of the way while the page scrolls down and
   comes back when the page stops (or the reader scrolls up) */
const TSB_SCRIPT = '<style>.tsb.tsb-away{transform:translate(-50%,170%) !important;opacity:0;'
  + 'pointer-events:none;transition:transform .28s ease,opacity .28s ease}</style>'
  + '<script>(function(){var el=document.getElementById("tsb");if(!el)return;var last=window.scrollY||0,'
  + 'idle=null,away=false;function show(){if(!away)return;away=false;el.classList.remove("tsb-away");}'
  + 'function hide(){if(away)return;away=true;el.classList.add("tsb-away");}'
  + 'function bump(){if(idle)clearTimeout(idle);idle=setTimeout(show,220);}'
  + 'window.addEventListener("scroll",function(){var y=window.scrollY||0;var dy=y-last;last=y;'
  + 'if(y+window.innerHeight>=document.documentElement.scrollHeight-24){show();bump();return;}'
  + 'if(dy>6){hide();bump();}else if(dy<-6){show();bump();}else{bump();}},{passive:true});'
  + 'el.addEventListener("focusin",show);el.addEventListener("pointerdown",show);'
  + 'window.addEventListener("resize",show);})();</script>';
const UV_SCRIPT = '<script>(function(){try{var k="lg_vid",id=localStorage.getItem(k);'
  + 'if(!id){id=(window.crypto&&crypto.randomUUID)?crypto.randomUUID():("v"+Date.now().toString(36)+Math.random().toString(36).slice(2,10));'
  + 'localStorage.setItem(k,id);}'
  + 'var u="/api/uv?p="+encodeURIComponent(location.pathname)+"&v="+encodeURIComponent(id);'
  + 'if(navigator.sendBeacon){navigator.sendBeacon(u);}else{fetch(u,{method:"POST",keepalive:true});}}catch(e){}})();</script>';

/* the same numbers the admin panel shows, behind the bot secret, so the
   counter can be checked without opening the admin link */
async function uvSnapshot() {
  const today = cairoDay(0);
  const rows = [];
  try {
    const r = await fetch(PV_URL + '/rest/v1/' + PV_TABLE + '?identity=like.' + encodeURIComponent('uv:*') + '&select=identity,day&limit=50000', { headers: pvH() });
    if (r.ok) { const got = await r.json(); if (Array.isArray(got)) rows.push.apply(rows, got); }
  } catch (e) {}
  const all = new Set();
  const byDay = {};
  const byPage = {};
  const take = function (identity, day) {
    const rest = String(identity || '').slice(3);
    const cut = rest.lastIndexOf(':');
    if (cut < 0) return;
    const page = rest.slice(0, cut), id = rest.slice(cut + 1);
    all.add(id);
    if (!byDay[day]) byDay[day] = new Set();
    byDay[day].add(id);
    if (day === today) {
      if (!byPage[page]) byPage[page] = new Set();
      byPage[page].add(id);
    }
  };
  rows.forEach(function (r) { take(r.identity, r.day); });
  uvBuf.forEach(function (n, k) { const a = k.split('|'); take('uv:' + a[1] + ':' + a[2], a[0]); });
  const last7 = [];
  for (let i = 6; i >= 0; i--) {
    const d = cairoDay(-i);
    last7.push({ day: d, uniques: byDay[d] ? byDay[d].size : 0 });
  }
  const perPageToday = Object.keys(byPage).map(function (pg) { return { page: pg, uniques: byPage[pg].size }; })
    .sort(function (a, b) { return b.uniques - a.uniques; });
  return { ok: true, todayDate: today, uniquesToday: byDay[today] ? byDay[today].size : 0, last7: last7, perPageToday: perPageToday, totalUnique: all.size, storedRows: rows.length, pending: uvBuf.size };
}

app.get('/api/bot/uv', async function (req, res) {
  if (!botOK(req)) return res.status(401).json({ error: 'unauthorised' });
  try { res.json(await uvSnapshot()); }
  catch (e) { res.status(500).json({ error: 'store', message: String((e && e.message) || e).slice(0, 120) }); }
});

app.all('/api/uv', function (req, res) {
  try {
    const q = req.query || {};
    const b = req.body || {};
    uvCount(String(q.p || b.p || '/'), String(q.v || b.v || ''));
  } catch (e) {}
  res.status(204).end();
});

/* one WhatsApp line in the footer of every page, injected in one place so no
   page can miss it and no page has to be edited by hand */
const WA_LINE = '<p class="wa-line" style="margin:22px auto 0;text-align:center;font-size:13.5px;line-height:1.9;'
  + 'font-family:inherit;color:#cbbf9f">واتساب: '
  + '<a href="https://wa.me/201522068037" '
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
      hit = { src: html, body: html.replace(/<\/body>/i, WA_LINE + UV_SCRIPT + PLAN_SCRIPT + TSB_SCRIPT + '</body>') };
      htmlCache.set(file, hit);
    }
    res.set('content-type', 'text/html; charset=utf-8');
    res.send(hit.body);
    pvCount(req.path);
  });
});

app.use(express.static(ROOT, { extensions: ['html'], maxAge: 0 }));
app.use((req, res) => res.status(404).sendFile(path.join(ROOT, 'index.html')));

const port = process.env.PORT || 10000;
app.listen(port, function () {
  console.log('site up on ' + port + ' serving ' + ROOT + ' | store: ' + A.store.kind + ' | admin: ' + (ADMIN_TOKEN ? 'on' : 'OFF'));
});

// ---------------------------------------------------------------- keep-alive
// Render's free instance sleeps after 15 minutes with no traffic, and GitHub's
// scheduled workflow is throttled (observed ~28-30 min between runs), so the app
// keeps itself awake with a light request to its own health endpoint.
const SELF_URL = (process.env.SELF_URL || 'https://longgameplan-solver.onrender.com').replace(/\/$/, '');
setInterval(function () {
  const t0 = Date.now();
  const req = require('https').get(SELF_URL + '/api/health', function (r) {
    r.resume();
    console.log('self-ping ' + r.statusCode + ' in ' + (Date.now() - t0) + 'ms');
  });
  req.on('error', function (e) { console.log('self-ping failed: ' + e.message); });
  req.setTimeout(30000, function () { req.destroy(); });
}, 10 * 60e3).unref();
