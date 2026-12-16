// Ordered fallback Gemini -> Groq -> OpenRouter, plus a health probe per provider.
'use strict';
const KEY = {
  gemini: process.env.GEMINI_API_KEY,
  groq: process.env.GROQ_API_KEY,
  openrouter: process.env.OPENROUTER_API_KEY
};
const ORDER = ['gemini', 'groq', 'openrouter'];

const PROMPT = [
  'أنت مدرّس تانية بكالوريا في مصر. اقرأ السؤال من الصورة.',
  'حلّه مرتين بشكل مستقل، وقارن النتيجتين. لو النتيجة كود، اكتب الكود وتأكد إنه بيشتغل.',
  'رجّع JSON فقط: {"question": "...", "answer": "...", "steps": ["..."], "confidence": 0..1}',
  'الخطوات عربي مصري بسيط، واحدة واحدة، من غير حشو.'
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

function classify(name, status) {
  if (status === 429) return Object.assign(new Error(name + ' exhausted'), { kind: 'exhausted' });
  if (status === 401 || status === 403) return Object.assign(new Error(name + ' invalid'), { kind: 'invalid' });
  return new Error(name + ' ' + status);
}

async function askGemini(image) {
  const { mime, b64 } = imgPart(image);
  const url = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=' + KEY.gemini;
  const r = await fetch(url, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: PROMPT }, { inline_data: { mime_type: mime, data: b64 } }] }],
      generationConfig: { temperature: 0.2, maxOutputTokens: 1200 }
    })
  });
  if (!r.ok) throw classify('gemini', r.status);
  const j = await r.json();
  return (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts || [])
    .map(function (p) { return p.text || ''; }).join('');
}

async function askGroq(image) {
  const { mime, b64 } = imgPart(image);
  const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + KEY.groq },
    body: JSON.stringify({
      model: 'meta-llama/llama-4-scout-17b-16e-instruct',
      messages: [{ role: 'user', content: [
        { type: 'text', text: PROMPT },
        { type: 'image_url', image_url: { url: 'data:' + mime + ';base64,' + b64 } }
      ] }],
      temperature: 0.2, max_tokens: 1200
    })
  });
  if (!r.ok) throw classify('groq', r.status);
  const j = await r.json();
  return (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '';
}

async function askOpenRouter(image) {
  const { mime, b64 } = imgPart(image);
  const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + KEY.openrouter },
    body: JSON.stringify({
      model: 'google/gemma-3-27b-it:free',
      messages: [{ role: 'user', content: [
        { type: 'text', text: PROMPT },
        { type: 'image_url', image_url: { url: 'data:' + mime + ';base64,' + b64 } }
      ] }],
      temperature: 0.2, max_tokens: 1200
    })
  });
  if (!r.ok) throw classify('openrouter', r.status);
  const j = await r.json();
  return (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '';
}

const CALL = { gemini: askGemini, groq: askGroq, openrouter: askOpenRouter };

async function solveWithFallback(input) {
  const errors = [];
  for (const name of ORDER) {
    if (!KEY[name]) { errors.push(name + ': missing'); continue; }
    try {
      const raw = await CALL[name](input);
      const parsed = parseJson(raw);
      if (!parsed) throw new Error(name + ': unparseable answer');
      return {
        question: parsed.question || '',
        answer: parsed.answer || '',
        steps: Array.isArray(parsed.steps) ? parsed.steps : [],
        confidence: typeof parsed.confidence === 'number' ? parsed.confidence : null,
        provider: name
      };
    } catch (e) {
      errors.push(name + ': ' + e.message);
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
      if (name === 'gemini') {
        r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?key=' + KEY[name]);
      } else if (name === 'groq') {
        r = await fetch('https://api.groq.com/openai/v1/models', { headers: { authorization: 'Bearer ' + KEY[name] } });
      } else {
        r = await fetch('https://openrouter.ai/api/v1/key', { headers: { authorization: 'Bearer ' + KEY[name] } });
      }
      out[name] = r.ok ? 'live' : (r.status === 429 ? 'exhausted' : ((r.status === 401 || r.status === 403) ? 'invalid' : 'error ' + r.status));
    } catch (e) { out[name] = 'unreachable'; }
  }
  return out;
}

module.exports = { solveWithFallback, providerHealth, ORDER };
