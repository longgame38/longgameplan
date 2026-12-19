// «ذاكر بسهولة» — قسم امتحانات البرمجة والذكاء الاصطناعي.
// البيانات مستخرجة حرفيًا من صفحات الموقع (exam/ و mock/ و unit4/) في progexam_data.js.
'use strict';
const D = require('./progexam_data');

const L = ['أ', 'ب', 'ج', 'د'];
const AR = (n) => String(n).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const BTN = '📝 الامتحانات';
const EXAMS = [
  { id: 'm1', title: 'نموذج ١', sub: '٢٠ اختيار + ٥ مقالي', kind: 'model' },
  { id: 'm2', title: 'نموذج ٢', sub: '٢٠ اختيار + ٥ مقالي', kind: 'model' },
  { id: 'm3', title: 'نموذج ٣', sub: '٢٠ اختيار + ٥ مقالي', kind: 'model' },
  { id: 'mock', title: 'الامتحان المتوقع', sub: '٤٠ اختيار + ١٠ مقالي — الإجابات في الآخر', kind: 'mock' },
  { id: 'u4', title: 'أسئلة الوحدة الرابعة', sub: '١٠ أسئلة قصيرة', kind: 'model' }
];
const byId = (id) => EXAMS.filter((e) => e.id === id)[0] || null;
function data(id) {
  if (id === 'mock') return D.mock;
  if (id === 'u4') return D.unit4;
  return D.models.filter((m) => m.id === id)[0] || null;
}

const state = new Map();   // chatId -> { id, kind, i, picks: {}, essays: {} }
const lastExam = new Map(); // chatId -> id of the exam just finished (for the essay answers button)

/* ------------------------------- keyboards ------------------------------- */
function menuKb() {
  return { inline_keyboard: EXAMS.map((e) => [{ text: e.title + ' — ' + e.sub, callback_data: 'px|s|' + e.id }]) };
}
function mainKb() {
  return { keyboard: [[{ text: BTN }]], resize_keyboard: true, is_persistent: true,
    input_field_placeholder: 'اختار امتحان من تحت' };
}
function lettersKb(st) {
  const row = L.map((l, k) => ({ text: l, callback_data: 'px|a|' + st.i + '|' + k }));
  return { inline_keyboard: [row, [{ text: '🔙 الامتحانات', callback_data: 'px|h' }]] };
}
function afterKb(st) {
  const d = data(st.id);
  const total = (d.mcq || []).length;
  const last = st.i >= total - 1;
  const label = last ? 'الأسئلة المقالية ➜' : 'السؤال اللي بعده ➜';
  return { inline_keyboard: [[{ text: label, callback_data: 'px|n' }], [{ text: '🔙 الامتحانات', callback_data: 'px|h' }]] };
}

/* --------------------------------- texts --------------------------------- */
const WELCOME = [
  '<b>ذاكر بسهولة — امتحانات البرمجة والذكاء الاصطناعي</b>',
  'تانية بكالوريا · بالعربية الفصحى ومصطلحات كتاب الوزارة.',
  '',
  'تختار الامتحان، تجاوب بالأزرار (أ / ب / ج / د)، وأنا أصحح على طول وأقولك السبب، وفي الآخر نتيجتك ومراجعة اللي غلطت فيه.',
  '',
  'اختار الامتحان:'
].join('\n');

const HELP = [
  '<b>البوت بيعمل إيه</b>',
  'قسم امتحانات البرمجة والذكاء الاصطناعي:',
  '• <b>نموذج ١ / ٢ / ٣</b> — ٢٠ اختيار + ٥ مقالي، تصحيح فوري وسبب لكل إجابة.',
  '• <b>الامتحان المتوقع</b> — ٤٠ اختيار + ١٠ مقالي، الإجابات كلها في الآخر مع مراجعة اللي غلطت فيه.',
  '• <b>أسئلة الوحدة الرابعة</b> — ١٠ أسئلة قصيرة بإجاباتها.',
  '',
  'الأزرار: اختار الامتحان من تحت، أو /exams.',
  'في أي وقت: /stop للخروج من الامتحان.'
].join('\n');

function listText() {
  return '<b>امتحانات البرمجة والذكاء الاصطناعي</b>\nاختار الامتحان اللي عايز تبدأ بيه:';
}

