// «ذاكر بسهولة» — the Telegram bot, served as a webhook by this same service.
// Telegram posts updates to a secret path; the answer comes from the same solver
// the site uses, in the same shape. No second service, no polling loop to die.
'use strict';
const crypto = require('crypto');
const { solveWithFallback } = require('./providers');
const { CHAPTERS, QUESTIONS } = require('./practice');
const { QUREO } = require('./qureo_python');
const plan = require('./schedule');
const hard = require('./hardq');
const research = require('./research');
const solverUi = require('./solver_ui');
const catalog = require('./catalog');

const TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';
const BOT_SECRET = process.env.BOT_SECRET || '';
const SITE = (process.env.PUBLIC_URL || 'https://longgameplan-solver.onrender.com').replace(/\/$/, '');
const HOOK_SECRET = crypto.createHash('sha256').update('tg:' + BOT_SECRET).digest('hex').slice(0, 32);
const HOOK_PATH = '/api/bot/tg/' + HOOK_SECRET;

// Subscription gate: off until CHANNEL_ID is set in the env.
const CHANNEL_ID = (process.env.CHANNEL_ID || '').trim();
const CHANNEL_URL = (process.env.CHANNEL_URL || '').trim() ||
  (CHANNEL_ID.startsWith('@') ? 'https://t.me/' + CHANNEL_ID.slice(1) : '');
const GATE_TTL = 60 * 1000;              // cache the membership answer per chat (short: a student may join now)
const gateCache = new Map();             // chatId -> {ok, t}

async function isSubscriber(chatId, fresh) {
  if (!CHANNEL_ID) return true;
  const now = Date.now();
  const c = gateCache.get(chatId);
  if (!fresh && c && now - c.t < GATE_TTL) return c.ok;
  let ok = false;
  try {
    const r = await api('getChatMember', { chat_id: CHANNEL_ID, user_id: chatId });
    const st = r && r.result && r.result.status;
    console.log('[tg] gate check chat=%s channel=%s status=%s fresh=%s', chatId, CHANNEL_ID, st || '?', !!fresh);
    ok = st === 'member' || st === 'administrator' || st === 'creator';
  } catch (e) {
    const msg = String((e && e.message) || '');
    console.error('[tg] getChatMember failed: %s', msg.slice(0, 160));
    // a broken gate (bot not an admin in the channel, wrong channel id, Telegram hiccup)
    // must not lock every student out: fail open and shout in the log instead
    ok = /member list is inaccessible|chat not found|not enough rights|too many requests|timed out|ETIMEDOUT|fetch failed/i.test(msg) ? true : false;
  }
  gateCache.set(chatId, { ok, t: now });
  return ok;
}

function gateKb() {
  const rows = [];
  if (CHANNEL_URL) rows.push([{ text: '📣 اشترك في القناة', url: CHANNEL_URL }]);
  rows.push([{ text: '✅ اشتركت، جرّب تاني', callback_data: 'regate' }]);
  return { inline_keyboard: rows };
}

const GATE_TEXT = '<b>اشترك الأول</b>\nالبوت ده لطلبة القناة. اشترك في القناة وبعدها ارجع كمل معايا.';

const BTN_ASK = 'اسأل مسألة';
const BTN_EXAM = 'امتحنّي';
const BTN_SUBJECTS = 'المواد';
const BTN_RESEARCH = 'البحث';
const BTN_SOLVE = 'ورقة حل';
const BTN_PLAN = 'الجدول';
const BTN_HARD = 'أسئلة صعبة';
const BTN_QUR = 'كيرو — بايثون';
const MAIN_KB = {
  keyboard: [[{ text: BTN_ASK }, { text: BTN_EXAM }], [{ text: BTN_PLAN }, { text: BTN_HARD }], [{ text: BTN_QUR }, { text: BTN_RESEARCH }], [{ text: BTN_SOLVE }, { text: BTN_SUBJECTS }]],
  resize_keyboard: true,
  is_persistent: true,
  input_field_placeholder: 'اكتب سؤالك أو اختار من الأزرار'
};
const SUBJECTS = [
  ['البرمجة والذكاء الاصطناعي', SITE + '/programming/'],
  ['التاريخ', SITE + '/history/'],
  ['اللغة العربية', SITE + '/arabic/'],
  ['اللغة الإنجليزية', SITE + '/english/']
];

const NOTE = [
  'أهلاً بيك 👋',
  'أنا مساعد مذاكرة تانية بكالوريا — بساعدك تفهم الدرس مش تحفظه.',
  '',
  'البوت لسه جديد، وكل يوم بنضيف فيه حاجة. فلو حسّيت إن الرد أخد وقت أو حاجة مش مظبوطة، متستعجلش عليّ — بتصلح بسرعة.',
  '',
  'وقريب: امتحانات ومواد جديدة.',
  '',
  'اسألني أي حاجة من تحت 👇'
].join('\n');

const WELCOME = [
  '<b>أنا ذاكر بسهولة — لتانية بكالوريا.</b>',
  'بيسألك وبيحل معاك خطوة بخطوة، وبيختبرك في الفصول، وبيوصلك لملفات كل مادة.',
  'ابعت سؤالك في أي وقت، أو اختار من الأزرار اللي تحت.',
  '',
  'الأزرار شغالة دايماً: <b>اسأل مسألة</b> · <b>امتحنّي</b> · <b>المواد</b>'
].join('\n');

function menuKb() {
  return { inline_keyboard: [
    [{ text: '✍️ اسأل مسألة', callback_data: 'ask' }, { text: '📝 امتحنّي', callback_data: 'exam' }],
    [{ text: '📚 المواد', callback_data: 'subjects' }]
  ] };
}

const HELP = [
  '<b>ذاكر بسهولة — لتانية بكالوريا</b>',
  'ابعت سؤالك في أي مادة وأنا أجاوبك بالخطوات، أو دوس «امتحنّي» وأسألك أنا.',
  '',
  'الأزرار اللي تحت شغالة في أي وقت:',
  '• <b>اسأل مسألة</b> — تكتب سؤالك وأنا أحله',
  '• <b>امتحنّي</b> — أسئلة فصل ورا فصل، والحكم على طول',
  '• <b>المواد</b> — مواد الموقع وملفاتها',
  '',
  'أوامر: /practice /new /help'
].join('\n');

const histories = new Map();   // chatId -> [{role,text}]
const practice = new Map();    // chatId -> {i, ans:{}}

/* ------------------------- load protection -------------------------
   One student can't flood the provider, and a crowd can't take the
   service down: per-user gap, a small queue, a cache, and clear words
   instead of silence when a provider answers 429. */
const ASK_GAP = 10 * 1000;      // a short breath between questions, feels natural
const ASK_PER_MIN = 12;         // per student: a real cap, not a nudge
const GLOBAL_PER_MIN = 60;      // the whole service: beyond this we say "busy"
const MAX_INFLIGHT = 3;         // solver calls running at the same time
const MAX_QUEUE = 25;           // waiting students before we say "busy"
const CACHE_TTL = 6 * 3600e3;   // same question answered within 6h: reuse
const CACHE_MAX = 600;
const lastAsk = new Map();      // chatId -> ts of last AI question
const minuteHits = new Map();   // chatId -> {t, n} questions in the current minute
const globalHits = { t: 0, n: 0 };
const askCache = new Map();     // normalised question -> {body, t}
const waiters = [];
let inflight = 0;

function normKey(text) {
  return String(text || '').toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627')
    .replace(/\u0649/g, '\u064A').replace(/\u0629/g, '\u0647')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ').trim().slice(0, 300);
}
function cacheGet(k) {
  const c = askCache.get(k);
  if (!c) return null;
  if (Date.now() - c.t > CACHE_TTL) { askCache.delete(k); return null; }
  return c.body;
}
function cacheSet(k, body) {
  if (askCache.size >= CACHE_MAX) {
    const first = askCache.keys().next();
    if (!first.done) askCache.delete(first.value);
  }
  askCache.set(k, { body: body, t: Date.now() });
}
function queued(fn) {
  return new Promise(function (resolve, reject) {
    const run = function () {
      inflight++;
      Promise.resolve().then(fn).then(resolve, reject).finally(function () {
        inflight--;
        const next = waiters.shift();
        if (next) next();
      });
    };
    if (inflight < MAX_INFLIGHT) run();
    else if (waiters.length < MAX_QUEUE) waiters.push(run);
    else { const e = new Error('queue full'); e.kind = 'busy'; reject(e); }
  });
}
function errorText(e) {
  const m = String((e && e.message) || e);
  if (e && e.kind === 'busy') return 'الخدمة مزحومة دلوقتي 🙏 جرّب بعد دقيقة.';
  if (/429|exhausted|quota|rate.?limit/i.test(m)) return 'الطلبات كتير دلوقتي. استنى دقيقة وجرّب تاني 🙏';
  if (/timed out/i.test(m)) return 'الرد اتأخر عن المعتاد. ابعت تاني بعد شوية.';
  return 'السؤال وصل بس الإجابة اتأخرت. ابعت تاني بعد شوية.';
}

