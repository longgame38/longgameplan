// «مساعد البحث» — the research-project helper for 2nd-year Bakalorya.
// It builds a frame the student works in: plan, guiding questions, real sources,
// and a review of their own draft. It never writes the essay for them.
'use strict';
const { solveRaw } = require('./providers');

const SUBJECTS = ['اللغة العربية', 'اللغة الإنجليزية', 'التاريخ', 'البرمجة والذكاء الاصطناعي'];

const RULE = 'ده إطار للشغل — البحث لازم يكون كلامك إنت، والمناقشة فردية.';

const SYS = [
  'أنت مدرّس تانية بكالوريا في مصر (مسار الهندسة وعلوم الحاسب)، وبتمشي مع الطالب في مشروعه البحثي خطوة خطوة.',
  'قواعد المشروع: ١٥ درجة جوه كل مادة من ٤ مواد، التقييم فردي في جلسات (٢٢ ديسمبر، ١١ يناير، ١٠ فبراير، ٢٢ فبراير، ١٦ مارس، والعرض النهائي ٢٩ مارس ٢٠٢٧).',
  'الوزارة سمحت بالذكاء الاصطناعي بشرط التحقق من المعلومة وتوثيق المصادر والإشارة لاستخدامه، وممنوع النسخ واللصق.',
  'ممنوع منعاً باتاً إنك تكتب نص البحث أو فقرات جاهزة ينسخها الطالب. إنت بتدي إطار فقط: خطة أقسام، أسئلة إرشادية، مصادر، ومراجعة نقدية لمسودته.',
  'اكتب بالعامية المصرية البسيطة، بعناوين واضحة، ومن غير حشو.'
].join('\n');

function clean(s, max) { return String(s || '').replace(/\s+/g, ' ').trim().slice(0, max || 600); }

async function plan(subject, question, srcList) {
  const list = (srcList || []).map(function (x, i) { return '[' + (i + 1) + '] ' + x.t + ' — ' + x.u; }).join('\n');
  const user = [
    'المادة: ' + clean(subject, 60),
    'سؤال البحث بتاع الطالب: ' + clean(question, 500),
    '',
    'دي قائمة المصادر المتاحة، مرقّمة:',
    list,
    '',
    'طلّع للطالب إطار بحث بالشكل ده بالظبط:',
    '1) عنوان مقترح للبحث (سطر واحد).',
    '2) أقسام البحث: مقدمة، من ٣ لـ٥ أقسام رئيسية، خاتمة — لكل قسم سطر واحد يوضح إيه اللي هيتكتب فيه.',
    '3) تحت كل قسم: من ٣ لـ٥ أسئلة إرشادية الطالب يجاوبها بنفسه عشان يكتب القسم.',
    '4) تحت كل قسم كمان سطر «مصادره:» فيه أرقام المصادر المناسبة للقسم ده من القائمة (زي: [1] [3]).',
    '5) ٣ أفكار لربط البحث بالواقع المصري أو بمادة ' + clean(subject, 40) + '.',
    'قواعد صارمة:',
    '- أي رقم أو تاريخ أو إحصائية تذكرها لازم جنبها رقم مصدرها من القائمة زي [2].',
    '- لو المعلومة مش موجودة في المصادر المتاحة، اكتب «محتاج مصدر» واقترح يدور فين، ومتقولهاش كأنها حقيقة.',
    '- ممنوع تكتب أي فقرة جاهزة من نص البحث. خطة وأسئلة ومصادر بس.'
  ].join('\n');
  const r = await solveRaw({ system: SYS, user: user, maxTokens: 1500 });
  return r.text;
}

async function review(subject, draft) {
  const user = [
    'المادة: ' + clean(subject, 60),
    'دي مسودة الطالب:',
    '"""',
    String(draft || '').slice(0, 6000),
    '"""',
    '',
    'راجعها كأستاذ بيمتحن شغل فردي، وبالشكل ده:',
    '1) إيه الناقص في البنية (مقدمة/أقسام/خاتمة/مراجع).',
    '2) كل جملة أو فكرة محتاجة مصدر — اذكرها واقترح نوع المصدر اللي يدور عليه.',
    '3) إيه اللي ضعيف أو عام أو شكله منسوخ، وإزاي يعيد كتابته بأسلوبه.',
    '3-ب) أي جملة في المسودة من غير مصدر: اكتبها زي ما هي بين علامتين تنصيص وعلّم عليها «ناقصة توثيق»، وقول يدور على مصدرها فين.',
    '4) تنسيق المراجع: إزاي يكتبها صح (اسم المؤلف، السنة، العنوان، الناشر/اللينك).',
    '5) ٣ أسئلة متوقعة في المناقشة الفردية عن الشغل ده.',
    'ممنوع تعيد كتابة أي جزء من المسودة. تعليقات وأسئلة بس.'
  ].join('\n');
  const r = await solveRaw({ system: SYS, user: user, maxTokens: 1400 });
  return r.text;
}

