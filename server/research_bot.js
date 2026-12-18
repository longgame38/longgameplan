// «بوت البحث» — a second Telegram bot for the Bakalorya research project only.
// Same service, separate token and separate webhook path. It builds a frame the
// student works in and never writes the essay for them.
'use strict';
const crypto = require('crypto');
const research = require('./research');
const solverUi = require('./solver_ui');
const catalog = require('./catalog');

const TOKEN = process.env.TELEGRAM_BOT_TOKEN_2 || '';
const BOT_SECRET = process.env.BOT_SECRET || '';
const SITE = (process.env.PUBLIC_URL || 'https://longgameplan-solver.onrender.com').replace(/\/$/, '');
const HOOK_SECRET = crypto.createHash('sha256').update('tg2:' + BOT_SECRET).digest('hex').slice(0, 32);
const HOOK_PATH = '/api/bot/tg2/' + HOOK_SECRET;

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

async function api(method, body) {
  const r = await fetch('https://api.telegram.org/bot' + TOKEN + '/' + method, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {})
  });
  let j = null;
  try { j = await r.json(); } catch (e) {}
  if (!r.ok || (j && j.ok === false)) {
    throw new Error(method + ' ' + r.status + ' ' + JSON.stringify((j && j.description) || '').slice(0, 160));
  }
  return j;
}

function chunks(text, size) {
  size = size || 3800;
  if (text.length <= size) return [text];
  const out = [];
  let cur = '';
  text.split('\n').forEach(function (line) {
    let l = line;
    while (l.length > size) { if (cur) { out.push(cur); cur = ''; } out.push(l.slice(0, size)); l = l.slice(size); }
    if ((cur + '\n' + l).length > size) { if (cur) out.push(cur); cur = l; }
    else cur = cur ? cur + '\n' + l : l;
  });
  if (cur) out.push(cur);
  return out;
}

