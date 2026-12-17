// A4 RTL sheet for one solved question. Same paper look as the research file,
// and it prints through the same Chromium path (server/pdf.js).
'use strict';

function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/* Latin and maths inside an Arabic line flip their brackets in RTL. Every run
   between two Arabic words that carries a latin letter, a digit or a maths sign
   is isolated left-to-right, so (u·v) stays (u·v) and a whole equation or a
   line of code stays in one piece. */
const NON_ARABIC = /[^\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]+/g;
function iso(text) {
  return esc(text).replace(NON_ARABIC, function (m) {
    if (!/[A-Za-z0-9\u0394\u03A9\u03C0\u03B8\u221A\u00B1=+\-*\/^()<>]/.test(m)) return m;
    const body = m.replace(/^[\s:;،؛]+/, '');
    const lead = m.slice(0, m.length - body.length);
    const core = body.replace(/\s+$/, '');
    const tail = body.slice(core.length);
    if (!core) return m;
    return lead + '<span dir="ltr" style="unicode-bidi:isolate">' + core + '</span>' + tail;
  });
}

function hostOf(u) {
  const m = String(u || '').match(/^https?:\/\/([^\/?#]+)/i);
  return m ? m[1].replace(/^www\./i, '') : '';
}

const RULE = 'الورقة دي للشرح والتدريب — مش واجب بيتسلّم ومش مربوطة بأي حساب مدرسة.';

function solutionDoc(s, o) {
  o = o || {};
  const subject = esc(o.subject || '');
  const steps = (s.steps || []).map(function (st) {
    return '<li><div class="st">' + iso(st.text) + '</div>'
      + (st.why ? '<div class="why">ليه؟ ' + iso(st.why) + '</div>' : '')
      + '</li>';
  }).join('');
  const src = s.source
    ? '<h2>المصدر</h2><p class="src">' + esc(s.source.name)
      + '<br><span class="u">' + esc(hostOf(s.source.url)) + ' — ' + esc(s.source.url) + '</span></p>'
    : '';
  return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">'
    + '<title>ورقة حل' + (subject ? ' — ' + subject : '') + '</title><style>'
    + '@page{size:A4;margin:18mm 16mm 20mm}'
    + 'body{font-family:"Noto Naskh Arabic","Traditional Arabic",Tahoma,serif;line-height:1.85;color:#1d1b17;margin:0}'
    + '.kicker{letter-spacing:.1em;font-size:11.5px;color:#8a6a2a}'
    + 'h1{font-size:24px;margin:6px 0 14px;line-height:1.4}'
    + 'h2{font-size:17px;color:#0e4f4a;border-bottom:2px solid #c9a15c;padding-bottom:4px;margin:20px 0 10px;page-break-after:avoid}'
    + '.q{background:#fffdf8;border:1px solid #e8e1d4;border-radius:10px;padding:12px 14px;font-size:15px;font-weight:700}'
    + 'p{margin:0 0 8px;font-size:14.5px}'
    + 'ol{padding:0 20px 0 0;margin:0}ol li{font-size:14.5px;margin-bottom:12px;page-break-inside:avoid}'
    + '.st{font-weight:700}.why{color:#5f574c;font-size:13px;margin-top:2px}'
    + '.ans{background:#eef5f1;border-right:5px solid #0e4f4a;border-radius:10px;padding:12px 14px;font-size:16px;font-weight:700}'
    + '.warn{background:#fdf4e6;border-right:5px solid #c9a15c;border-radius:10px;padding:10px 14px;font-size:13.5px}'
    + '.src{font-size:13px}.u{color:#8b8375;font-size:11px;direction:ltr;display:inline-block}'
    + '.rule{margin-top:22px;background:#f6f1e6;border-right:4px solid #a8843f;padding:10px 12px;font-size:12.5px}'
    + '</style></head><body>'
    + '<div class="kicker">ورقة حل · شرح وتدريب</div>'
    + '<h1>' + (subject || 'ورقة حل') + '</h1>'
    + '<div class="q">' + iso(s.question) + '</div>'
    + (s.idea ? '<h2>الفكرة</h2><p>' + iso(s.idea) + '</p>' : '')
    + (steps ? '<h2>الخطوات</h2><ol>' + steps + '</ol>' : '')
    + '<h2>الإجابة النهائية</h2><div class="ans">' + iso(s.answer || '—') + '</div>'
    + (s.warn ? '<h2>خد بالك</h2><div class="warn">' + iso(s.warn) + '</div>' : '')
    + src
    + '<p class="rule">' + RULE + '</p>'
    + '</body></html>';
}

module.exports = { solutionDoc, RULE, iso };
