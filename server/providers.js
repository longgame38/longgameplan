// Ordered fallback across providers and models, with conversation history support.
'use strict';
const KEY = {
  gemini: process.env.GEMINI_API_KEY,
  groq: process.env.GROQ_API_KEY,
  openrouter: process.env.OPENROUTER_API_KEY
};
const ORDER = ['groq', 'gemini', 'openrouter'];   // groq measured fastest; gemini next

// several models per provider: free limits are per model, so a rotation
// multiplies how many students one service can answer before anything runs out
const MODELS = {
  gemini: ['gemini-flash-latest', 'gemini-3.8-flash', 'gemini-3.5-flash', 'gemini-2.5-flash', 'gemini-flash-lite-latest', 'gemini-3.1-flash-lite'],
  groq: ['qwen/qwen3.8-27b', 'openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'allam-2-7b'],
  openrouter: ['google/gemma-4-31b-it:free', 'google/gemma-4-26b-a4b-it:free', 'nvidia/nemotron-3-ultra-550b-a55b:free', 'z-ai/glm-5.3:free', 'nvidia/nemotron-3.5-super-vl:free']
};

const SYS = [
  'أنت مدرّس تانية بكالوريا في مصر (مسار الهندسة وعلوم الحاسب). بترد على الطالب بالعامية المصرية البسيطة.',
  'لو الطالب بعت صورة سؤال: اقرا السؤال من الصورة، حلّه مرتين بشكل مستقل، وقارن. لو النتيجة كود، اكتب الكود وتأكد إنه بيشتغل.',
  'لو الطالب بيسأل سؤال متابعة (ليه؟ / لو الرقم اتغير؟ / طريقة تانية)، استخدم نفس المسألة اللي فوق وكمل عليها من غير ما تعيد من الأول.',
  'الشرح مختصر ومفيد: كل خطوة مكتوب جنبها ليه بنعملها، مش العملية بس. ممنوع حشو أو كلام عام أو مقدمة طويلة.',
  'رجّع JSON فقط بالشكل ده: {"intro": "...", "steps": [{"title": "...", "detail": "..."}], "answer": "...", "trap": "...", "confidence": 0..1}',
  'intro: سطر واحد بس يوضح فكرة المسألة وإيه المطلوب فيها.',
  'steps: ٣ خطوات بالظبط، كل خطوة title قصير (٤ كلمات بالكتير) و detail فيه العملية وسببها في سطرين بالكتير. لو المسألة أصغر من كده، خطوتين كفاية.',
  'answer: الإجابة النهائية قصيرة وواضحة، منفصلة عن الخطوات.',
  'trap: سطر واحد قصير بس (الغلطة الشائعة). لو مفيش، سيبه فاضي.',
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
  if (status === 402 || status === 404) return Object.assign(new Error(name + ' unavailable'), { kind: 'unavailable' });
  return new Error(name + ' ' + status);
}

async function askGemini(input, model) {
  const parts = [{ text: SYS + '\n\n' + userText(input) }];
  if (input.image) { const p = imgPart(input.image); parts.push({ inline_data: { mime_type: p.mime, data: p.b64 } }); }
  const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + (model || 'gemini-flash-latest') + ':generateContent?key=' + KEY.gemini;
  const r = await fetch(url, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ contents: [{ parts: parts }], generationConfig: { temperature: 0.2, maxOutputTokens: 1000, response_mime_type: 'application/json' } })
  });
  if (!r.ok) throw classify('gemini', r.status);
  const j = await r.json();
  return (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts || [])
    .map(function (p) { return p.text || ''; }).join('');
}

async function askGroq(input, model) {
  const content = [{ type: 'text', text: SYS + '\n\n' + userText(input) }];
  if (input.image) { const p = imgPart(input.image); content.push({ type: 'image_url', image_url: { url: 'data:' + p.mime + ';base64,' + p.b64 } }); }
  const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + KEY.groq },
    body: JSON.stringify({ model: model || 'qwen/qwen3.8-27b', messages: [{ role: 'user', content: content }], temperature: 0.2, max_tokens: 1000, response_format: { type: 'json_object' } })
  });
  if (!r.ok) throw classify('groq', r.status);
  const j = await r.json();
  return (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '';
}

async function askOpenRouter(input, model) {
  const content = [{ type: 'text', text: SYS + '\n\n' + userText(input) }];
  if (input.image) { const p = imgPart(input.image); content.push({ type: 'image_url', image_url: { url: 'data:' + p.mime + ';base64,' + p.b64 } }); }
  const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + KEY.openrouter },
    body: JSON.stringify({ model: model || 'google/gemma-4-31b-it:free', messages: [{ role: 'user', content: content }], temperature: 0.2, max_tokens: 1000 })
  });
  if (!r.ok) throw classify('openrouter', r.status);
  const j = await r.json();
  return (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '';
}

const CALL = { gemini: askGemini, groq: askGroq, openrouter: askOpenRouter };
const TIMEOUTS = { gemini: 12000, groq: 15000, openrouter: 15000 };
const BUDGET_MS = 32000;         // never keep a student waiting longer than this

function withTimeout(promise, ms, name) {
  return new Promise(function (resolve, reject) {
    const t = setTimeout(function () { reject(new Error(name + ': timed out after ' + Math.round(ms / 1000) + 's')); }, ms);
    promise.then(function (v) { clearTimeout(t); resolve(v); }, function (e) { clearTimeout(t); reject(e); });
  });
}