function head(st, d) {
  if (st.kind === 'mock') return '<b>' + esc(byId(st.id).title) + ' · سؤال ' + AR(st.i + 1) + ' من ' + AR(d.mcq.length) + '</b>';
  return '<b>' + esc(byId(st.id).title) + ' · سؤال ' + AR(st.i + 1) + ' من ' + AR(d.mcq.length) + '</b>';
}
function optsText(q, marks) {
  return q.o.map((o, k) => {
    const m = marks && marks[k] ? marks[k] + ' ' : '';
    return m + L[k] + ') ' + esc(o);
  }).join('\n');
}
function qText(st) {
  const d = data(st.id);
  const q = d.mcq[st.i];
  const parts = [head(st, d)];
  if (q.u) parts.push('<i>' + esc(q.u) + '</i>');
  parts.push('<b>' + esc(q.q) + '</b>');
  parts.push(optsText(q));
  return parts.join('\n\n');
}
function fbText(st) {
  const d = data(st.id);
  const q = d.mcq[st.i];
  const pick = st.picks[st.i];
  const ok = pick === q.c;
  const marks = {};
  marks[q.c] = '🟦';
  if (!ok) marks[pick] = '🟥';
  const parts = [head(st, d) + ' — ' + (ok ? '<b>✅ صح</b>' : '<b>❌ غلط</b>')];
  if (q.u) parts.push('<i>' + esc(q.u) + '</i>');
  parts.push('<b>' + esc(q.q) + '</b>');
  parts.push(optsText(q, marks).replace('🟦 ' + L[q.c] + ')', '🟦 <b>' + L[q.c] + ')</b>'));
  if (q.why) parts.push('<b>السبب</b>\n' + esc(q.why));
  if (q.wr) parts.push('<b>ولماذا الخيارات الأخرى خاطئة</b>\n' + esc(q.wr));
  parts.push(scoreLine(st));
  return parts.join('\n\n');
}
function pickedText(st) {
  const d = data(st.id);
  const q = d.mcq[st.i];
  const pick = st.picks[st.i];
  const marks = {};
  marks[pick] = '✔️';
  const parts = ['<b>' + esc(byId(st.id).title) + ' · سؤال ' + AR(st.i + 1) + ' من ' + AR(d.mcq.length) + '</b>'];
  if (q.u) parts.push('<i>' + esc(q.u) + '</i>');
  parts.push('<b>' + esc(q.q) + '</b>');
  parts.push(optsText(q, marks).replace('✔️ ' + L[pick] + ')', '✔️ <b>' + L[pick] + ')</b>'));
  parts.push('<i>الإجابات كلها هتظهر في الآخر.</i>');
  return parts.join('\n\n');
}
function scoreLine(st) {
  const d = data(st.id);
  let right = 0, wrong = 0;
  Object.keys(st.picks).forEach((k) => {
    const i = Number(k);
    if (st.picks[k] === d.mcq[i].c) right++; else wrong++;
  });
  const done = Object.keys(st.picks).length;
  return '<i>صح ' + AR(right) + ' · غلط ' + AR(wrong) + ' — ' + AR(done) + ' من ' + AR(d.mcq.length) + '</i>';
}
function essaysOf(st) {
  const d = data(st.id);
  return d.essays || [];
}
function essayHead(st, k) {
  const title = byId(st.id).title;
  return '<b>' + esc(title) + ' · مقالي ' + AR(k + 1) + ' من ' + AR(essaysOf(st).length) + '</b>';
}
function essayText(st, k, withAnswer) {
  const e = essaysOf(st)[k];
  const parts = [essayHead(st, k)];
  if (st.kind === 'mock') {
    if (e.t) parts.push('<i>' + esc(e.t) + '</i>');
    parts.push('<b>' + esc(e.q) + '</b>');
  } else {
    parts.push('<b>' + esc(e.q) + '</b>');
    parts.push(e.parts.map((p) => '<b>' + esc(p[0]) + '</b>').join('\n'));
  }
  if (withAnswer) {
    parts.push('<b>الإجابة النموذجية</b>');
    if (st.kind === 'mock') {
      parts.push(esc(e.a));
    } else {
      parts.push(e.parts.map((p, k) => '<b>' + L[k] + ')</b> ' + esc(p[1])).join('\n\n'));
    }
  }
  return parts.join('\n\n');
}
function essayKb(st, k, revealed) {
  const last = k >= essaysOf(st).length - 1;
  const rows = [];
  if (!revealed && st.kind !== 'mock') rows.push([{ text: 'اعرض الإجابة النموذجية', callback_data: 'px|e|' + k }]);
  if (revealed || st.kind === 'mock') {
    rows.push([{ text: last ? (st.kind === 'mock' ? 'سلّم الامتحان ✅' : 'النتيجة ➜') : 'السؤال اللي بعده ➜',
      callback_data: last ? 'px|sub' : 'px|n' }]);
  }
  rows.push([{ text: '🔙 الامتحانات', callback_data: 'px|h' }]);
  return { inline_keyboard: rows };
}
function resultText(st) {
  const d = data(st.id);
  const title = byId(st.id).title;
  let right = 0;
  const wrong = [];
  d.mcq.forEach((q, i) => {
    if (st.picks[i] === q.c) right++;
    else if (st.picks[i] !== undefined) wrong.push(i);
  });
  const total = d.mcq.length;
  const pct = Math.round((right / total) * 100);
  const parts = ['<b>النتيجة — ' + esc(title) + '</b>',
    'الاختيار: <b>' + AR(right) + ' من ' + AR(total) + '</b> · ' + AR(pct) + '٪'];
  if (essaysOf(st).length) {
    parts.push('المقالي: ' + AR(essaysOf(st).length) + ' أسئلة — راجع إجابتها النموذجية (درجتها بتتحسب في الورقة مش هنا).');
  }
  if (!wrong.length) {
    parts.push('<b>مفيش ولا غلطة.</b> جرّب النموذج اللي بعده.');
    return parts.join('\n\n');
  }
  const lines = ['<b>مراجعة اللي غلطت فيه</b>'];
  wrong.forEach((i) => {
    const q = d.mcq[i];
    const pick = st.picks[i];
    lines.push('<b>سؤال ' + AR(i + 1) + '</b> — ' + esc(short(q.q)));
    lines.push('اخترت: ' + L[pick] + ') ' + esc(q.o[pick]) + ' · الصح: <b>' + L[q.c] + ') ' + esc(q.o[q.c]) + '</b>');
    if (q.why) lines.push('السبب: ' + esc(q.why));
  });
  parts.push(lines.join('\n'));
  return parts.join('\n\n');
}
function short(s) {
  s = String(s || '').replace(/\s+/g, ' ').trim();
  return s.length > 90 ? s.slice(0, 88) + '…' : s;
}

