// Ordered fallback Gemini -> Groq -> OpenRouter, with conversation history support.
'use strict';
const KEY = {
  gemini: process.env.GEMINI_API_KEY,
  groq: process.env.GROQ_API_KEY,
  openrouter: process.env.OPENROUTER_API_KEY
};
const ORDER = ['gemini', 'groq', 'openrouter'];

const SYS = [
  'أنت مدرّس تانية بكالوريا في مصر (مسار الهندسة وعلوم الحاسب). بترد على الطالب بالعامية المصرية البسيطة.',
  'لو الطالب بعت صورة سؤال: اقرا السؤال من الصورة، حلّه مرتين بشكل مستقل، وقارن. لو النتيجة كود، اكتب الكود وتأكد إنه بيشتغل.',
  'لو الطالب بيسأل سؤال متابعة (ليه؟ / لو الرقم اتغير؟ / طريقة تانية)، استخدم نفس المسألة اللي فوق وكمل عليها من غير ما تعيد من الأول.',
  'الشرح لازم يكون تفصيلي: كل خطوة مكتوب جنبها ليه بنعملها، مش العملية بس. ممنوع حشو أو كلام عام.',
  'رجّع JSON فقط بالشكل ده: {"intro": "...", "steps": [{"title": "...", "detail": "..."}], "answer": "...", "trap": "...", "confidence": 0..1}',
  'intro: سطرين بالكتير يوضحوا فكرة المسألة ونوعها وإيه المطلوب فيها.',
  'steps: كل خطوة ليها title قصير (٤ كلمات بالكتير) و detail فيه العملية وسببها. من ٣ لـ ٧ خطوات حسب المسألة، وبالترتيب اللي الطالب يحل بيه.',
  'answer: الإجابة النهائية قصيرة وواضحة، منفصلة عن الخطوات.',
  'trap: سطر واحد يقول الطالب يخد باله من إيه في سؤال زي ده (الغلطة الشائعة). لو مفيش، سيبه فاضي.',
  'confidence: رقم من 0 لـ 1.'
].join('\n');

function imgPart(dataUrl) {
  const m = /^data:(image\/[a-z+]+);base64,(.+)$/i.exec(dataUrl || '');
  return m ? { mime: m[1], b64: m[2] } : { mime: 'image/jpeg', b64: String(dataUrl || '').replace(/^data:[^,]*,/, '') };
}

function parseJson(text) {
  const m = /\{[\s\S]*\}/.exec(text || '');
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch (e) { return null; }
}

function historyText(history) {
  if (!Array.isArray(history) || !history.length) return '';
  return history.map(function (t) {
    const who = t.role === 'user' ? 'الطالب' : 'المدرّس';
    return who + ': ' + String(t.text || '').slice(0, 1200);
  }).join('\n');
}

function userText(input) {
  const h = historyText(input.history);
  const q = input.text ? 'سؤال الطالب: ' + String(input.text).slice(0, 2000) : 'حل السؤال اللي في الصورة.';
  return (h ? 'المحادثة لحد دلوقتي:\n' + h + '\n\n' : '') + q;
}

function classify(name, status) {
  if (status === 429) return Object.assign(new Error(name + ' exhausted'), { kind: 'exhausted' });
  if (status === 401 || status === 403) return Object.assign(new Error(name + ' invalid'), { kind: 'invalid' });
  return new Error(name + ' ' + status);
}

async function askGemini(input) {
  const parts = [{ text: SYS + '\n\n' + userText(input) }];
  if (input.image) { const p = imgPart(input.image); parts.push({ inline_data: { mime_type: p.mime, data: p.b64 } }); }
  const url = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent?key=' + KEY.gemini;
  const r = await fetch(url, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ contents: [{ parts: parts }], generationConfig: { temperature: 0.2, maxOutputTokens: 1400 } })
  });
  if (!r.ok) throw classify('gemini', r.status);
  const j = await r.json();
  return (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts || [])
    .map(function (p) { return p.text || ''; }).join('');
}

async function askGroq(input) {
  const content = [{ type: 'text', text: SYS + '\n\n' + userText(input) }];
  if (input.image) { const p = imgPart(input.image); content.push({ type: 'image_url', image_url: { url: 'data:' + p.mime + ';base64,' + p.b64 } }); }
  const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + KEY.groq },
    body: JSON.stringify({ model: 'qwen/qwen3.8-27b', messages: [{ role: 'user', content: content }], temperature: 0.2, max_tokens: 1400 })
  });
  if (!r.ok) throw classify('groq', r.status);
  const j = await r.json();
  return (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '';
}

async function askOpenRouter(input) {
  const content = [{ type: 'text', text: SYS + '\n\n' + userText(input) }];
  if (input.image) { const p = imgPart(input.image); content.push({ type: 'image_url', image_url: { url: 'data:' + p.mime + ';base64,' + p.b64 } }); }
  const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + KEY.openrouter },
    body: JSON.stringify({ model: 'google/gemma-4-31b-it:free', messages: [{ role: 'user', content: content }], temperature: 0.2, max_tokens: 1400 })
  });
  if (!r.ok) throw classify('openrouter', r.status);
  const j = await r.json();
  return (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '';
}