/* a provider+model that just failed is skipped for a while, so one slow or
   exhausted pair can't make every student wait for its timeout */
const down = new Map();          // 'name:model' -> ts until which it is skipped
function markDown(key, e) {
  const m = String((e && e.message) || e);
  const ms = (e && e.kind === 'invalid') ? 30 * 60e3
    : (/429|exhausted|quota/i.test(m) ? 2 * 60e3
    : (/timed out|unparseable|fetch failed|ECONN|socket/i.test(m) ? 3 * 60e3 : 60e3));
  down.set(key, Date.now() + ms);
  console.log('[prov] %s skipped for %ds (%s)', key, Math.round(ms / 1000), m.slice(0, 140));
}

function pairs() {
  const out = [];
  for (const name of ORDER) for (const model of (MODELS[name] || [])) out.push([name, model]);
  return out;
}

/* plain-text call for prompts that need their own shape (research plans, reviews) */
async function solveRaw(opts) {
  const system = String((opts && opts.system) || '');
  const user = String((opts && opts.user) || '');
  const image = opts && opts.image ? imgPart(opts.image) : null;
  const maxTokens = Math.min(2000, Math.max(200, (opts && opts.maxTokens) || 1200));
  const errors = [];
  const started = Date.now();
  let list = pairs();
  // only models that can read a picture get the picture
  if (image) list = list.filter(function (pr) { return pr[0] === 'gemini' || /vl|vision/i.test(pr[1]); });
  for (const pair of list) {
    const name = pair[0], model = pair[1], key = name + ':' + model;
    if (!KEY[name]) continue;
    if ((down.get(key) || 0) > Date.now()) continue;
    if (Date.now() - started > 40000) { errors.push('deadline'); break; }
    try {
      const raw = await withTimeout(CALL_RAW[name]({ system: system, user: user, model: model, maxTokens: maxTokens, image: image }), TIMEOUTS[name] || 15000, name);
      const text = String(raw || '').trim();
      if (!text) throw new Error(name + ': empty answer');
      down.delete(key);
      return { text: text, provider: name, model: model };
    } catch (e) {
      markDown(key, e);
      errors.push(key + ': ' + e.message);
    }
  }
  throw new Error('all providers failed: ' + errors.join(' | '));
}

async function rawGemini(o) {
  const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + o.model + ':generateContent?key=' + KEY.gemini, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: o.system }] },
      contents: [{ parts: o.image
        ? [{ text: o.user }, { inline_data: { mime_type: o.image.mime, data: o.image.b64 } }]
        : [{ text: o.user }] }],
      generationConfig: { temperature: 0.3, maxOutputTokens: o.maxTokens }
    })
  });
  if (!r.ok) throw classify('gemini', r.status);
  const j = await r.json();
  return (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts || [])
    .map(function (p) { return p.text || ''; }).join('');
}

async function rawGroq(o) {
  const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + KEY.groq },
    body: JSON.stringify({
      model: o.model,
      messages: [{ role: 'system', content: o.system }, { role: 'user', content: o.image
        ? [{ type: 'text', text: o.user }, { type: 'image_url', image_url: { url: 'data:' + o.image.mime + ';base64,' + o.image.b64 } }]
        : o.user }],
      temperature: 0.3, max_tokens: o.maxTokens
    })
  });
  if (!r.ok) throw classify('groq', r.status);
  const j = await r.json();
  return (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '';
}

async function rawOpenRouter(o) {
  const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + KEY.openrouter },
    body: JSON.stringify({
      model: o.model,
      messages: [{ role: 'system', content: o.system }, { role: 'user', content: o.image
        ? [{ type: 'text', text: o.user }, { type: 'image_url', image_url: { url: 'data:' + o.image.mime + ';base64,' + o.image.b64 } }]
        : o.user }],
      temperature: 0.3, max_tokens: o.maxTokens
    })
  });
  if (!r.ok) throw classify('openrouter', r.status);
  const j = await r.json();
  return (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '';
}

const CALL_RAW = { gemini: rawGemini, groq: rawGroq, openrouter: rawOpenRouter };

async function solveWithFallback(input) {
  const errors = [];
  const started = Date.now();
  for (const pair of pairs()) {
    const name = pair[0], model = pair[1], key = name + ':' + model;
    if (!KEY[name]) { continue; }
    if ((down.get(key) || 0) > Date.now()) { continue; }
    if (Date.now() - started > BUDGET_MS) { errors.push('deadline'); break; }
    try {
      const raw = await withTimeout(CALL[name](input, model), TIMEOUTS[name] || 15000, name);
      const parsed = parseJson(raw);
      if (!parsed) throw new Error(name + ': unparseable answer');
      const steps = Array.isArray(parsed.steps) ? parsed.steps.map(function (st) {
        if (st && typeof st === 'object') {
          return { title: String(st.title || '').slice(0, 80), detail: String(st.detail || st.text || '').slice(0, 900) };
        }
        return { title: '', detail: String(st == null ? '' : st).slice(0, 900) };
      }) : [];
      down.delete(key);
      return {
        intro: String(parsed.intro || '').slice(0, 600),
        answer: parsed.answer || '',
        steps: steps,
        trap: String(parsed.trap || '').slice(0, 400),
        confidence: typeof parsed.confidence === 'number' ? parsed.confidence : null,
        provider: name,
        model: model
      };
    } catch (e) {
      markDown(key, e);
      errors.push(key + ': ' + e.message);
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

module.exports = { solveWithFallback, solveRaw, providerHealth, listModels, ORDER, MODELS, down };