/* --------------------------------- flow --------------------------------- */
async function start(chatId, id, ctx) {
  const e = byId(id);
  const d = data(id);
  if (!e || !d) return ctx.send(chatId, 'الامتحان ده مش موجود. اختار من القائمة:', { reply_markup: menuKb() });
  const st = { id: id, kind: e.kind, i: 0, picks: {}, essays: {} };
  state.set(chatId, st);
  await ctx.send(chatId, '<b>' + esc(e.title) + '</b> — ' + esc(e.sub) + '\n' +
    (e.kind === 'mock'
      ? 'جاوب على كل سؤال؛ التصحيح والنتيجة في الآخر.'
      : 'اختار الإجابة فيظهر التصحيح على طول، والسبب، وليه الباقي غلط.') +
    '\n\n<b>' + esc(byId(id).title) + ' · سؤال ' + AR(1) + ' من ' + AR(d.mcq.length) + '</b>\n\n' +
    (d.mcq[0].u ? '<i>' + esc(d.mcq[0].u) + '</i>\n\n' : '') +
    '<b>' + esc(d.mcq[0].q) + '</b>\n\n' + optsText(d.mcq[0]),
    { reply_markup: lettersKb(st) });
}

async function onCallback(chatId, msgId, parts, ctx) {
  const { api, send } = ctx;
  const edit = (text, kb) => api('editMessageText', {
    chat_id: chatId, message_id: msgId, text: text, parse_mode: 'HTML', reply_markup: kb
  }).catch(async () => { await send(chatId, text, { reply_markup: kb }); });

  if (parts[1] === 'h') {
    state.delete(chatId);
    return edit(listText(), menuKb());
  }
  if (parts[1] === 's') return start(chatId, parts[2], ctx);
  if (parts[1] === 'ea') {
    const id = lastExam.get(chatId);
    if (!id) return edit('اختار امتحان الأول:', menuKb());
    await send(chatId, allEssaysText(id), { reply_markup: { inline_keyboard: [[{ text: '🔙 الامتحانات', callback_data: 'px|h' }]] } });
    return null;
  }
  const st = state.get(chatId);
  if (!st) return edit('ابدأ امتحان من الأول:', menuKb());

  const d = data(st.id);

  if (parts[1] === 'a') {
    const qi = Number(parts[2]);
    const opt = Number(parts[3]);
    if (qi !== st.i) return edit(qText(st), lettersKb(st));
    if (st.picks[qi] !== undefined) return edit(st.kind === 'mock' ? pickedText(st) : fbText(st), afterKb(st));
    st.picks[qi] = opt;
    state.set(chatId, st);
    console.log('[tg] exam answer chat=%s exam=%s q=%d ok=%s', chatId, st.id, qi + 1, opt === d.mcq[qi].c);
    return edit(st.kind === 'mock' ? pickedText(st) : fbText(st), afterKb(st));
  }

  if (parts[1] === 'n') {
    if (st.i < d.mcq.length - 1) {
      st.i++;
      state.set(chatId, st);
      return edit(qText(st), lettersKb(st));
    }
    if (!essaysOf(st).length) return submit(chatId, st, ctx, edit);
    return edit(essayText(st, 0, false), essayKb(st, 0, false));
  }

  if (parts[1] === 'e') {
    const k = Number(parts[2]);
    return edit(essayText(st, k, true), essayKb(st, k, true));
  }

  if (parts[1] === 'sub') return submit(chatId, st, ctx, edit);
  return edit(listText(), menuKb());
}

