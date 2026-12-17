// «ذاكر بسهولة» — the Telegram bot, served as a webhook by this same service.
// Telegram posts updates to a secret path; the answer comes from the same solver
// the site uses, in the same shape. No second service, no polling loop to die.
'use strict';
const crypto = require('crypto');
const { solveWithFallback } = require('./providers');
const { CHAPTERS, QUESTIONS } = require('./practice');

const TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';
const BOT_SECRET = process.env.BOT_SECRET || '';
const SITE = (process.env.PUBLIC_URL || 'https://longgameplan-solver.onrender.com').replace(/\/$/, '');
const HOOK_SECRET = crypto.createHash('sha256').update('tg:' + BOT_SECRET).digest('hex').slice(0, 32);
const HOOK_PATH = '/api/bot/tg/' + HOOK_SECRET;

const BTN_ASK = 'اسأل مسألة';
const BTN_EXAM = 'امتحنّي';
const BTN_SUBJECTS = 'المواد';
const MAIN_KB = {
  keyboard: [[{ text: BTN_ASK }, { text: BTN_EXAM }], [{ text: BTN_SUBJECTS }]],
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

const HELP = [
  '<b>ذاكر بسهولة</b>',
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

/* ------------------------------ messages ------------------------------ */
async function askAndReply(chatId, text) {
  const history = histories.get(chatId) || [];
  await api('sendChatAction', { chat_id: chatId, action: 'typing' }).catch(() => {});
  let data;
  try {
    data = await solveWithFallback({ image: '', text, history: history.slice(-8) });
  } catch (e) {
    console.error('[tg] solver failed', String((e && e.message) || e).slice(0, 300));
    return send(chatId, 'السؤال وصل بس الإجابة اتأخرت. ابعت تاني بعد شوية.', { reply_markup: MAIN_KB });
  }
  const body = shapeAnswer(data);
  if (!body) return send(chatId, 'مقدرتش أطلع إجابة واضحة. جرّب تصيغ السؤال تاني.', { reply_markup: MAIN_KB });
  console.log('[tg] answered chat=%s chars=%d provider=%s', chatId, body.length, data.provider || '?');
  try {
    await send(chatId, body, { reply_markup: MAIN_KB });
  } catch (e) {
    console.error('[tg] send failed chat=%s %s', chatId, String((e && e.message) || e).slice(0, 200));
    throw e;
  }
  history.push({ role: 'user', text: text });
  history.push({ role: 'assistant', text: String(data.answer || '') });
  histories.set(chatId, history.slice(-8));
}

async function onMessage(msg) {
  const chatId = msg.chat && msg.chat.id;
  if (!chatId) return;
  const text = String(msg.text || '').trim();

  if (!text) {
    return send(chatId, 'ابعت سؤالك مكتوب، أو دوس «امتحنّي» وأنا أسألك.', { reply_markup: MAIN_KB });
  }
  if (text === '/start' || text === '/help' || text === '/menu') {
    histories.delete(chatId);
    return send(chatId, HELP, { reply_markup: MAIN_KB });
  }
  if (text === '/new') {
    histories.delete(chatId);
    return send(chatId, 'تمام، ابدأ سؤال جديد.', { reply_markup: MAIN_KB });
  }
  if (text === '/practice' || text === BTN_EXAM) return startPractice(chatId, null);
  if (text === BTN_ASK) {
    return send(chatId, 'ابعت المسألة زي ما هي — نص أو صورة، وأنا أحلها بالخطوات.', { reply_markup: MAIN_KB });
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

  app.post(HOOK_PATH, (req, res) => {
    const got = String(req.get('x-telegram-bot-api-secret-token') || '');
    if (got !== HOOK_SECRET) return res.status(401).end();
    res.status(200).json({ ok: true });               // ack fast; Telegram retries on anything else
    const upd = req.body || {};
    setImmediate(() => {
      const job = upd.callback_query ? onCallback(upd.callback_query)
        : upd.message ? onMessage(upd.message)
        : Promise.resolve();
      job.catch((e) => console.error('[tg] handler', String((e && e.message) || e).slice(0, 300)));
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
          allowed_updates: ['message', 'callback_query'],
          drop_pending_updates: true
        })
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.ok === false) throw new Error(JSON.stringify(j).slice(0, 200));
      console.log('[tg] webhook set:', SITE + '/api/bot/tg/…');
      await fetch('https://api.telegram.org/bot' + TOKEN + '/setMyCommands', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ commands: [
          { command: 'practice', description: 'امتحنّي في فصل' },
          { command: 'new', description: 'سؤال جديد' },
          { command: 'help', description: 'طريقة الاستخدام' }
        ] })
      }).catch(() => {});
    } catch (e) {
      console.error('[tg] setWebhook failed', String((e && e.message) || e).slice(0, 200));
      if (attempt < 5) setTimeout(() => setHook(attempt + 1), 4000 * (attempt + 1));
    }
  }
  setTimeout(() => setHook(1), 1500);
  console.log('[tg] bot channel registered at /api/bot/tg/<secret>');
}

module.exports = { register, HOOK_PATH };