/* one row per chat that ever talked to the bot, so "how many users" is a
   real number and not a guess (the in-memory maps die on every deploy) */
const SUPA_URL = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const SUPA_KEY = process.env.SUPABASE_SERVICE_KEY || '';
const SUPA_TABLE = process.env.SUPABASE_USAGE_TABLE || 'usage';
const SEEN_DAY = '2000-01-01';
const seenUsers = new Set();
function supaHeaders() {
  return { apikey: SUPA_KEY, authorization: 'Bearer ' + SUPA_KEY, 'content-type': 'application/json' };
}
async function rememberUser(chatId) {
  if (!SUPA_URL || !SUPA_KEY || !chatId) return;
  const key = String(chatId);
  if (seenUsers.has(key)) return;
  seenUsers.add(key);
  try {
    const r = await fetch(SUPA_URL + '/rest/v1/' + SUPA_TABLE, {
      method: 'POST',
      headers: Object.assign({ prefer: 'resolution=merge-duplicates,return=minimal' }, supaHeaders()),
      body: JSON.stringify({ identity: 'bot:tg:' + key, day: SEEN_DAY, n: 1 })
    });
    console.log('[tg] user seen chat=%s ok=%s totalThisRun=%d', key, r.ok, seenUsers.size);
  } catch (e) {
    console.log('[tg] user record failed chat=%s %s', key, String((e && e.message) || e).slice(0, 100));
  }
}
async function countUsers() {
  if (!SUPA_URL || !SUPA_KEY) return -1;
  try {
    const r = await fetch(SUPA_URL + '/rest/v1/' + SUPA_TABLE + '?identity=like.' + encodeURIComponent('bot:tg:*') + '&day=eq.' + SEEN_DAY + '&select=identity', { headers: supaHeaders() });
    if (!r.ok) return -1;
    const rows = await r.json();
    return Array.isArray(rows) ? rows.length : -1;
  } catch (e) { return -1; }
}

/* channels the bot is added to are logged so the subscription gate can be
   pointed at the right one without guessing a chat id */
const seenChats = new Map();   // id -> {id, username, title, type, why, at}
function noteChat(chat, why) {
  if (!chat || !chat.id) return;
  const type = chat.type || '';
  if (type !== 'channel' && type !== 'supergroup' && type !== 'group') return;
  seenChats.set(chat.id, {
    id: chat.id, username: chat.username || '', title: chat.title || '',
    type: type, why: why, at: new Date().toISOString()
  });
  console.log('[tg] chat seen why=%s id=%s username=%s title=%s', why, chat.id, chat.username || '-', chat.title || '-');
}

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

async function api(method, body) {
  const r = await fetch('https://api.telegram.org/bot' + TOKEN + '/' + method, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body || {})
  });
  let j = null;
  try { j = await r.json(); } catch (e) {}
  if (!r.ok || (j && j.ok === false)) {
    throw new Error(method + ' ' + r.status + ' ' + JSON.stringify((j && j.description) || '').slice(0, 200));
  }
  return j;
}

function chunks(text, size = 3900) {
  if (text.length <= size) return [text];
  const parts = [];
  let cur = '';
  for (const line of text.split('\n')) {
    let l = line;
    while (l.length > size) { if (cur) { parts.push(cur); cur = ''; } parts.push(l.slice(0, size)); l = l.slice(size); }
    if ((cur + '\n' + l).length > size) { if (cur) parts.push(cur); cur = l; }
    else cur = cur ? cur + '\n' + l : l;
  }
  if (cur) parts.push(cur);
  return parts;
}

async function send(chatId, text, extra) {
  const bits = chunks(text);
  for (let i = 0; i < bits.length; i++) {
    const body = Object.assign({
      chat_id: chatId,
      text: bits[i],
      parse_mode: 'HTML',
      disable_web_page_preview: true
    }, i === bits.length - 1 ? (extra || {}) : {});
    await api('sendMessage', body);
  }
}

function shapeAnswer(d) {
  const out = [];
  const intro = String(d.intro || '').trim();
  if (intro) out.push('<b>الفكرة</b>\n' + esc(intro));
  const steps = (d.steps || []).filter((s) => s && (s.title || s.detail));
  if (steps.length) {
    const block = ['<b>الخطوات</b>'];
    steps.forEach((s, i) => {
      const t = esc(String(s.title || '').trim());
      const det = esc(String(s.detail || '').trim());
      block.push(t ? (i + 1) + '. <b>' + t + '</b>\n' + det : (i + 1) + '. ' + det);
    });
    out.push(block.join('\n'));
  }
  const answer = String(d.answer || '').trim();
  if (answer) out.push('<b>الإجابة</b>\n' + esc(answer));
  const trap = String(d.trap || '').trim();
  if (trap) out.push('<b>خد بالك</b>\n' + esc(trap));
  return out.join('\n\n');
}

/* ------------------------------ qureo python ------------------------------ */
function qureoTotal() { return QUREO.reduce((n, c) => n + c.qs.length, 0); }

function qureoEntry() {
  const rows = [];
  let row = [];
  QUREO.forEach((c, i) => {
    row.push({ text: c.seq + ' · ' + c.name, callback_data: 'qc|' + i });
    if (row.length === 2) { rows.push(row); row = []; }
  });
  if (row.length) rows.push(row);
  rows.push([{ text: '🔙 القائمة', callback_data: 'menu' }]);
  return {
    text: '<b>كيرو — بايثون</b>\n' + QUREO.length + ' فصل · ' + qureoTotal() + ' سؤال من منصة كيرو، بترتيب المنصة.\nاختار الفصل:',
    kb: { inline_keyboard: rows }
  };
}

function qureoQ(ch, i) {
  const c = QUREO[ch];
  if (!c) return qureoEntry();
  const k = Math.max(0, Math.min(i, c.qs.length - 1));
  const q = c.qs[k];
  const rows = [[{ text: '👀 شوف الإجابة', callback_data: 'qa|' + ch + '|' + k }]];
  if (k + 1 < c.qs.length) rows.push([{ text: 'السؤال اللي بعده', callback_data: 'qq|' + ch + '|' + (k + 1) }]);
  rows.push([{ text: '🔙 الفصول', callback_data: 'qr0' }]);
  return {
    text: '<b>' + esc(c.seq + ' · ' + c.name) + '</b>\nسؤال ' + (k + 1) + ' من ' + c.qs.length + '\n\n' + esc(q.q),
    kb: { inline_keyboard: rows }
  };
}

function qureoA(ch, i) {
  const c = QUREO[ch];
  const q = c.qs[i];
  const rows = [];
  if (i + 1 < c.qs.length) rows.push([{ text: 'السؤال اللي بعده', callback_data: 'qq|' + ch + '|' + (i + 1) }]);
  rows.push([{ text: '🔙 الفصول', callback_data: 'qr0' }]);
  return {
    text: '<b>' + esc(c.seq + ' · ' + c.name) + '</b>\nسؤال ' + (i + 1) + ' من ' + c.qs.length
      + '\n\n<b>الإجابة الصح</b>\n<code>' + esc(q.a) + '</code>\n\n<b>ليه</b>\n' + esc(q.why),
    kb: { inline_keyboard: rows }
  };
}

/* ------------------------------ hard questions ------------------------------ */
const hq = new Map();   // chatId -> {list, i, ans:{}}

function hardEntry() {
  const n = hard.ALL.length;
  if (!n) {
    return { text: '<b>أسئلة صعبة</b>\nالبنك لسه فاضي — أول ما توصل الأسئلة هتلاقيها هنا، مقسمة مادة ومادة ودرس ودرس.', kb: { inline_keyboard: [[{ text: '🔙 القائمة', callback_data: 'menu' }]] } };
  }
  const rows = hard.subjects().map((sub, si) => [{ text: sub, callback_data: 'hs|' + si }]);
  return { text: '<b>أسئلة صعبة</b>\n' + n + ' سؤال. اختار المادة:', kb: { inline_keyboard: rows } };
}