function allEssaysText(id) {
  const d = data(id);
  const list = d.essays || [];
  const parts = ['<b>الإجابات النموذجية — ' + esc(byId(id).title) + '</b>'];
  list.forEach((e, k) => {
    parts.push('<b>مقالي ' + AR(k + 1) + (e.t ? ' — ' + esc(e.t) : '') + '</b>\n' + esc(e.q) + '\n\n' + esc(e.a));
  });
  return parts.join('\n\n');
}

async function submit(chatId, st, ctx, edit) {
  const text = resultText(st);
  state.delete(chatId);
  console.log('[tg] exam result chat=%s exam=%s', chatId, st.id);
  const rows = [];
  if ((data(st.id).essays || []).length) rows.push([{ text: '📄 الإجابات النموذجية للمقالي', callback_data: 'px|ea' }]);
  rows.push([{ text: 'جرّب امتحان تاني', callback_data: 'px|h' }]);
  const kb = { inline_keyboard: rows };
  lastExam.set(chatId, st.id);
  await ctx.send(chatId, text, { reply_markup: kb });
  return null;
}

/* onMessage: the bot is exam-only now */
async function onMessage(chatId, msg, text, ctx) {
  const { send } = ctx;
  const t = String(text || '').trim();
  if (t === '/stop' || t === '/cancel') {
    state.delete(chatId);
    return send(chatId, 'خرجت من الامتحان. اختار واحد تاني:', { reply_markup: menuKb() });
  }
  if (t === '/help' || t === '/menu') return send(chatId, HELP, { reply_markup: mainKb() });
  if (t === '/exams' || t === BTN || t === 'الامتحانات') {
    return send(chatId, listText(), { reply_markup: menuKb() });
  }
  if (/^\/start/.test(t)) {
    await send(chatId, WELCOME, { reply_markup: mainKb() });
    return send(chatId, listText(), { reply_markup: menuKb() });
  }
  if (t === '/reset') {
    state.delete(chatId);
    return send(chatId, 'تم. اختار امتحان:', { reply_markup: menuKb() });
  }
  // any other input: reset the reply keyboard (old sections' buttons) and show the exam list
  await send(chatId, 'البوت ده للامتحانات بس 👇', { reply_markup: mainKb() });
  return send(chatId, listText(), { reply_markup: menuKb() });
}

module.exports = { onMessage, onCallback, mainKb, menuKb, BTN, listText, EXAMS };