async function send(chatId, text, extra) {
  const bits = chunks(text);
  for (let i = 0; i < bits.length; i++) {
    await api('sendMessage', Object.assign({
      chat_id: chatId, text: bits[i], parse_mode: 'HTML', disable_web_page_preview: true
    }, i === bits.length - 1 ? (extra || {}) : {}));
  }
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

const st = new Map();   // chatId -> { step, subject, question, planText, sources, draft }
const sst = new Map();   // chatId -> { step: 'q', sheet } — ورقة حل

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

const WELCOME = [
  '<b>مساعد البحث — تانية بكالوريا</b>',
  'مشروع البكالوريا البحثي: ٤ مشروعات، ١٥ درجة جوه كل مادة، والتقييم فردي في جلسات (٢٢ ديسمبر، ١١ يناير، ١٠ فبراير، ٢٢ فبراير، ١٦ مارس، والعرض النهائي ٢٩ مارس ٢٠٢٧).',
  '',
  'أنا بجهّزلك إطار الشغل: خطة أقسام، أسئلة إرشادية لكل قسم، ومصادر بلينك — وبعدها أراجع مسودتك.',
  '',
  '<i>' + research.RULE + '</i>',
  '',
  'نبدأ بإيه؟ اختار المادة:'
].join('\n');

function subjectKb() {
  return { inline_keyboard: research.SUBJECTS.map(function (s, i) { return [{ text: s, callback_data: 'sub|' + i }]; }) };
}

function withRule(t) { return t + '\n\n<i>' + research.RULE + '</i>'; }

function sourcesText(list) {
  return '<b>مصادر تبدأ منها</b>\n' + list.map(function (s, i) { return (i + 1) + '. <a href="' + esc(s.u) + '">' + esc(s.t) + '</a>'; }).join('\n');
}

function planKb() {
  return { inline_keyboard: [
    [{ text: '📄 ملف البحث', callback_data: 'exp' }, { text: '✍️ راجع مسودتي', callback_data: 'rev' }],
    [{ text: '🔄 إعادة إنشاء', callback_data: 'rg' }, { text: '🆕 نسخة جديدة', callback_data: 'new' }]
  ] };
}

async function onCallback(cq) {
  const chatId = cq.from && cq.from.id;
  const msgId = cq.message && cq.message.message_id;
  const parts = String(cq.data || '').split('|');
  await api('answerCallbackQuery', { callback_query_id: cq.id }).catch(function () {});

  if (parts[0] === 'new' || parts[0] === 'menu') {
    st.set(chatId, { step: 'subject' });
    return api('editMessageText', { chat_id: chatId, message_id: msgId, text: WELCOME, parse_mode: 'HTML', reply_markup: subjectKb() });
  }
  if (parts[0] === 'sub') {
    const si = Number(parts[1]);
    const sub = research.SUBJECTS[si];
    if (!sub) return;
    st.set(chatId, { subject: sub, step: 'topic' });
    const list = catalog.topics(sub);
    const rows = list.map(function (t, ti) { return [{ text: t.title, callback_data: 'top|' + si + '|' + ti }]; });
    rows.push([{ text: '✍️ اكتب موضوعك', callback_data: 'ask|' + si }]);
    rows.push([{ text: '🔙 رجوع', callback_data: 'menu' }]);
    return api('editMessageText', {
      chat_id: chatId, message_id: msgId, parse_mode: 'HTML',
      text: '<b>' + esc(sub) + '</b>\n' + list.length + ' موضوع رسمي. اختار موضوع أو اكتب موضوعك:',
      reply_markup: { inline_keyboard: rows }
    });
  }
  if (parts[0] === 'top') {
    const si = Number(parts[1]), ti = Number(parts[2]);
    const sub = research.SUBJECTS[si];
    const t = catalog.topics(sub)[ti];
    if (!t) return;
    await api('sendChatAction', { chat_id: chatId, action: 'typing' }).catch(function () {});
    const src = research.sources(sub, t.title);
    let text;
    try { text = await research.outline(sub, t.title + ' — ' + t.q, src); }
    catch (e) {
      console.error('[tg2] outline failed chat=%s %s', chatId, String((e && e.message) || e).slice(0, 200));
      return send(chatId, 'مقدرتش أجهّز الإطار دلوقتي. جرّب تاني بعد شوية.');
    }
    st.set(chatId, { subject: sub, code: t.code, title: t.title, question: t.title + ' — ' + t.q, planText: text, sources: src, step: 'plan' });
    console.log('[tg2] outline chat=%s code=%s chars=%d', chatId, t.code, text.length);
    await send(chatId, withRule(sourcesText(src)));
    return send(chatId, withRule('<b>' + esc(t.title) + '</b>\n' + esc(text)), { reply_markup: planKb() });
  }
  if (parts[0] === 'rg') {
    const s2 = st.get(chatId);
    if (!s2 || !s2.subject) return send(chatId, 'ابدأ بحث جديد الأول.');
    await api('sendChatAction', { chat_id: chatId, action: 'typing' }).catch(function () {});
    const src = research.sources(s2.subject, s2.title || s2.question);
    let text;
    try { text = await research.outline(s2.subject, s2.question, src); }
    catch (e) { return send(chatId, 'مقدرتش أجدده دلوقتي. جرّب تاني.'); }
    s2.planText = text; s2.sources = src;
    st.set(chatId, s2);
    return send(chatId, withRule('<b>' + esc(s2.title || s2.question) + '</b>\n' + esc(text)), { reply_markup: planKb() });
  }
  if (parts[0] === 'ask') {
    const sub = research.SUBJECTS[Number(parts[1])];
    if (!sub) return;
    await api('sendChatAction', { chat_id: chatId, action: 'typing' }).catch(function () {});
    let text;
    try { text = await research.questions(sub); }
    catch (e) {
      console.error('[tg2] questions failed', String((e && e.message) || e).slice(0, 160));
      return send(chatId, 'مقدرتش أقترح صيغ دلوقتي. اكتب سؤالك بنفسك وأنا أكمّل.', { reply_markup: subjectKb() });
    }
    st.set(chatId, { subject: sub, step: 'question' });
    return send(chatId, withRule('<b>٣ صيغ مقترحة — ' + esc(sub) + '</b>\n' + esc(text) + '\n\nاختار واحدة وابعتها زي ما هي، أو عدّلها.'));
  }
  if (parts[0] === 'spdf') {
    const s2 = sst.get(chatId);
    if (!s2 || !s2.sheet) return api('answerCallbackQuery', { callback_query_id: cq.id, text: 'ابعت السؤال تاني', show_alert: false }).catch(function () {});
    await api('answerCallbackQuery', { callback_query_id: cq.id, text: 'بجهّز الـPDF…' }).catch(function () {});
    try {
      const buf = await solverUi.pdf(s2.sheet, '');
      if (buf) {
        await sendPdf(chatId, 'solution.pdf', buf, 'ورقة الحل PDF — شرح وتدريب، مش تسليم واجب.');
        console.log('[tg2] solve pdf chat=%s bytes=%d', chatId, buf.length);
        return;
      }
    } catch (e) {
      console.error('[tg2] solve pdf failed chat=%s %s', chatId, String((e && e.message) || e).slice(0, 160));
    }
    return send(chatId, 'الـPDF مطلعش دلوقتي. جرّب تاني بعد شوية.');
  }
  if (parts[0] === 'snew') {
    sst.set(chatId, { step: 'q' });
    return send(chatId, solverUi.INTRO, { reply_markup: subjectKb() });
  }
  if (parts[0] === 'rteamskip') {
    const s3 = st.get(chatId);
    if (!s3 || !s3.question) return api('answerCallbackQuery', { callback_query_id: cq.id, text: 'ابدأ من الأول', show_alert: false }).catch(function () {});
    s3.team = { names: [] };
    await api('answerCallbackQuery', { callback_query_id: cq.id, text: 'تمام' }).catch(function () {});
    return makePlan(chatId, s3);
  }
  if (parts[0] === 'exp') {
    const s = st.get(chatId);
    if (!s || !s.planText) return send(chatId, 'ابدأ بحث جديد الأول.');
    try {
      const html = research.exportDoc({ subject: s.subject, title: s.title || s.question, question: s.question, planText: s.planText, sources: s.sources, team: s.team });
      const htmlPrint = research.exportDoc({ subject: s.subject, title: s.title || s.question, question: s.question, planText: s.planText, sources: s.sources, team: s.team, shortSources: true });
      const pdfmod = require('./pdf');
      if (pdfmod.available()) {
        try {
          const buf = await pdfmod.htmlToPdf(htmlPrint);
          await sendPdf(chatId, 'research.pdf', buf, 'ملف البحث PDF: غلاف + فهرس + أقسام ومصادرها + أسئلة المناقشة.');
          console.log('[tg2] pdf chat=%s bytes=%d', chatId, buf.length);
          return;
        } catch (e2) {
          console.error('[tg2] pdf failed chat=%s %s', chatId, String((e2 && e2.message) || e2).slice(0, 160));
          await send(chatId, 'الـPDF مطلعش دلوقتي — بعتلك نفس الملف جاهز للطباعة، دوس «اطبع / احفظ PDF».');
        }
      }
      await sendDoc(chatId, 'research-plan.html', html, 'ملف البحث: غلاف + فهرس + أقسام ومصادرها + أسئلة المناقشة. افتحه واطبعه PDF.');
      console.log('[tg2] export chat=%s', chatId);
    } catch (e) {
      console.error('[tg2] export failed chat=%s %s', chatId, String((e && e.message) || e).slice(0, 160));
      await send(chatId, 'مقدرتش أبعت الملف دلوقتي. جرّب تاني.');
    }
    return;
  }
  if (parts[0] === 'rev') {
    const s = st.get(chatId) || { subject: research.SUBJECTS[0] };
    s.step = 'draft';
    st.set(chatId, s);
    return api('editMessageText', {
      chat_id: chatId, message_id: msgId, parse_mode: 'HTML',
      text: '<b>مراجعة المسودة</b>\nابعت مسودتك زي ما هي (نص عادي، أي طول).\n\nهقولك إيه الناقص، وإيه اللي محتاج مصدر، وإيه اللي ضعيف أو شكله منسوخ، وإزاي تنسّق المراجع.\n\n<i>' + research.RULE + '</i>'
    });
  }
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
    console.error('[tg2] solve failed chat=%s %s', chatId, String((e && e.message) || e).slice(0, 160));
    return send(chatId, 'مقدرتش أحل السؤال دلوقتي. جرّب تاني بعد شوية.');
  }
  sst.set(chatId, { step: 'q', sheet: sh });
  console.log('[tg2] solve chat=%s steps=%d chars=%d', chatId, sh.steps.length, (sh.answer || '').length);
  return send(chatId, solverUi.text(sh), { reply_markup: solverUi.kb() });
}