function hqText(list, i) {
  const q = list[i];
  let t = '<b>سؤال صعب</b>\n' + (i + 1) + ' من ' + list.length;
  if (q.difficulty) t += ' · ' + esc(q.difficulty);
  t += '\n\n' + esc(q.question);
  if (q.source_name) t += '\n\n<i>' + esc(q.source_name) + '</i>';
  return t;
}

function hqKeyboard(list, i, si) {
  const q = list[i];
  const letters = ['أ', 'ب', 'ج', 'د'];
  const rows = [];
  let row = [];
  q.options.forEach((opt, idx) => {
    let label = (letters[idx] || String(idx + 1)) + ') ' + opt;
    if (label.length > 60) label = label.slice(0, 57) + '…';
    row.push({ text: label, callback_data: 'ha|' + i + '|' + idx });
    if (row.length === 2) { rows.push(row); row = []; }
  });
  if (row.length) rows.push(row);
  if (si !== undefined) rows.push([{ text: '🔙 رجوع للوحدات', callback_data: 'hs|' + si }]);
  return { inline_keyboard: rows };
}

/* ------------------------------ plan ------------------------------ */
const PAGE = 15;

function identityOf(chatId) { return 'sch:tg:' + chatId; }

function daysKeyboard(page) {
  const ds = plan.days();
  const start = page * PAGE;
  const slice = ds.slice(start, start + PAGE);
  const rows = [];
  let row = [];
  slice.forEach((d, i) => {
    row.push({ text: 'يوم ' + plan.AR(d.day), callback_data: 'd|' + (start + i) });
    if (row.length === 3) { rows.push(row); row = []; }
  });
  if (row.length) rows.push(row);
  const nav = [];
  if (page > 0) nav.push({ text: '◀️ اللي قبله', callback_data: 'pg|' + (page - 1) });
  if (start + PAGE < ds.length) nav.push({ text: 'اللي بعده ▶️', callback_data: 'pg|' + (page + 1) });
  if (nav.length) rows.push(nav);
  return { inline_keyboard: rows };
}

async function dayView(chatId, index) {
  const ds = plan.days();
  const d = ds[index];
  if (!d) return 'مفيش يوم بالرقم ده.';
  const mask = await plan.getMask(identityOf(chatId));
  const done = (mask & (1 << index)) !== 0;
  const text = (done ? '✅ ' : '') + plan.dayText(index);
  const token = await plan.saveLink(chatId);
  const kb = { inline_keyboard: [
    [{ text: done ? '✔️ متعلم عليه خلص' : '✅ علّم إن خلص', callback_data: 'done|' + index }],
    [{ text: '🔗 افتح جدولك على الموقع', url: SITE + '/?k=' + token }],
    [{ text: '🔙 رجوع للجدول', callback_data: 'pg|' + Math.floor(index / PAGE) }]
  ] };
  return { text, kb };
}

/* ------------------------------ practice ------------------------------ */
function qText(i) {
  const q = QUESTIONS[i];
  let head = '<b>' + esc(q.k) + '</b>\nسؤال ' + (i + 1) + ' من ' + QUESTIONS.length + '\n\n' + esc(q.q);
  if (q.code) head += '\n\n<pre>' + esc(q.code) + '</pre>';
  return head;
}

function qKeyboard(i) {
  const q = QUESTIONS[i];
  const letters = ['أ', 'ب', 'ج', 'د'];
  const rows = [];
  let row = [];
  q.o.forEach((opt, idx) => {
    let label = (letters[idx] || String(idx + 1)) + ') ' + opt;
    if (label.length > 60) label = label.slice(0, 57) + '…';
    row.push({ text: label, callback_data: 'ans|' + i + '|' + idx });
    if (row.length === 2) { rows.push(row); row = []; }
  });
  if (row.length) rows.push(row);
  return { inline_keyboard: rows };
}

async function startPractice(chatId, viaCallbackMsg) {
  practice.set(chatId, { i: 0, ans: {} });
  const intro = '<b>' + esc(CHAPTERS[0].name) + '</b>\n' + QUESTIONS.length +
    ' سؤال. اختار الإجابة، وهقولك على طول صح ولا غلط وليه.';
  if (viaCallbackMsg) {
    await api('editMessageText', { chat_id: chatId, message_id: viaCallbackMsg, text: intro, parse_mode: 'HTML' });
    await send(chatId, qText(0), { reply_markup: qKeyboard(0) });
  } else {
    await send(chatId, intro, { reply_markup: MAIN_KB });
    await send(chatId, qText(0), { reply_markup: qKeyboard(0) });
  }
}