async function questions(subject) {
  const user = [
    'المادة: ' + clean(subject, 60),
    'الطالب مش عارف يصيغ سؤال البحث. اقترح عليه ٣ صيغ مختلفة لسؤال بحث مناسب للمادة دي وللمرحلة،',
    'كل صيغة في سطر لوحدها مرقّمة، وكل واحدة قابلة للبحث (مش عامة)، وبعد كل صيغة سطر صغير يقول هي بتقيس إيه.',
    'ممنوع تكتب أي جزء من البحث نفسه.'
  ].join('\n');
  const r = await solveRaw({ system: SYS, user: user, maxTokens: 700 });
  return r.text;
}

/* the full frame the student hands in: cover data, index, sections with their
   own questions and sources, and the questions each team member may face */
async function outline(subject, question, srcList, team) {
  const list = (srcList || []).map(function (x, i) { return '[' + (i + 1) + '] ' + x.t + ' — ' + x.u; }).join('\n');
  const members = (team || []).length ? (team || []).join(' · ') : '٤ أعضاء (اكتب أسماءهم في الغلاف)';
  const user = [
    'المادة: ' + clean(subject, 60),
    'موضوع البحث: ' + clean(question, 500),
    'أعضاء الفريق: ' + members,
    '',
    'دي المصادر المتاحة (مرقّمة) — استخدم أرقامها في الاقتباس:',
    list,
    '',
    'اكتب الإطار بالشكل ده بالظبط، بالعناوين دي حرفياً، ومن غير أي ترحيب أو مقدمة — أول سطر يكون «## بيانات الغلاف»:',
    '## بيانات الغلاف',
    'سطر لكل: العنوان المقترح | المادة | أسماء الفريق (سيب مكان للأسماء) | المدرسة (مكان فاضي) | المعلم (مكان فاضي) | التاريخ (مكان فاضي).',
    '## الفهرس',
    'قائمة الأقسام بأرقامها زي ما هيظهر في البحث (بدون أرقام صفحات، هتتحسب آلياً).',
    '## خطة الأقسام',
    'لكل قسم:',
    'استخدم ٣ علامات مربع (###) قبل عنوان كل قسم بالظبط، زي: ### القسم ١: المقدمة',
    '- المحتوى المطلوب: سطرين بالظبط.',
    '- الأسئلة اللي لازم تتجاوب: من ٣ لـ٥ أسئلة إرشادية.',
    '- مصادره: أرقام المصادر المناسبة زي [1] [3].',
    '## أسئلة المناقشة',
    'لكل عضو في الفريق، حسب دوره (باحث / كاتب / مراجع ومصادر / عارض): ٣ أسئلة متوقعة + سطر عن إزاي يستعد.',
    'قواعد صارمة:',
    '- أي رقم أو تاريخ أو إحصائية جنبها رقم مصدرها [n].',
    '- لو معلومة مش في المصادر: اكتب «محتاج مصدر» واقترح يدور فين، ومتقولهاش كحقيقة.',
    '- ممنوع أي فقرة جاهزة من نص البحث. إطار وأسئلة ومصادر بس.'
  ].join('\n');
  const r = await solveRaw({ system: SYS, user: user, maxTokens: 1900 });
  return r.text;
}

/* sources are built from search endpoints on real, stable sites: a search URL is
   always a working link, while a model-invented deep link is often dead */
function sources(subject, question) {
  const q = clean(question, 160) || clean(subject, 60);
  const e = encodeURIComponent(q);
  const ar = encodeURIComponent(clean(subject, 40));
  return [
    { t: 'موسوعة بريتانيكا — بحث عن "' + q + '"', u: 'https://www.britannica.com/search?query=' + e },
    { t: 'ويكيبيديا العربية — بحث', u: 'https://ar.wikipedia.org/w/index.php?search=' + e },
    { t: 'Google Scholar — أبحاث محكّمة', u: 'https://scholar.google.com/scholar?q=' + e },
    { t: 'دار المنظومة — رسائل وأبحاث عربية', u: 'https://search.mandumah.com/Search/Results?lookfor=' + e },
    { t: 'كتب Google — كتب كاملة', u: 'https://www.google.com/search?tbm=bks&q=' + e },
    { t: 'موقع الوزارة — قرارات ومستندات', u: 'https://moe.gov.eg/' },
    { t: 'بنك أسئلة البكالوريا (نفس مصدر مراجعاتك)', u: 'https://elbakalorya.com/?s=' + ar }
  ];
}

