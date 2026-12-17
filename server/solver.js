// Solution sheet: one question in, a teachable sheet out (idea, numbered steps
// with the reason for each, the final answer, a warning, a real source or none).
// Nothing here is tied to a school account and nothing is handed in: it is
// explanation and practice only.
'use strict';

const providers = require('./providers');

const SYSTEM = [
  'أنت مدرّس مصري بيشرح لطلبة الثانوية/البكالوريا.',
  'بتشرح بالعربي الفصحى المبسّط، وبأسلوب مدرّس على السبورة: قصير وواضح.',
  '',
  'قواعد صارمة:',
  '1. الإجابة النهائية سطر أو اتنين بس، وممنوع تعيد كتابة السؤال جواها.',
  '2. كل خطوة: نص قصير (أقل من ٢٠٠ حرف) + سببها في "why" (أقل من ١٦٠ حرف).',
  '3. ممنوع تكرر نفس الجملة أو نفس الشرح في أكتر من مكان.',
  '4. "idea" سطرين: الفكرة اللي السؤال بيلف حواليها وإزاي تبدأ.',
  '5. "warn" غلطة شائعة أو شرط لازم الطالب ياخد باله منه.',
  '6. المصدر: اكتبه بس لو متأكد من اسم مصدر حقيقي ولينكه (زي موقع الوزارة elbakalorya.com أو كتاب مدرسي معروف). لو مش متأكد خلي "source" = null. ممنوع تأليف اسم كتاب أو رقم صفحة.',
  '7. لو السؤال ناقص أو مش مفهوم، حط في "warn" اللي ناقص بدل ما تخترع.',
  '',
  'رد بـ JSON بس (بدون أي كلام قبله أو بعده) بالشكل ده:',
  '{"question":"نص السؤال زي ما هو","idea":"...","steps":[{"text":"...","why":"..."}],"answer":"...","warn":"...","source":null}',
  'أو لو فيه مصدر حقيقي: "source":{"name":"اسم المصدر","url":"https://..."}'
].join('\n');

function clean(v, max) {
  return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
}

function extractJson(text) {
  const s = String(text || '');
  const a = s.indexOf('{');
  const b = s.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(s.slice(a, b + 1)); } catch (e) { return null; }
}

/* drops a line that just repeats one already shown, so the sheet never explains
   the same thing twice */
function dedupe(lines) {
  const seen = new Set();
  const out = [];
  (lines || []).forEach(function (l) {
    const key = String(l).replace(/[ًٌٍَُِّْـ\s.,،:؛]/g, '').toLowerCase();
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push(l);
  });
  return out;
}

function normalize(parsed, question) {
  const p = parsed || {};
  const steps = (Array.isArray(p.steps) ? p.steps : []).map(function (st) {
    if (st && typeof st === 'object') return { text: clean(st.text || st.detail, 400), why: clean(st.why, 300) };
    return { text: clean(st, 400), why: '' };
  }).filter(function (st) { return st.text; }).slice(0, 10);
  const seen = new Set();
  const uniqSteps = [];
  steps.forEach(function (st) {
    const key = st.text.replace(/\s/g, '');
    if (seen.has(key)) return;
    seen.add(key);
    uniqSteps.push(st);
  });
  const src = p.source && typeof p.source === 'object' ? p.source : null;
  const name = clean(src && src.name, 90);
  const url = clean(src && src.url, 300);
  const realSource = (name && /^https?:\/\//i.test(url)) ? { name: name, url: url } : null;
  const sheet = {
    question: clean(p.question, 600) || clean(question, 600),
    idea: clean(p.idea, 600),
    steps: uniqSteps,
    answer: clean(p.answer, 800),
    warn: clean(p.warn, 400),
    source: realSource
  };
  if (!sheet.answer && uniqSteps.length) sheet.answer = uniqSteps[uniqSteps.length - 1].text;
  return sheet;
}

async function sheet(question, subject, image) {
  const q = clean(question, 1200);
  if (!q && !image) throw new Error('empty question');
  const head = subject ? ('المادة: ' + clean(subject, 40) + '\n\n') : '';
  const user = head + (image ? 'اقرا السؤال من الصورة، اكتبه زي ما هو في "question"، وبعدين حلّه.\n' : '') + 'السؤال:\n' + q;
  const first = await providers.solveRaw({ system: SYSTEM, user: user, maxTokens: 1400, image: image || null });
  let parsed = extractJson(first.text);
  if (!parsed) {
    const second = await providers.solveRaw({
      system: SYSTEM,
      user: user + '\n\nردك السابق مكانش JSON صحيح. رد بالـJSON بس.',
      maxTokens: 1400,
      image: image || null
    });
    parsed = extractJson(second.text);
    if (!parsed) throw new Error('unparseable sheet');
  }
  const out = normalize(parsed, q);
  if (!out.answer && !out.steps.length) throw new Error('empty sheet');
  out.provider = first.provider;
  return out;
}

function hostOf(u) {
  const m = String(u || '').match(/^https?:\/\/([^\/?#]+)/i);
  return m ? m[1].replace(/^www\./i, '') : '';
}

/* the plain-text version the bot sends in the chat itself */
function toText(s) {
  const esc = function (v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); };
  const out = ['<b>السؤال</b>', esc(s.question), '', '<b>الفكرة</b>', esc(s.idea || '—'), '', '<b>الخطوات</b>'];
  s.steps.forEach(function (st, i) {
    out.push((i + 1) + '. ' + esc(st.text));
    if (st.why) out.push('   ليه؟ ' + esc(st.why));
  });
  out.push('', '<b>الإجابة النهائية</b>', esc(s.answer || '—'));
  if (s.warn) out.push('', '<b>خد بالك</b>', esc(s.warn));
  if (s.source) out.push('', '<b>المصدر</b>', esc(s.source.name) + ' — ' + esc(hostOf(s.source.url)));
  return out.join('\n');
}

module.exports = { sheet, toText, normalize, extractJson, dedupe, hostOf, SYSTEM };