async function onCallback(cq) {
  const chatId = cq.message && cq.message.chat && cq.message.chat.id;
  const msgId = cq.message && cq.message.message_id;
  const parts = String(cq.data || '').split('|');
  await api('answerCallbackQuery', { callback_query_id: cq.id }).catch(() => {});
  if (!chatId) return;

  if (parts[0] === 'pr') return startPractice(chatId, msgId);
  if (parts[0] === 'regate') {
    gateCache.delete(chatId);
    const ok = await isSubscriber(chatId, true);
    if (!ok) return api('answerCallbackQuery', { callback_query_id: cq.id, text: 'لسه مش شايفك في القناة', show_alert: true }).catch(() => {});
    return api('editMessageText', { chat_id: chatId, message_id: msgId, text: 'تمام ✅\nاختار:', parse_mode: 'HTML', reply_markup: menuKb() });
  }
  if (parts[0] === 'menu') {
    return api('editMessageText', { chat_id: chatId, message_id: msgId, text: 'اختار:', parse_mode: 'HTML', reply_markup: menuKb() });
  }
  if (parts[0] === 'research') {
    const e = researchEntry();
    rs.set(chatId, { step: 'subject' });
    return api('editMessageText', { chat_id: chatId, message_id: msgId, text: e.text, parse_mode: 'HTML', reply_markup: e.kb });
  }
  if (parts[0] === 'rs') {
    const si = Number(parts[1]);
    const sub = research.SUBJECTS[si];
    if (!sub) return api('answerCallbackQuery', { callback_query_id: cq.id, text: 'ابدأ من الأول', show_alert: false }).catch(() => {});
    rs.set(chatId, { subject: sub, step: 'topic' });
    const list = catalog.topics(sub);
    const rows = list.map((t, ti) => [{ text: t.title, callback_data: 'rt|' + si + '|' + ti }]);
    rows.push([{ text: '✍️ اكتب موضوعك', callback_data: 'rq|' + si }]);
    rows.push([{ text: '🔙 المواد', callback_data: 'research' }]);
    console.log('[tg] research topics chat=%s subject=%s n=%d', chatId, sub, list.length);
    return api('editMessageText', {
      chat_id: chatId, message_id: msgId, parse_mode: 'HTML',
      text: '<b>' + esc(sub) + '</b>\n' + plan.AR(list.length) + ' موضوع رسمي. اختار موضوع أو اكتب موضوعك:',
      reply_markup: { inline_keyboard: rows }
    });
  }
  if (parts[0] === 'rt') {
    const si = Number(parts[1]), ti = Number(parts[2]);
    const sub = research.SUBJECTS[si];
    const t = catalog.topics(sub)[ti];
    if (!t) return api('answerCallbackQuery', { callback_query_id: cq.id, text: 'ابدأ من الأول', show_alert: false }).catch(() => {});
    await api('answerCallbackQuery', { callback_query_id: cq.id, text: 'بجهّز الإطار…' }).catch(() => {});
    const st = { subject: sub, step: 'plan', code: t.code, title: t.title, question: t.title + ' — ' + t.q };
    rs.set(chatId, st);
    console.log('[tg] research topic chat=%s code=%s', chatId, t.code);
    return askTeam(chatId, st);
  }
  if (parts[0] === 'rg') {
    const st = rs.get(chatId);
    if (!st || !st.subject) return api('answerCallbackQuery', { callback_query_id: cq.id, text: 'ابدأ بحث جديد', show_alert: false }).catch(() => {});
    await api('answerCallbackQuery', { callback_query_id: cq.id, text: 'بجدد الإطار…' }).catch(() => {});
    return researchPlan(chatId, st);
  }
  if (parts[0] === 'rq') {
    const sub = research.SUBJECTS[Number(parts[1])];
    if (!sub) return;
    await api('answerCallbackQuery', { callback_query_id: cq.id, text: 'بجهّز ٣ صيغ…' }).catch(() => {});
    await api('sendChatAction', { chat_id: chatId, action: 'typing' }).catch(() => {});
    let text;
    try {
      text = await queued(() => research.questions(sub));
    } catch (e) {
      return send(chatId, 'مقدرتش أقترح صيغ دلوقتي. اكتب سؤالك بنفسك وأنا أكمّل معاك.', { reply_markup: MAIN_KB });
    }
    rs.set(chatId, { subject: sub, step: 'question' });
    return send(chatId, withRule('<b>٣ صيغ مقترحة لسؤال البحث — ' + esc(sub) + '</b>\n' + esc(text) + '\n\nاختار واحدة وابعتها زي ما هي، أو عدّلها.'));
  }
  if (parts[0] === 'rx') {
    const st = rs.get(chatId);
    if (!st || !st.planText) return api('answerCallbackQuery', { callback_query_id: cq.id, text: 'ابدأ بحث جديد الأول', show_alert: false }).catch(() => {});
    await api('answerCallbackQuery', { callback_query_id: cq.id, text: 'بجهّز الملف…' }).catch(() => {});
    try {
      const html = research.exportDoc({ subject: st.subject, title: st.title || st.question, question: st.question, planText: st.planText, sources: st.sources, team: st.team });
      const htmlPrint = research.exportDoc({ subject: st.subject, title: st.title || st.question, question: st.question, planText: st.planText, sources: st.sources, team: st.team, shortSources: true });
      const pdfmod = require('./pdf');
      if (pdfmod.available()) {
        try {
          const buf = await pdfmod.htmlToPdf(htmlPrint);
          await sendPdf(chatId, 'research.pdf', buf, 'ملف البحث PDF: غلاف + فهرس + أقسام ومصادرها + أسئلة المناقشة.');
          console.log('[tg] research pdf chat=%s bytes=%d', chatId, buf.length);
          return;
        } catch (e2) {
          console.error('[tg] pdf failed chat=%s %s', chatId, String((e2 && e2.message) || e2).slice(0, 160));
          await send(chatId, 'الـPDF مطلعش دلوقتي — بعتلك نفس الملف جاهز للطباعة، دوس «اطبع / احفظ PDF».', { reply_markup: MAIN_KB });
        }
      }
      await sendDoc(chatId, 'research-plan.html', html, 'ملف البحث: غلاف + فهرس + أقسام ومصادرها + أسئلة المناقشة. افتحه واطبعه PDF.');
      console.log('[tg] research export chat=%s', chatId);
    } catch (e) {
      console.error('[tg] research export failed chat=%s %s', chatId, String((e && e.message) || e).slice(0, 160));
      await send(chatId, 'مقدرتش أبعت الملف دلوقتي. جرّب تاني.', { reply_markup: MAIN_KB });
    }
    return;
  }
  if (parts[0] === 'spdf') {
    const s = ss.get(chatId);
    if (!s || !s.sheet) return api('answerCallbackQuery', { callback_query_id: cq.id, text: 'ابعت السؤال تاني', show_alert: false }).catch(() => {});
    await api('answerCallbackQuery', { callback_query_id: cq.id, text: 'بجهّز الـPDF…' }).catch(() => {});
    try {
      const buf = await solverUi.pdf(s.sheet, s.subject);
      if (buf) {
        await sendPdf(chatId, 'solution.pdf', buf, 'ورقة الحل PDF — شرح وتدريب، مش تسليم واجب.');
        console.log('[tg] solve pdf chat=%s bytes=%d', chatId, buf.length);
        return;
      }
    } catch (e) {
      console.error('[tg] solve pdf failed chat=%s %s', chatId, String((e && e.message) || e).slice(0, 160));
    }
    return send(chatId, 'الـPDF مطلعش دلوقتي. جرّب تاني بعد شوية.', { reply_markup: MAIN_KB });
  }
  if (parts[0] === 'snew') {
    ss.set(chatId, { step: 'q' });
    return send(chatId, solverUi.INTRO, { reply_markup: MAIN_KB });
  }
  if (parts[0] === 'rteamskip') {
    const st2 = rs.get(chatId);
    if (!st2 || !st2.question) return api('answerCallbackQuery', { callback_query_id: cq.id, text: 'ابدأ من الأول', show_alert: false }).catch(() => {});
    st2.team = { names: [] };
    await api('answerCallbackQuery', { callback_query_id: cq.id, text: 'تمام' }).catch(() => {});
    return researchPlan(chatId, st2);
  }
  if (parts[0] === 'rr') {
    const st = rs.get(chatId) || { subject: research.SUBJECTS[0] };
    st.step = 'draft';
    rs.set(chatId, st);
    return api('editMessageText', {
      chat_id: chatId, message_id: msgId,
      text: '<b>مراجعة المسودة</b>\nابعت مسودتك زي ما هي (نص عادي، أي طول).\n\nهقولك إيه الناقص، وإيه اللي محتاج مصدر، وإيه اللي ضعيف أو شكله منسوخ، وإزاي تنسّق المراجع.\n\n<i>' + research.RULE + '</i>',
      parse_mode: 'HTML'
    });
  }
  if (parts[0] === 'hs') {
    const subs = hard.subjects();
    const si = Number(parts[1]);
    const sub = subs[si];
    if (!sub) return api('answerCallbackQuery', { callback_query_id: cq.id, text: 'ابدأ من الأول', show_alert: false }).catch(() => {});
    const us = hard.units(sub);
    const rows = us.map((u, ui) => [{ text: u + ' · ' + plan.AR(hard.unitCount(sub, u)) + ' سؤال', callback_data: 'hu|' + si + '|' + ui }]);
    rows.push([{ text: '🔙 المواد', callback_data: 'hard' }]);
    return api('editMessageText', { chat_id: chatId, message_id: msgId, text: '<b>' + esc(sub) + '</b>\n' + plan.AR(us.length) + ' وحدة. اختار الوحدة:', parse_mode: 'HTML', reply_markup: { inline_keyboard: rows } });
  }
  if (parts[0] === 'hard') {
    const e = hardEntry();
    return api('editMessageText', { chat_id: chatId, message_id: msgId, text: e.text, parse_mode: 'HTML', reply_markup: e.kb });
  }
  if (parts[0] === 'hu') {
    const subs = hard.subjects();
    const si = Number(parts[1]);
    const sub = subs[si];
    const unit = sub ? hard.units(sub)[Number(parts[2])] : null;
    const list = (sub && unit) ? hard.pickUnit(sub, unit) : [];
    if (!list.length) return api('answerCallbackQuery', { callback_query_id: cq.id, text: 'مفيش أسئلة في الوحدة دي', show_alert: false }).catch(() => {});
    hq.set(chatId, { list, i: 0, ans: {}, si: si });
    console.log('[tg] hard start chat=%s unit=%s n=%d', chatId, unit, list.length);
    return api('editMessageText', { chat_id: chatId, message_id: msgId, text: hqText(list, 0), parse_mode: 'HTML', reply_markup: hqKeyboard(list, 0, si) });
  }
  if (parts[0] === 'ha') {
    const st = hq.get(chatId);
    if (!st) return api('answerCallbackQuery', { callback_query_id: cq.id, text: 'ابدأ من الأول', show_alert: false }).catch(() => {});
    const i = Number(parts[1]), picked = Number(parts[2]);
    if (st.ans[i] !== undefined) return;
    const q = st.list[i];
    const ok = picked === q.correct_index;
    st.ans[i] = ok;
    const body = (ok ? '<b>✅ صح</b>' : '<b>❌ غلط</b>\nالإجابة الصح: <b>' + esc(q.options[q.correct_index]) + '</b>')
      + (q.explanation ? '\n\n' + esc(q.explanation) : '')
      + (q.source_url ? '\n\n<a href="' + esc(q.source_url) + '">' + esc(q.source_name || 'المصدر') + '</a>' : '');
    const next = i + 1;
    const kb = next < st.list.length
      ? { inline_keyboard: [[{ text: 'السؤال اللي بعده', callback_data: 'hn|' + next }]] }
      : { inline_keyboard: [[{ text: 'شوف النتيجة', callback_data: 'hend' }]] };
    return api('editMessageText', { chat_id: chatId, message_id: msgId, text: body, parse_mode: 'HTML', reply_markup: kb });
  }
  if (parts[0] === 'hn') {
    const st = hq.get(chatId);
    if (!st) return;
    const i = Number(parts[1]);
    st.i = i;
    return api('editMessageText', { chat_id: chatId, message_id: msgId, text: hqText(st.list, i), parse_mode: 'HTML', reply_markup: hqKeyboard(st.list, i, st.si) });
  }
  if (parts[0] === 'hend') {
    const st = hq.get(chatId) || { list: [], ans: {} };
    const total = st.list.length || 1;
    const right = Object.keys(st.ans).filter((k) => st.ans[k]).length;
    const lines = ['<b>النتيجة</b>\n' + right + ' من ' + st.list.length + ' · ' + Math.round((right / total) * 100) + '٪'];
    const wrong = Object.keys(st.ans).filter((k) => !st.ans[k]).map((k) => st.list[Number(k)].lesson);
    const tops = [...new Set(wrong)].slice(0, 2);
    if (tops.length) lines.push('<b>تراجع إيه</b>\n' + tops.map((t) => '• ' + esc(t)).join('\n'));
    hq.delete(chatId);
    return api('editMessageText', { chat_id: chatId, message_id: msgId, text: lines.join('\n\n'), parse_mode: 'HTML', reply_markup: { inline_keyboard: [[{ text: 'من الأول', callback_data: 'hard' }]] } });
  }
  if (parts[0] === 'pg') {
    return api('editMessageText', {
      chat_id: chatId, message_id: msgId, parse_mode: 'HTML',
      text: '<b>الخطة</b>\n' + plan.AR(plan.days().length) + ' يوم. دوس على اليوم اللي عايزه:',
      reply_markup: daysKeyboard(Number(parts[1]) || 0)
    });
  }
  if (parts[0] === 'd') {
    const v = await dayView(chatId, Number(parts[1]));
    console.log('[tg] day view chat=%s idx=%s chars=%d', chatId, parts[1], v.text.length);
    return api('editMessageText', { chat_id: chatId, message_id: msgId, parse_mode: 'HTML', text: v.text, reply_markup: v.kb });
  }
  if (parts[0] === 'done') {
    const idx = Number(parts[1]);
    await plan.markDay(identityOf(chatId), idx);
    // the day is done, so every session inside it is done on the site too
    const dDone = plan.days()[idx];
    if (dDone) {
      for (const ss of dDone.sessions) { await plan.setSession(chatId, ss.id, true); }
    }
    const v = await dayView(chatId, idx);
    return api('editMessageText', { chat_id: chatId, message_id: msgId, parse_mode: 'HTML', text: 'تم ✅\n\n' + v.text, reply_markup: v.kb });
  }
  if (parts[0] === 'qr' || parts[0] === 'qr0') {
    const v = qureoEntry();
    return api('editMessageText', { chat_id: chatId, message_id: msgId, parse_mode: 'HTML', text: v.text, reply_markup: v.kb });
  }
  if (parts[0] === 'qc') {
    const v = qureoQ(Number(parts[1]), Number(parts[2]) || 0);
    return api('editMessageText', { chat_id: chatId, message_id: msgId, parse_mode: 'HTML', text: v.text, reply_markup: v.kb });
  }
  if (parts[0] === 'qq') {
    const v = qureoQ(Number(parts[1]), Number(parts[2]) || 0);
    return api('editMessageText', { chat_id: chatId, message_id: msgId, parse_mode: 'HTML', text: v.text, reply_markup: v.kb });
  }
  if (parts[0] === 'qa') {
    const v = qureoA(Number(parts[1]), Number(parts[2]) || 0);
    return api('editMessageText', { chat_id: chatId, message_id: msgId, parse_mode: 'HTML', text: v.text, reply_markup: v.kb });
  }
  if (parts[0] === 'ask') return send(chatId, 'ابعت المسألة زي ما هي — نص أو صورة، وأنا أحلها بالخطوات.', { reply_markup: MAIN_KB });
  if (parts[0] === 'again') return send(chatId, 'ابعت المسألة الجديدة.', { reply_markup: MAIN_KB });
  if (parts[0] === 'exam') { practice.delete(chatId); return startPractice(chatId, null); }
  if (parts[0] === 'subjects') {
    const rows = SUBJECTS.map(([name, url]) => [{ text: name, url: url }]);
    rows.push([{ text: 'تدريب — تطبيقات الويب', callback_data: 'pr|0' }]);
    return send(chatId, '<b>المواد</b>\nكل مادة ليها صفحتها وملفاتها الـPDF على الموقع. اختار:', { reply_markup: { inline_keyboard: rows } });
  }

  if (parts[0] === 'ans') {
    const i = Number(parts[1]);
    const picked = Number(parts[2]);
    const st = practice.get(chatId) || { i: 0, ans: {} };
    if (st.ans[i] !== undefined) return;
    const q = QUESTIONS[i];
    const ok = picked === q.a;
    st.ans[i] = ok;
    practice.set(chatId, st);
    const body = ok
      ? '<b>✅ صح</b>\n\n' + esc(q.why)
      : '<b>❌ غلط</b>\nالإجابة الصح: <b>' + esc(q.o[q.a]) + '</b>\n\n' + esc(q.why);
    const next = i + 1;
    const kb = next < QUESTIONS.length
      ? { inline_keyboard: [[{ text: 'السؤال اللي بعده', callback_data: 'go|' + next }]] }
      : { inline_keyboard: [[{ text: 'شوف النتيجة', callback_data: 'end' }]] };
    return api('editMessageText', { chat_id: chatId, message_id: msgId, text: body, parse_mode: 'HTML', reply_markup: kb });
  }

  if (parts[0] === 'go') {
    const i = Number(parts[1]);
    const st = practice.get(chatId) || { i: 0, ans: {} };
    st.i = i;
    practice.set(chatId, st);
    return api('editMessageText', { chat_id: chatId, message_id: msgId, text: qText(i), parse_mode: 'HTML', reply_markup: qKeyboard(i) });
  }

  if (parts[0] === 'end') {
    const st = practice.get(chatId) || { ans: {} };
    const ans = st.ans || {};
    const total = QUESTIONS.length;
    const right = Object.keys(ans).filter((k) => ans[k]).length;
    const pct = Math.round((right / total) * 100);
    const tags = {};
    Object.keys(ans).forEach((k) => { if (!ans[k]) { const t = QUESTIONS[Number(k)].tag; tags[t] = (tags[t] || 0) + 1; } });
    const tops = Object.keys(tags).sort((a, b) => tags[b] - tags[a]).slice(0, 2);
    const lines = ['<b>النتيجة</b>\n' + right + ' من ' + total + ' · ' + pct + '٪'];
    if (tops.length) {
      lines.push('<b>الحاجتين اللي تراجعهم</b>\n' + tops.map((t) => '• ' + esc(t)).join('\n'));
      lines.push('المراجعة على الموقع:\n' + SITE + '/programming/review/');
    } else {
      lines.push('مفيش حاجة غلط. جرّب تاني بعد يومين.');
    }
    practice.delete(chatId);
    return api('editMessageText', {
      chat_id: chatId, message_id: msgId, text: lines.join('\n\n'), parse_mode: 'HTML',
      reply_markup: { inline_keyboard: [[{ text: 'من الأول', callback_data: 'pr|0' }]] }
    });
  }
}