const CALL = { gemini: askGemini, groq: askGroq, openrouter: askOpenRouter };
const TIMEOUTS = { gemini: 12000, groq: 15000, openrouter: 15000 };

/* a provider that just failed is skipped for a while, so one slow or
   exhausted provider can't make every student wait for its timeout */
const down = new Map();          // name -> ts until which it is skipped
function markDown(name, e) {
  const m = String((e && e.message) || e);
  const ms = (e && e.kind === 'invalid') ? 30 * 60e3
    : (/429|exhausted|quota/i.test(m) ? 2 * 60e3
    : (/timed out|unparseable|fetch failed|ECONN|socket/i.test(m) ? 3 * 60e3 : 60e3));
  down.set(name, Date.now() + ms);
  console.log('[prov] %s skipped for %ds (%s)', name, Math.round(ms / 1000), m.slice(0, 140));
}
function withTimeout(promise, ms, name) {
  return new Promise(function (resolve, reject) {
    const t = setTimeout(function () { reject(new Error(name + ': timed out after ' + Math.round(ms / 1000) + 's')); }, ms);
    promise.then(function (v) { clearTimeout(t); resolve(v); }, function (e) { clearTimeout(t); reject(e); });
  });
}

async function solveWithFallback(input, attempts) {
  const errors = [];
  const passes = Math.max(1, attempts || 2);
  for (let pass = 0; pass < passes; pass++) {
  if (pass > 0) await new Promise(function (r) { setTimeout(r, 1500); });
  for (const name of ORDER) {
    if (!KEY[name]) { errors.push(name + ': missing'); continue; }
    const skipUntil = down.get(name) || 0;
    if (skipUntil > Date.now()) { errors.push(name + ': cooling down'); continue; }
    try {
      const raw = await withTimeout(CALL[name](input), TIMEOUTS[name] || 20000, name);
      const parsed = parseJson(raw);
      if (!parsed) throw new Error(name + ': unparseable answer');
      const steps = Array.isArray(parsed.steps) ? parsed.steps.map(function (st) {
        if (st && typeof st === 'object') {
          return { title: String(st.title || '').slice(0, 80), detail: String(st.detail || st.text || '').slice(0, 900) };
        }
        return { title: '', detail: String(st == null ? '' : st).slice(0, 900) };
      }) : [];
      down.delete(name);
      return {
        intro: String(parsed.intro || '').slice(0, 600),
        answer: parsed.answer || '',
        steps: steps,
        trap: String(parsed.trap || '').slice(0, 400),
        confidence: typeof parsed.confidence === 'number' ? parsed.confidence : null,
        provider: name
      };
    } catch (e) {
      markDown(name, e);
      errors.push('pass' + (pass + 1) + ' ' + name + ': ' + e.message);
    }
  }
  }
  throw new Error('all providers failed: ' + errors.join(' | '));
}

async function providerHealth() {
  const out = {};
  for (const name of ORDER) {
    if (!KEY[name]) { out[name] = 'missing'; continue; }
    try {
      let r;
      if (name === 'gemini') r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?key=' + KEY[name]);
      else if (name === 'groq') r = await fetch('https://api.groq.com/openai/v1/models', { headers: { authorization: 'Bearer ' + KEY[name] } });
      else r = await fetch('https://openrouter.ai/api/v1/key', { headers: { authorization: 'Bearer ' + KEY[name] } });
      out[name] = r.ok ? 'live' : (r.status === 429 ? 'exhausted' : ((r.status === 401 || r.status === 403) ? 'invalid' : 'error ' + r.status));
    } catch (e) { out[name] = 'unreachable'; }
  }
  return out;
}


async function listModels(name) {
  const out = { gemini: [], groq: [], openrouter: [] };
  if (name === 'gemini' || name === 'all') {
    try {
      const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?key=' + KEY.gemini + '&pageSize=100');
      const j = await r.json();
      out.gemini = (j.models || []).map(function (m) { return m.name; }).filter(function (n) { return /flash|pro/.test(n); });
    } catch (e) { out.gemini = ['error ' + e.message]; }
  }
  if (name === 'groq' || name === 'all') {
    try {
      const r = await fetch('https://api.groq.com/openai/v1/models', { headers: { authorization: 'Bearer ' + KEY.groq } });
      const j = await r.json();
      out.groq = (j.data || []).map(function (m) { return m.id; });
    } catch (e) { out.groq = ['error ' + e.message]; }
  }
  if (name === 'openrouter' || name === 'all') {
    try {
      const r = await fetch('https://openrouter.ai/api/v1/models');
      const j = await r.json();
      out.openrouter = (j.data || []).map(function (m) { return m.id; }).filter(function (n) { return /:free$/.test(n); }).slice(0, 40);
    } catch (e) { out.openrouter = ['error ' + e.message]; }
  }
  return out;
}

module.exports = { solveWithFallback, providerHealth, listModels, ORDER, down };