async function solvePhoto(chatId, msg) {
  await api('sendChatAction', { chat_id: chatId, action: 'typing' }).catch(function () {});
  let data;
  try { data = await photoDataUrl(msg); } catch (e) { data = null; }
  if (!data) return send(chatId, 'مقدرتش أقرا الصورة. ابعتها تاني أو اكتب السؤال.');
  return solveSheet(chatId, '', data);
}

async function makePlan(chatId, s2) {
  await api('sendChatAction', { chat_id: chatId, action: 'typing' }).catch(function () {});
  const src = research.sources(s2.subject, s2.question);
  let planText;
  try { planText = await research.outline(s2.subject, s2.question, src, s2.team); }
  catch (e) {
    console.error('[tg2] plan failed chat=%s %s', chatId, String((e && e.message) || e).slice(0, 200));
    return send(chatId, 'مقدرتش أجهّز الخطة دلوقتي. ابعت سؤالك تاني بعد شوية.');
  }
  s2.planText = planText; s2.sources = src; s2.step = 'plan';
  st.set(chatId, s2);
  console.log('[tg2] plan chat=%s subject=%s chars=%d', chatId, s2.subject, planText.length);
  await send(chatId, withRule(sourcesText(src)));
  return send(chatId, withRule('<b>خطة البحث</b>\n' + esc(planText)), { reply_markup: planKb() });
}