/* ------------------------------ research project ------------------------------ */
const rs = new Map();   // chatId -> { subject, step: 'question' | 'draft', question }
const ss = new Map();   // chatId -> { step: 'q', sheet, subject } — ورقة حل

function researchEntry() {
  const rows = research.SUBJECTS.map((sub, i) => [{ text: sub, callback_data: 'rs|' + i }]);
  rows.push([{ text: '🔙 القائمة', callback_data: 'menu' }]);
  return {
    text: '<b>مساعد البحث</b>\nمشروع البكالوريا البحثي: ٤ مشروعات، ١٥ درجة جوه كل مادة، والتقييم فردي في الجلسات.\n\nأنا بساعدك تعمل البحث بنفسك: خطة، أسئلة إرشادية، مصادر، ومراجعة مسودتك — مش بكتب البحث عنك.\n\nاختار المادة:',
    kb: { inline_keyboard: rows }
  };
}

function askQuestion(subject) {
  return '<b>' + esc(subject) + '</b>\nاكتب سؤال البحث اللي عايز تشتغل عليه في سطر أو اتنين.\n\nمش عارف تبدأ منين؟ دوس «ساعدني أصيغ السؤال» وأنا أقترح عليك ٣ صيغ تختار منها.';
}

function withRule(t) { return t + '\n\n<i>' + research.RULE + '</i>'; }