function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/* the short label a printed page shows instead of a long encoded search url */
function hostOf(u) {
  const m = String(u || '').match(/^https?:\/\/([^\/?#]+)/i);
  return m ? m[1].replace(/^www\./i, '') : String(u || '');
}

/* the model repeats the cover data and the index inside the body; the printed
   document already has both as their own pages, so drop the repeats */
function dropSections(planText, names) {
  const drop = (names || []).map(function (n) { return String(n).trim(); });
  const out = [];
  let skipLevel = 0;
  String(planText || '').split('\n').forEach(function (line) {
    const m = line.trim().match(/^(#{1,6})\s*(.*)$/);
    if (!m) { if (!skipLevel) out.push(line); return; }
    const lvl = m[1].length;
    const name = m[2].trim().replace(/[:：]\s*$/, '');
    if (skipLevel && lvl <= skipLevel) skipLevel = 0;
    if (!skipLevel && drop.indexOf(name) >= 0) { skipLevel = lvl; return; }
    if (!skipLevel) out.push(line);
  });
  return out.join('\n');
}

/* a printable page the student can open in Word or print to PDF */
function exportHtml(o) {
  const src = (o.sources || []).map(function (s, i) {
    return '<li value="' + (i + 1) + '"><a href="' + esc(s.u) + '">' + esc(s.t) + '</a><br><span class="u">[' + (i + 1) + '] ' + esc(s.u) + '</span></li>';
  }).join('');
  const body = esc(o.planText || '').replace(/\n/g, '<br>');
  return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">'
    + '<title>خطة البحث — ' + esc(o.subject || '') + '</title><style>'
    + 'body{font-family:"Noto Naskh Arabic",Tahoma,serif;line-height:1.9;max-width:760px;margin:32px auto;padding:0 18px;color:#221f1b}'
    + 'h1{font-size:22px;margin:0 0 4px}h2{font-size:16px;margin:26px 0 8px;color:#0e4f4a;border-bottom:2px solid #c9a15c;padding-bottom:4px}'
    + '.meta{color:#5f574c;font-size:13px;margin:0 0 18px}'
    + '.plan{background:#fffdf8;border:1px solid #e8e1d4;border-radius:12px;padding:16px;font-size:14.5px}'
    + 'ol{padding:0 20px 0 0}li{margin:0 0 10px;font-size:14px}.u{color:#8b8375;font-size:11.5px;direction:ltr;display:inline-block}'
    + '.rule{margin-top:24px;background:#f6f1e6;border-right:4px solid #a8843f;padding:10px 12px;font-size:13px}'
    + '@media print{body{margin:0}}'
    + '</style></head><body>'
    + '<h1>خطة البحث — ' + esc(o.subject || '') + '</h1>'
    + '<p class="meta">سؤال البحث: ' + esc(o.question || '') + ' · تانية بكالوريا</p>'
    + '<h2>إطار العمل</h2><div class="plan">' + body + '</div>'
    + '<h2>المراجع (استخدم رقم المرجع جنب كل فقرة)</h2><ol>' + src + '</ol>'
    + '<p class="rule">' + RULE + ' واذكر إنك استخدمت مساعد ذكاء اصطناعي في التخطيط، مع ذكر المصادر اللي رجعت لها.</p>'
    + '</body></html>';
}


/* A4, RTL, page numbers, cover and index — prints to PDF in one click */
function exportDoc(o) {
  const src = (o.sources || []).map(function (s, i) {
    const n = i + 1;
    if (o.shortSources) return '<li value="' + n + '">' + esc(s.t) + '<br><span class="u">[' + n + '] ' + esc(hostOf(s.u)) + '</span></li>';
    return '<li value="' + n + '"><a href="' + esc(s.u) + '">' + esc(s.t) + '</a><br><span class="u">[' + n + '] ' + esc(s.u) + '</span></li>';
  }).join('');
  const body = esc(dropSections(o.planText, ['بيانات الغلاف', 'الفهرس'])).split('\n').map(function (line) {
    const t = line.trim();
    if (!t) return '<p class="sp"></p>';
    if (/^#{1,2}\s/.test(t)) return '<h2>' + esc(t.replace(/^#+\s*/, '')) + '</h2>';
    if (/^#{3,4}\s/.test(t)) return '<h3>' + esc(t.replace(/^#+\s*/, '')) + '</h3>';
    if (/^-\s/.test(t)) return '<p class="li">• ' + esc(t.replace(/^-\s*/, '')) + '</p>';
    return '<p>' + esc(t) + '</p>';
  }).join('');
  return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">'
    + '<title>بحث — ' + esc(o.subject || '') + '</title><style>'
    + '@page{size:A4;margin:20mm 18mm 22mm}'
    + '@page{@bottom-center{content:"صفحة " counter(page);font-size:11px;color:#777}}'
    + 'body{font-family:"Noto Naskh Arabic","Traditional Arabic",Tahoma,serif;line-height:1.95;color:#1d1b17;margin:0}'
    + '.cover{page-break-after:always;text-align:center;padding-top:55mm}'
    + '.cover .kicker{letter-spacing:.12em;font-size:12px;color:#8a6a2a}'
    + '.cover h1{font-size:30px;margin:14px 0 6px;line-height:1.4}'
    + '.cover .sub{color:#5f574c;font-size:14px;margin-bottom:34px}'
    + '.cover table{margin:0 auto;border-collapse:collapse;font-size:14px}'
    + '.cover td{padding:7px 14px;border-bottom:1px solid #e8e1d4;text-align:right}'
    + '.cover td:first-child{color:#8a6a2a;font-weight:700;white-space:nowrap}'
    + 'h2{font-size:19px;color:#0e4f4a;border-bottom:2px solid #c9a15c;padding-bottom:5px;margin:26px 0 12px;page-break-after:avoid}'
    + 'h3{font-size:16px;color:#221f1b;margin:18px 0 6px;page-break-after:avoid}'
    + 'p{margin:0 0 9px;font-size:14.5px}.li{margin:0 0 7px;padding-right:10px}'
    + '.sp{height:8px}'
    + 'ol{padding:0 22px 0 0}ol li{font-size:13.5px;margin-bottom:9px}'
    + '.u{color:#8b8375;font-size:11.5px;direction:ltr;display:inline-block}'
    + '.rule{background:#f6f1e6;border-right:4px solid #a8843f;padding:10px 12px;font-size:13px;margin-top:22px}'
    + '.index{page-break-after:always}.index ol{font-size:15px;line-height:2.1}'
    + '</style></head><body>'
    + '<div class="cover"><div class="kicker">جمهورية مصر العربية · نظام البكالوريا المصرية · تانية بكالوريا</div>'
    + '<h1>' + esc(o.title || o.question || '') + '</h1>'
    + '<div class="sub">' + esc(o.subject || '') + '</div>'
    + '<table>'
    + '<tr><td>الفريق</td><td>………………………………………………………………</td></tr>'
    + '<tr><td>المدرسة</td><td>………………………………………………………………</td></tr>'
    + '<tr><td>المعلم</td><td>………………………………………………………………</td></tr>'
    + '<tr><td>التاريخ</td><td>………………………………………………………………</td></tr>'
    + '</table></div>'
    + '<div class="index"><h2>الفهرس</h2>' + buildIndex(o.planText) + '</div>'
    + body
    + '<h2>المراجع (رقم المرجع جنب كل فقرة)</h2><ol>' + src + '</ol>'
    + '<p class="rule">' + RULE + ' واذكر إنك استخدمت مساعد ذكاء اصطناعي في التخطيط، مع ذكر المصادر اللي رجعت لها.</p>'
    + '</body></html>';
}

function buildIndex(planText) {
  const FIXED = ['بيانات الغلاف', 'الفهرس', 'خطة الأقسام', 'أسئلة المناقشة'];
  const heads = String(planText || '').split('\n').map(function (l) { return l.trim(); })
    .filter(function (l) { return /^#{2,4}\s/.test(l); })
    .map(function (l) { return l.replace(/^#+\s*/, '').trim(); })
    .filter(function (h) { return h && FIXED.indexOf(h) < 0 && !/^عضو\s/.test(h) && !/أسئلة المناقشة/.test(h); });
  if (!heads.length) return '<p>—</p>';
  return '<ol>' + heads.map(function (h) { return '<li>' + esc(h) + '</li>'; }).join('') + '</ol>';
}

module.exports = { SUBJECTS, RULE, plan, outline, questions, review, sources, exportHtml, exportDoc, buildIndex, dropSections };