const TEAM_PROMPT = '<b>بيانات الفريق</b>\nابعتلي في رسالة واحدة:\n'    + '• أسماء الطلاب (كل اسم في سطر أو بينهم فاصلة — لحد ٥)\n'    + '• المدرسة: ...\n• المعلم: ...\n• التاريخ: ...\n\n'    + '<i>مثال:\nأحمد علي، سارة محمد\nالمدرسة: مدرسة النور\nالمعلم: أ. حسن\nالتاريخ: ٢٩ مارس ٢٠٢٧</i>';
function askTeam(chatId, s2) {
  s2.step = 'team';
  st.set(chatId, s2);
  return send(chatId, TEAM_PROMPT, { reply_markup: { inline_keyboard: [[{ text: '⏭️ تخطّى (تتكتب بالقلم)', callback_data: 'rteamskip' }]] } });
}

async function onMessage(msg) {
  const chatId = msg.chat && msg.chat.id;
  if (!chatId) return;
  const text = String(msg.text || '').trim();
  if (!text && msg.photo && msg.photo.length) return solvePhoto(chatId, msg);
  if (!text) return send(chatId, 'ابعت رسالة نصية، أو /start للبداية.');
  if (text === 'ورقة حل' || text === '/solve') {
    sst.set(chatId, { step: 'q' });
    console.log('[tg2] solve entry chat=%s', chatId);
    return send(chatId, solverUi.INTRO, { reply_markup: subjectKb() });
  }
  const sstate = sst.get(chatId);
  if (sstate && sstate.step === 'q' && !text.startsWith('/')) return solveSheet(chatId, text, null);
  if (text === '/start' || text === '/help' || text === '/new') {
    st.set(chatId, { step: 'subject' });
    return send(chatId, WELCOME, { reply_markup: subjectKb() });
  }
  const s = st.get(chatId);
  if (s && s.step === 'team') {
    s.team = research.parseTeam(text);
    st.set(chatId, s);
    return makePlan(chatId, s);
  }
  if (s && s.step === 'question') {
    s.question = text;
    return askTeam(chatId, s);
  }
  if (s && s.step === 'draft') {
    await api('sendChatAction', { chat_id: chatId, action: 'typing' }).catch(function () {});
    let text2;
    try { text2 = await research.review(s.subject, text); }
    catch (e) {
      console.error('[tg2] review failed chat=%s %s', chatId, String((e && e.message) || e).slice(0, 200));
      return send(chatId, 'المراجعة اتأخرت. ابعت المسودة تاني بعد شوية.');
    }
    s.step = 'plan';
    st.set(chatId, s);
    console.log('[tg2] review chat=%s chars=%d', chatId, text2.length);
    return send(chatId, withRule('<b>مراجعة مسودتك</b>\n' + esc(text2)), { reply_markup: planKb() });
  }
  st.set(chatId, { step: 'subject' });
  return send(chatId, 'اختار المادة الأول:', { reply_markup: subjectKb() });
}