function sourcesText(list) {
  return '<b>مصادر تبدأ منها</b>\n' + list.map((s, i) => (i + 1) + '. <a href="' + esc(s.u) + '">' + esc(s.t) + '</a>').join('\n');
}

function planKeyboard() {
  return { inline_keyboard: [
    [{ text: '📄 ملف البحث', callback_data: 'rx' }, { text: '✍️ راجع مسودتي', callback_data: 'rr' }],
    [{ text: '🔄 إعادة إنشاء', callback_data: 'rg' }, { text: '🆕 نسخة جديدة', callback_data: 'research' }]
  ] };
}

async function sendDoc(chatId, filename, content, caption) {
  const form = new FormData();
  form.append('chat_id', String(chatId));
  form.append('document', new Blob([content], { type: 'text/html; charset=utf-8' }), filename);
  if (caption) form.append('caption', caption);
  const r = await fetch('https://api.telegram.org/bot' + TOKEN + '/sendDocument', { method: 'POST', body: form });
  const j = await r.json().catch(function () { return {}; });
  if (!r.ok || j.ok === false) throw new Error('sendDocument ' + r.status + ' ' + JSON.stringify(j.description || '').slice(0, 120));
  return j;
}

async function sendPdf(chatId, filename, buf, caption) {
  const form = new FormData();
  form.append('chat_id', String(chatId));
  form.append('document', new Blob([buf], { type: 'application/pdf' }), filename);
  if (caption) form.append('caption', caption);
  const r = await fetch('https://api.telegram.org/bot' + TOKEN + '/sendDocument', { method: 'POST', body: form });
  const j = await r.json().catch(function () { return {}; });
  if (!r.ok || j.ok === false) throw new Error('sendDocument ' + r.status + ' ' + JSON.stringify(j.description || '').slice(0, 120));
  return j;
}

const TEAM_PROMPT = '<b>بيانات الفريق</b>\nابعتلي في رسالة واحدة:\n'    + '• أسماء الطلاب (كل اسم في سطر أو بينهم فاصلة — لحد ٥)\n'    + '• المدرسة: ...\n• المعلم: ...\n• التاريخ: ...\n\n'    + '<i>مثال:\nأحمد علي، سارة محمد\nالمدرسة: مدرسة النور\nالمعلم: أ. حسن\nالتاريخ: ٢٩ مارس ٢٠٢٧</i>';
function askTeam(chatId, st) {
  st.step = 'team';
  rs.set(chatId, st);
  return send(chatId, TEAM_PROMPT, { reply_markup: { inline_keyboard: [[{ text: '⏭️ تخطّى (تتكتب بالقلم)', callback_data: 'rteamskip' }]] } });
}

async function researchPlan(chatId, state) {
  await api('sendChatAction', { chat_id: chatId, action: 'typing' }).catch(() => {});
  const src = research.sources(state.subject, state.question);
  let text;
  try {
    text = await queued(() => research.outline(state.subject, state.question, src, state.team));
  } catch (e) {
    console.error('[tg] research plan failed chat=%s %s', chatId, String((e && e.message) || e).slice(0, 200));
    return send(chatId, 'مقدرتش أجهّز الخطة دلوقتي. جرّب تاني بعد شوية.', { reply_markup: MAIN_KB });
  }
  state.planText = text;
  state.sources = src;
  state.step = 'plan';
  rs.set(chatId, state);
  console.log('[tg] research plan chat=%s subject=%s chars=%d', chatId, state.subject, text.length);
  await send(chatId, withRule(sourcesText(src)), { reply_markup: MAIN_KB });
  return send(chatId, withRule('<b>خطة البحث</b>\n' + esc(text)), { reply_markup: planKeyboard() });
}

async function researchReview(chatId, state) {
  await api('sendChatAction', { chat_id: chatId, action: 'typing' }).catch(() => {});
  let text;
  try {
    text = await queued(() => research.review(state.subject, state.draft));
  } catch (e) {
    console.error('[tg] research review failed chat=%s %s', chatId, String((e && e.message) || e).slice(0, 200));
    return send(chatId, 'المراجعة اتأخرت. ابعت المسودة تاني بعد شوية.', { reply_markup: MAIN_KB });
  }
  console.log('[tg] research review chat=%s chars=%d', chatId, text.length);
  return send(chatId, withRule('<b>مراجعة مسودتك</b>\n' + esc(text)), { reply_markup: planKeyboard() });
}

/* ------------------------------ messages ------------------------------ */
async function askAndReply(chatId, text) {
  const t0 = Date.now();
  const history = histories.get(chatId) || [];
  const now = Date.now();
  const prev = lastAsk.get(chatId) || 0;
  if (now - prev < ASK_GAP) {
    const wait = Math.ceil((ASK_GAP - (now - prev)) / 1000);
    console.log('[tg] rate limited chat=%s gap wait=%ds', chatId, wait);
    return send(chatId, '⏳ لحظة واحدة… جرّب تاني بعد ' + plan.AR(wait) + ' ثانية.', { reply_markup: MAIN_KB });
  }
  const mh = minuteHits.get(chatId);
  const m = (!mh || now - mh.t > 60e3) ? { t: now, n: 0 } : mh;
  if (m.n >= ASK_PER_MIN) {
    const wait = Math.max(1, Math.ceil((60e3 - (now - m.t)) / 1000));
    console.log('[tg] rate limited chat=%s perMinute=%d', chatId, m.n);
    return send(chatId, '⏳ أسئلة كتير في دقيقة واحدة. استنى ' + plan.AR(wait) + ' ثانية وأنا معاك.', { reply_markup: MAIN_KB });
  }
  if (now - globalHits.t > 60e3) { globalHits.t = now; globalHits.n = 0; }
  if (globalHits.n >= GLOBAL_PER_MIN) {
    console.log('[tg] busy global n=%d', globalHits.n);
    return send(chatId, 'الخدمة مزحومة دلوقتي 🙏 جرّب بعد دقيقة.', { reply_markup: MAIN_KB });
  }
  m.n++; minuteHits.set(chatId, m);
  globalHits.n++;
  lastAsk.set(chatId, now);

  const followKb = { inline_keyboard: [
    [{ text: '🔁 مسألة تانية', callback_data: 'again' }, { text: '📝 امتحنّي', callback_data: 'exam' }],
    [{ text: '📚 المواد', callback_data: 'subjects' }]
  ] };

  const key = normKey(text);
  const fresh = !history.length && key.length >= 8;
  if (fresh) {
    const hit = cacheGet(key);
    if (hit) {
      console.log('[tg] cache hit chat=%s ms=%d', chatId, Date.now() - t0);
      return send(chatId, hit, { reply_markup: followKb });
    }
  }

  api('sendChatAction', { chat_id: chatId, action: 'typing' }).catch(() => {});
  // say it right away, then turn the same message into the answer: one
  // fewer round trip, and the student sees life immediately
  let thinkId = null;
  try {
    const r = await api('sendMessage', { chat_id: chatId, text: '⏳ بفكر…', parse_mode: 'HTML' });
    thinkId = r && r.result && r.result.message_id;
  } catch (e) {}

  const replaceThinking = async (body, kb) => {
    const bits = chunks(body);
    let edited = false;
    if (thinkId && bits.length) {
      try {
        await api('editMessageText', {
          chat_id: chatId, message_id: thinkId, text: bits[0], parse_mode: 'HTML',
          disable_web_page_preview: true, reply_markup: kb
        });
        edited = true;
      } catch (e) {}
      for (let i = 1; i < bits.length; i++) {
        await api('sendMessage', { chat_id: chatId, text: bits[i], parse_mode: 'HTML', disable_web_page_preview: true });
      }
    }
    if (!edited) await send(chatId, body, { reply_markup: kb });
  };

  let data;
  try {
    data = await queued(() => solveWithFallback({ image: '', text, history: history.slice(-8) }));
  } catch (e) {
    console.error('[tg] solver failed chat=%s ms=%d inflight=%d waiting=%d %s', chatId, Date.now() - t0, inflight, waiters.length, String((e && e.message) || e).slice(0, 300));
    return replaceThinking(errorText(e), MAIN_KB);
  }
  const body = shapeAnswer(data);
  if (!body) return replaceThinking('مقدرتش أطلع إجابة واضحة. جرّب تصيغ السؤال تاني.', MAIN_KB);
  console.log('[tg] answered chat=%s ms=%d chars=%d provider=%s model=%s inflight=%d waiting=%d', chatId, Date.now() - t0, body.length, data.provider || '?', data.model || '?', inflight, waiters.length);
  if (fresh) cacheSet(key, body);
  try {
    await replaceThinking(body, followKb);
  } catch (e) {
    console.error('[tg] send failed chat=%s %s', chatId, String((e && e.message) || e).slice(0, 200));
    throw e;
  }
  history.push({ role: 'user', text: text });
  history.push({ role: 'assistant', text: String(data.answer || '') });
  histories.set(chatId, history.slice(-8));
}

/* the biggest photo of a message, as a data URL the model can read */
async function photoDataUrl(msg) {
  const photos = msg.photo || [];
  const p = photos[photos.length - 1];
  if (!p) return null;
  const j = await api('getFile', { file_id: p.file_id });
  const fp = j && j.result && j.result.file_path;
  if (!fp) return null;
  const r = await fetch('https://api.telegram.org/file/bot' + TOKEN + '/' + fp);
  if (!r.ok) return null;
  const buf = Buffer.from(await r.arrayBuffer());
  const mime = /\.png$/i.test(fp) ? 'image/png' : 'image/jpeg';
  return 'data:' + mime + ';base64,' + buf.toString('base64');
}

async function solveSheet(chatId, question, image) {
  await api('sendChatAction', { chat_id: chatId, action: 'typing' }).catch(function () {});
  let sh;
  try {
    sh = await solverUi.make(question || '', '', image || null);
  } catch (e) {
    console.error('[tg] solve failed chat=%s %s', chatId, String((e && e.message) || e).slice(0, 160));
    return send(chatId, 'مقدرتش أحل السؤال دلوقتي. جرّب تاني بعد شوية.', { reply_markup: MAIN_KB });
  }
  ss.set(chatId, { step: 'q', sheet: sh, subject: '' });
  console.log('[tg] solve chat=%s steps=%d chars=%d', chatId, sh.steps.length, (sh.answer || '').length);
  return send(chatId, solverUi.text(sh), { reply_markup: solverUi.kb() });
}

async function solvePhoto(chatId, msg) {
  await api('sendChatAction', { chat_id: chatId, action: 'typing' }).catch(function () {});
  let data;
  try { data = await photoDataUrl(msg); } catch (e) { data = null; }
  if (!data) return send(chatId, 'مقدرتش أقرا الصورة. ابعتها تاني أو اكتب السؤال.', { reply_markup: MAIN_KB });
  return solveSheet(chatId, '', data);
}

async function onMessage(msg) {
  const chatId = msg.chat && msg.chat.id;
  if (!chatId) return;
  const text = String(msg.text || '').trim();

  if (!text && msg.photo && msg.photo.length) return solvePhoto(chatId, msg);
  if (!text) {
    return send(chatId, 'ابعت سؤالك مكتوب، أو دوس «امتحنّي» وأنا أسألك.', { reply_markup: MAIN_KB });
  }
  if (text === '/start') {
    histories.delete(chatId);
    await send(chatId, WELCOME, { reply_markup: MAIN_KB });
    await send(chatId, NOTE, { reply_markup: MAIN_KB });
    return send(chatId, 'تحب تبدأ بإيه؟', { reply_markup: menuKb() });
  }
  if (text === '/help' || text === '/menu') {
    return send(chatId, HELP, { reply_markup: MAIN_KB });
  }
  if (text === '/reset') {
    histories.delete(chatId);
    practice.delete(chatId);
    return send(chatId, 'مسحت المحادثة والتدريب. ابدأ من جديد.', { reply_markup: MAIN_KB });
  }
  if (text === '/new') {
    histories.delete(chatId);
    return send(chatId, 'تمام، ابدأ سؤال جديد.', { reply_markup: MAIN_KB });
  }
  if (text === '/practice' || text === BTN_EXAM) return startPractice(chatId, null);
  if (text === BTN_ASK) {
    return send(chatId, 'ابعت المسألة زي ما هي — نص أو صورة، وأنا أحلها بالخطوات.', { reply_markup: MAIN_KB });
  }
  if (text === BTN_QUR || text === '/qureo') {
    const v = qureoEntry();
    console.log('[tg] qureo entry chat=%s chapters=%d', chatId, QUREO.length);
    return send(chatId, v.text, { reply_markup: v.kb });
  }
  if (text === BTN_HARD || text === '/hard') {
    const e = hardEntry();
    console.log('[tg] hard entry chat=%s bank=%d', chatId, hard.ALL.length);
    return send(chatId, e.text, { reply_markup: e.kb });
  }
  if (text === BTN_PLAN || text === '/schedule') {
    console.log('[tg] schedule chat=%s days=%d', chatId, plan.days().length);
    return send(chatId, '<b>الخطة</b>\n' + plan.AR(plan.days().length) + ' يوم. دوس على اليوم اللي عايزه:', { reply_markup: daysKeyboard(0) });
  }
  if (text === BTN_SOLVE || text === '/solve') {
    ss.set(chatId, { step: 'q' });
    console.log('[tg] solve entry chat=%s', chatId);
    return send(chatId, solverUi.INTRO, { reply_markup: MAIN_KB });
  }
  if (text === BTN_RESEARCH || text === '/research') {
    const e = researchEntry();
    rs.set(chatId, { step: 'subject' });
    console.log('[tg] research entry chat=%s', chatId);
    return send(chatId, e.text, { reply_markup: e.kb });
  }
  const sstate = ss.get(chatId);
  if (sstate && sstate.step === 'q') return solveSheet(chatId, text, null);
  const rstate = rs.get(chatId);
  if (rstate && rstate.step === 'question') {
    rstate.question = text;
    return askTeam(chatId, rstate);
  }
  if (rstate && rstate.step === 'team') {
    rstate.team = research.parseTeam(text);
    console.log('[tg] team chat=%s names=%d school=%d', chatId, rstate.team.names.length, rstate.team.school ? 1 : 0);
    return researchPlan(chatId, rstate);
  }
  if (rstate && rstate.step === 'draft') {
    rstate.draft = text;
    return researchReview(chatId, rstate);
  }
  if (text === BTN_SUBJECTS || text === '/subjects') {
    const rows = SUBJECTS.map(([name, url]) => [{ text: name, url: url }]);
    rows.push([{ text: 'تدريب — تطبيقات الويب', callback_data: 'pr|0' }]);
    return send(chatId, '<b>المواد</b>\nكل مادة ليها صفحتها وملفاتها الـPDF على الموقع. اختار:', { reply_markup: { inline_keyboard: rows } });
  }
  return askAndReply(chatId, text);
}