function register(app) {
  if (!TOKEN) { console.log('[tg2] no TELEGRAM_BOT_TOKEN_2 — research bot idle'); return; }
  app.post(HOOK_PATH, function (req, res) {
    const got = String(req.get('x-telegram-bot-api-secret-token') || '');
    if (got !== HOOK_SECRET) return res.status(401).end();
    const upd = req.body || {};
    res.status(200).json({ ok: true });
    setImmediate(async function () {
      try {
        if (upd.callback_query) return await onCallback(upd.callback_query);
        if (upd.message) return await onMessage(upd.message);
      } catch (e) {
        console.error('[tg2] handler', String((e && e.message) || e).slice(0, 200));
      }
    });
  });

  async function setHook(attempt) {
    try {
      const r = await fetch('https://api.telegram.org/bot' + TOKEN + '/setWebhook', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ url: SITE + HOOK_PATH, secret_token: HOOK_SECRET, allowed_updates: ['message', 'callback_query'], drop_pending_updates: false })
      });
      const j = await r.json().catch(function () { return {}; });
      if (!r.ok || j.ok === false) throw new Error(JSON.stringify(j).slice(0, 180));
      console.log('[tg2] webhook set: %s', SITE + '/api/bot/tg2/…');
      try {
        const me = await api('getMe', {});
        console.log('[tg2] bot identity: @%s (%s)', (me.result && me.result.username) || '?', (me.result && me.result.first_name) || '?');
      } catch (e) {
        console.log('[tg2] getMe failed', String((e && e.message) || e).slice(0, 120));
      }
      const post = function (method, body) {
        return fetch('https://api.telegram.org/bot' + TOKEN + '/' + method, {
          method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body)
        }).catch(function () {});
      };
      await post('setMyCommands', { commands: [
        { command: 'start', description: 'ابدأ بحث جديد' },
        { command: 'new', description: 'بحث جديد' },
        { command: 'help', description: 'البوت بيعمل إيه' }
      ] });
      await post('setMyDescription', { description: 'مساعد البحث لمشروع تانية بكالوريا: خطة أقسام، أسئلة إرشادية، مصادر بلينك، ومراجعة مسودتك — من غير ما يكتب البحث عنك.' });
      await post('setMyShortDescription', { short_description: 'مساعد البحث — تانية بكالوريا: خطة وأسئلة ومصادر ومراجعة.' });
    } catch (e) {
      console.error('[tg2] setWebhook failed', String((e && e.message) || e).slice(0, 160));
      if (attempt < 5) setTimeout(function () { setHook(attempt + 1); }, 4000 * (attempt + 1));
    }
  }
  setTimeout(function () { setHook(1); }, 2000);
  console.log('[tg2] research bot registered at /api/bot/tg2/<secret>');
}

module.exports = { register, HOOK_PATH };