/* ------------------------------ wiring ------------------------------ */
function register(app) {
  if (!TOKEN) { console.log('[tg] no TELEGRAM_BOT_TOKEN — bot channel idle'); return; }
  plan.load();

  // read-only peek at what the bot has seen, so the gate can be pointed at the
  // real channel: /api/admin/tg?k=<ADMIN_TOKEN>
  app.get('/api/admin/tg', function (req, res) {
    const k = String((req.query && req.query.k) || '');
    if (!process.env.ADMIN_TOKEN || k !== process.env.ADMIN_TOKEN) return res.status(401).json({ error: 'unauthorised' });
    res.json({
      gate: CHANNEL_ID || '',
      gateOn: !!CHANNEL_ID,
      chats: Array.from(seenChats.values()),
      inflight: inflight,
      waiting: waiters.length,
      cacheSize: askCache.size,
      usersAsking: lastAsk.size,
      uptimeSec: Math.round(process.uptime())
    });
  });

  // membership probe for diagnostics: /api/bot/tg-gate?chat=<id> with the bot key
  app.get('/api/bot/tg-gate', async function (req, res) {
    const got = String(req.get('x-bot-key') || '');
    if (!BOT_SECRET || got !== BOT_SECRET) return res.status(401).json({ error: 'unauthorised' });
    const chat = String((req.query && req.query.chat) || '');
    if (!CHANNEL_ID) return res.json({ gate: false, channel: null, chat: chat });
    if (chat === 'diag') {
      const out = { channel: CHANNEL_ID };
      try {
        const me = await api('getMe', {});
        out.botId = me.result && me.result.id;
        out.botUsername = me.result && me.result.username;
        try {
          const m = await api('getChatMember', { chat_id: CHANNEL_ID, user_id: out.botId });
          out.botStatus = (m.result && m.result.status) || '?';
        } catch (e) { out.botStatus = 'error: ' + String((e && e.message) || '').slice(0, 90); }
      } catch (e) { out.botError = String((e && e.message) || '').slice(0, 90); }
      try {
        const c = await api('getChat', { chat_id: CHANNEL_ID });
        out.chatType = c.result && c.result.type;
        out.title = c.result && c.result.title;
        out.username = c.result && c.result.username;
        out.members = c.result && c.result.member_count;
      } catch (e) { out.chatError = String((e && e.message) || '').slice(0, 90); }
      console.log('[tg] gate diag %s', JSON.stringify(out));
      return res.json(out);
    }
    try {
      const r = await api('getChatMember', { chat_id: CHANNEL_ID, user_id: chat });
      const st = (r && r.result && r.result.status) || '?';
      console.log('[tg] gate probe chat=%s status=%s', chat, st);
      return res.json({ gate: true, channel: CHANNEL_ID, chat: chat, status: st });
    } catch (e) {
      return res.json({ gate: true, channel: CHANNEL_ID, chat: chat, error: String((e && e.message) || e).slice(0, 160) });
    }
  });

  // full getWebhookInfo for the admin: /api/admin/tg/hook?k=<ADMIN_TOKEN>
  app.get('/api/admin/tg/hook', async function (req, res) {
    const k = String((req.query && req.query.k) || '');
    if (!process.env.ADMIN_TOKEN || k !== process.env.ADMIN_TOKEN) return res.status(401).json({ error: 'unauthorised' });
    try {
      const j = await api('getWebhookInfo', {});
      res.json(j.result || j);
    } catch (e) {
      res.status(500).json({ error: String((e && e.message) || e).slice(0, 200) });
    }
  });

  // re-point the webhook on demand: /api/admin/tg/rehook?k=<ADMIN_TOKEN>
  app.get('/api/admin/tg/rehook', function (req, res) {
    const k = String((req.query && req.query.k) || '');
    if (!process.env.ADMIN_TOKEN || k !== process.env.ADMIN_TOKEN) return res.status(401).json({ error: 'unauthorised' });
    setHook(1);
    res.json({ ok: true, note: 'setWebhook called; check the logs for [tg] webhook set / hook info' });
  });

  // keep the maps from growing without bound on a long-lived process
  setInterval(function () {
    const cut = Date.now() - 60 * 60e3;
    lastAsk.forEach(function (t, k) { if (t < cut) lastAsk.delete(k); });
    if (histories.size > 4000) {
      let n = histories.size - 3000;
      histories.forEach(function (v, k) { if (n-- > 0) histories.delete(k); });
    }
  }, 10 * 60e3).unref();

  app.post(HOOK_PATH, (req, res) => {
    const got = String(req.get('x-telegram-bot-api-secret-token') || '');
    const upd = req.body || {};
    const kind = Object.keys(upd).filter(function (k) { return k !== 'update_id'; }).join(',') || 'empty';
    const who = (upd.message && upd.message.chat && upd.message.chat.id) ||
                (upd.callback_query && upd.callback_query.from && upd.callback_query.from.id) ||
                (upd.my_chat_member && upd.my_chat_member.chat && upd.my_chat_member.chat.id) ||
                (upd.channel_post && upd.channel_post.chat && upd.channel_post.chat.id) || '-';
    if (got !== HOOK_SECRET) {
      console.log('[tg] webhook 401 (header %s, len %d) type=%s chat=%s', got ? 'present' : 'missing', got.length, kind, who);
      return res.status(401).end();
    }
    console.log('[tg] update type=%s chat=%s', kind, who);
    if (who && who !== '-') rememberUser(who);
    res.status(200).json({ ok: true });               // ack fast; Telegram retries on anything else
    setImmediate(async () => {
      try {
        const from = (upd.message && upd.message.chat && upd.message.chat.id) ||
                     (upd.callback_query && upd.callback_query.from && upd.callback_query.from.id);
        const isRegate = !!(upd.callback_query && String(upd.callback_query.data || '') === 'regate');
        if (from && isRegate) gateCache.delete(from);
        if (from && !(await isSubscriber(from, isRegate))) {
          if (upd.callback_query) {
            await api('answerCallbackQuery', { callback_query_id: upd.callback_query.id }).catch(() => {});
            const mid = upd.callback_query.message && upd.callback_query.message.message_id;
            if (mid) await api('editMessageText', { chat_id: from, message_id: mid, text: GATE_TEXT, parse_mode: 'HTML', reply_markup: gateKb() }).catch(() => {});
          } else {
            await send(from, GATE_TEXT, { reply_markup: gateKb() });
          }
          console.log('[tg] gate blocked chat=%s', from);
          return;
        }
        if (upd.my_chat_member) {
          const c = upd.my_chat_member.chat;
          const st = (upd.my_chat_member.new_chat_member && upd.my_chat_member.new_chat_member.status) || '?';
          noteChat(c, 'my_chat_member:' + st);
          return;
        }
        if (upd.chat_member) { noteChat(upd.chat_member.chat, 'chat_member'); return; }
        if (upd.channel_post) {
          noteChat(upd.channel_post.chat, 'channel_post');
          return;
        }
        if (upd.message && upd.message.chat && upd.message.chat.type !== 'private') {
          noteChat(upd.message.chat, 'message');   // groups still get answered
        }
        if (upd.callback_query) return await onCallback(upd.callback_query);
        if (upd.message) return await onMessage(upd.message);
      } catch (e) {
        const m = String((e && e.message) || e);
        if (!/message is not modified/i.test(m)) console.error('[tg] handler', m.slice(0, 300));
      }
    });
  });

  async function setHook(attempt) {
    try {
      const r = await fetch('https://api.telegram.org/bot' + TOKEN + '/setWebhook', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          url: SITE + HOOK_PATH,
          secret_token: HOOK_SECRET,
          allowed_updates: ['message', 'callback_query', 'my_chat_member', 'chat_member', 'channel_post'],
          drop_pending_updates: false   // never throw away a message that arrived while we were deploying
        })
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.ok === false) throw new Error(JSON.stringify(j).slice(0, 200));
      console.log('[tg] webhook set:', SITE + '/api/bot/tg/…');
      try {
        const info = await (await fetch('https://api.telegram.org/bot' + TOKEN + '/getWebhookInfo')).json();
        const r = (info && info.result) || {};
        console.log('[tg] hook info: url=%s pending=%d last_error=%s',
          r.url || '(none)', r.pending_update_count || 0, r.last_error_message || '-');
        console.log('[tg] hook allowed_updates: %s', JSON.stringify(r.allowed_updates || null));
      } catch (e) {
        console.log('[tg] hook info failed', String((e && e.message) || e).slice(0, 120));
      }
      const post = (method, body) => fetch('https://api.telegram.org/bot' + TOKEN + '/' + method, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body)
      }).catch(() => {});
      await post('setMyCommands', { commands: [
        { command: 'start', description: 'ابدأ من الأول' },
        { command: 'help', description: 'البوت بيعمل إيه' },
        { command: 'subjects', description: 'المواد والملفات' },
        { command: 'practice', description: 'امتحنّي في فصل' },
        { command: 'schedule', description: 'جدول المذاكرة' },
        { command: 'hard', description: 'أسئلة صعبة' },
        { command: 'reset', description: 'امسح المحادثة' }
      ] });
      await post('setMyDescription', { description: 'ذاكر بسهولة لتانية بكالوريا: اسأل أي مسألة في المنهج، امتحن نفسك بأسئلة صعبة بمصدرها، وتابع جدول مذاكرة ٢٩ يوم.' });
      await post('setMyShortDescription', { short_description: 'بوت مذاكرة لتانية بكالوريا — شرح خطوة خطوة وأسئلة بمصدرها.' });
    } catch (e) {
      console.error('[tg] setWebhook failed', String((e && e.message) || e).slice(0, 200));
      if (attempt < 5) setTimeout(() => setHook(attempt + 1), 4000 * (attempt + 1));
    }
  }
  setTimeout(() => setHook(1), 1500);
  console.log('[tg] bot channel registered at /api/bot/tg/<secret>');
  console.log('[tg] subscription gate: %s', CHANNEL_ID ? ('on for ' + CHANNEL_ID) : 'off (CHANNEL_ID not set)');
  countUsers().then(function (n) { console.log('[tg] users recorded so far: %d', n); });
  console.log('[tg] load guard: gap=%ds perMinute=%d globalPerMinute=%d inflight=%d queue=%d cache=%d', Math.round(ASK_GAP / 1000), ASK_PER_MIN, GLOBAL_PER_MIN, MAX_INFLIGHT, MAX_QUEUE, CACHE_MAX);
}

module.exports = { register, HOOK_PATH };
