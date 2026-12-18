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
  const names = (team && team.names) ? team.names : (Array.isArray(team) ? team : []);
  const members = names.length ? names.join(' · ') : '٤ أعضاء (اكتب أسماءهم في الغلاف)';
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
    'عدد الأقسام: من ٩ لـ١٢ قسم بالظبط (مقدمة + أقسام رئيسية + خاتمة). كل قسم بياخد صفحة كاملة في الملف، فخليه قسم حقيقي مش سطر.',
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
  const r = await solveRaw({ system: SYS, user: user, maxTokens: 2600 });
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


/* ------------------------------------------------------------------
   The file the student prints: 15-20 A4 pages, one page per section.
   Cover, index, method, session timeline, one page per section (what to
   write, the questions to answer, the sources with links, ruled space to
   write on, and a done checklist), the defence questions, the final check
   and the source list. It is a worksheet, never a finished essay.
   ------------------------------------------------------------------ */

/* "أحمد، سارة / المدرسة: ... / المعلم: ... / التاريخ: ..." -> a team block */
function parseTeam(text) {
  const out = { names: [], school: '', teacher: '', date: '' };
  String(text || '').split(/\n|،|,/).forEach(function (part) {
    const t = part.trim();
    if (!t) return;
    let m = t.match(/^(?:المدرسة|المدرسه|مدرسه|مدرسة)\s*[:：-]\s*(.+)$/);
    if (m) { out.school = m[1].trim(); return; }
    m = t.match(/^(?:المعلم|المعلمه|المعلمة|الأستاذ|الاستاذ|استاذ)\s*[:：-]\s*(.+)$/);
    if (m) { out.teacher = m[1].trim(); return; }
    m = t.match(/^(?:التاريخ|تاريخ)\s*[:：-]\s*(.+)$/);
    if (m) { out.date = m[1].trim(); return; }
    out.names.push(t.replace(/^\d+\s*[.)-]\s*/, '').trim());
  });
  out.names = out.names.filter(Boolean).slice(0, 5);
  return out;
}

const ROLES = ['باحث', 'كاتب', 'مراجع ومصادر', 'عارض', 'عضو فريق'];

function teamInfo(team) {
  const t = team || {};
  const names = (t.names || []).filter(Boolean).slice(0, 5);
  const roles = (t.roles || []).filter(Boolean);
  const rows = [];
  for (let i = 0; i < 5; i++) rows.push({ n: i + 1, name: names[i] || '', role: roles[i] || ROLES[i] });
  return { rows: rows, school: t.school || '', teacher: t.teacher || '', date: t.date || '' };
}

/* the plan text is markdown-ish; pull the sections out of it */
function splitSections(planText) {
  const out = [];
  let inPlan = false;
  let cur = null;
  String(planText || '').split('\n').forEach(function (raw) {
    const line = raw.trim();
    const h = line.match(/^(#{2,4})\s*(.*)$/);
    if (h) {
      const lvl = h[1].length;
      const name = h[2].trim();
      if (/^خطة الأقسام/.test(name)) { inPlan = true; cur = null; return; }
      if (lvl <= 2) { inPlan = false; cur = null; return; }
      if (inPlan && lvl >= 3) {
        cur = { title: name.replace(/[:：]\s*$/, ''), need: '', questions: [], refs: [], inQ: false };
        out.push(cur);
      }
      return;
    }
    if (!inPlan || !cur) return;
    const t = line.replace(/^[-•*]\s*/, '').trim();
    if (!t) return;
    if (/^(المحتوى المطلوب|المطلوب)\s*[:：]/.test(t)) {
      cur.inQ = false;
      cur.need = t.replace(/^[^:：]*[:：]\s*/, '');
      return;
    }
    if (/^(الأسئلة|أسئلة)/.test(t)) { cur.inQ = true; return; }
    if (/^(مصادره|المصادر)\s*[:：]?/.test(t)) {
      cur.inQ = false;
      cur.refs = (t.match(/\[(\d+)\]/g) || []).map(function (x) { return Number(x.replace(/\D/g, '')); });
      return;
    }
    const q = t.match(/^(\d+)\s*[.)\-]\s*(.+)$/);
    if (q) { cur.questions.push(q[2].trim()); return; }
    // a question can also arrive as a plain bullet under «الأسئلة»
    if (cur.inQ && cur.questions.length < 8) { cur.questions.push(t); return; }
    if (!cur.need) cur.need = t;
    else if (cur.need.length < 260 && !cur.inQ) cur.need = (cur.need + ' ' + t).slice(0, 400);
  });
  return out;
}

/* the member-by-member defence questions, kept as their own page */
function splitDefence(planText) {
  const out = [];
  let on = false;
  let cur = null;
  String(planText || '').split('\n').forEach(function (raw) {
    const line = raw.trim();
    const h = line.match(/^(#{2,4})\s*(.*)$/);
    if (h) {
      const lvl = h[1].length;
      const name = h[2].trim();
      if (/^أسئلة المناقشة/.test(name)) { on = true; cur = null; return; }
      if (lvl <= 2) { on = false; cur = null; return; }
      if (on && lvl >= 3) { cur = { title: name, lines: [] }; out.push(cur); }
      return;
    }
    if (!on || !cur) return;
    const t = line.replace(/^[-•*]\s*/, '').trim();
    if (!t) return;
    if (/^الأسئلة|^أسئلة/.test(t)) return;
    cur.lines.push(t);
  });
  return out;
}

function ruledLines(n) {
  let out = '';
  for (let i = 0; i < n; i++) out += '<div class="ln"></div>';
  return '<div class="lines">' + out + '</div>';
}

function refsLine(refs, sources) {
  const picks = (refs || []).map(function (n) { return (sources || [])[n - 1]; }).filter(Boolean);
  if (!picks.length) return '<p class="muted">مصادر القسم: اختار من صفحة المصادر اللي في آخر الملف، وسجّل رقمها هنا.</p>';
  return '<ul class="refs">' + picks.map(function (x, i) {
    return '<li>[' + (refs[i] || '') + '] ' + esc(x.t) + ' <span class="u">' + esc(hostOf(x.u)) + '</span></li>';
  }).join('') + '</ul>';
}

const METHOD_STEPS = [
  ['١. اختار سؤالك وحدوده', 'اكتب سؤال البحث في سطر واحد، وحدد إيه اللي داخل فيه وإيه اللي برّه. السؤال العام بيرجّع بحث عام.'],
  ['٢. اجمع مصادرك الأول', 'قبل ما تكتب أي سطر: ٤–٦ مصادر على الأقل، واحد منها مصدر رسمي أو أكاديمي. سجّل كل مصدر (اسم الموقع/الكتاب + اللينك) في صفحة المصادر.'],
  ['٣. اقرأ وسجّل', 'مع كل مصدر: اكتب ٣ نقاط بكلامك إنت + رقم الصفحة أو اللينك. متنسخش جملة زي ما هي.'],
  ['٤. اكتب كل قسم بسؤال', 'جاوب أسئلة القسم الأول في المساحة المسطّرة، وبعدها حوّل إجاباتك لفقرات. كل فقرة فيها فكرة واحدة ومصدرها جنبها [n].'],
  ['٥. راجع قبل التسليم', 'اقرأ بصوت عالي، شيل أي جملة مش فاهمها، وتأكد إن كل رقم أو تاريخ جنبه مصدره.'],
  ['٦. الذكاء الاصطناعي', 'مسموح للفهم والتلخيص وترتيب الأفكار، بشرط التحقق من المعلومة وتوثيق المصدر والإشارة إنك استخدمته. ممنوع نسخ نص جاهز.']
];

const SESSIONS = [
  ['٢٢ ديسمبر', 'سؤال البحث + المصادر الأولية'],
  ['١١ يناير', 'القسم ١ و٢ مكتوبين بمسودة أولى'],
  ['١٠ فبراير', 'القسم ٣ و٤ + توثيق المصادر'],
  ['٢٢ فبراير', 'باقي الأقسام + الخاتمة'],
  ['١٦ مارس', 'المراجعة النهائية والتنسيق'],
  ['٢٩ مارس ٢٠٢٧', 'العرض النهائي والمناقشة']
];

const FINAL_CHECKS = [
  'الغلاف فيه كل البيانات',
  'الفهرس مطابق للأقسام',
  'كل قسم فيه مصادره',
  'كل رقم أو تاريخ جنبه [n]',
  'مفيش جملة منسوخة',
  'المصادر مكتوبة بشكل موحّد',
  'الخاتمة فيها إجابة سؤال البحث',
  'قرأت الملف كامل قبل التسليم'
];

function exportDoc(o) {
  const short = !!o.shortSources;
  const sources = o.sources || [];
  const sections = splitSections(o.planText);
  const defence = splitDefence(o.planText);

  const srcItem = function (x, i) {
    const n = i + 1;
    if (short) return '<li value="' + n + '">' + esc(x.t) + '<br><span class="u">[' + n + '] ' + esc(hostOf(x.u)) + '</span></li>';
    return '<li value="' + n + '"><a href="' + esc(x.u) + '">' + esc(x.t) + '</a><br><span class="u">[' + n + '] ' + esc(x.u) + '</span></li>';
  };

  const team = teamInfo(o.team);
  const slot = function (v) { return v ? esc(v) : '……………………………………………………'; };
  const cover = '<div class="cover"><div class="kicker">جمهورية مصر العربية · نظام البكالوريا المصرية · تانية بكالوريا</div>'
    + '<h1>' + esc(o.title || o.question || '') + '</h1>'
    + '<div class="sub">' + esc(o.subject || '') + '</div>'
    + '<table>'
    + '<tr><td>عنوان البحث</td><td>' + slot(o.title || o.question || '') + '</td></tr>'
    + '<tr><td>المادة</td><td>' + slot(o.subject || '') + '</td></tr>'
    + team.rows.map(function (r) {
      return '<tr><td>الطالب ' + ['١', '٢', '٣', '٤', '٥'][r.n - 1] + '</td><td>' + slot(r.name) + '</td></tr>';
    }).join('')
    + '<tr><td>المدرسة</td><td>' + slot(team.school) + '</td></tr>'
    + '<tr><td>المعلم</td><td>' + slot(team.teacher) + '</td></tr>'
    + '<tr><td>التاريخ</td><td>' + slot(team.date) + '</td></tr>'
    + '</table>'
    + '<p class="cover-note">ملف عمل: خطة وأسئلة ومصادر ومساحة للكتابة. النص النهائي بيكتبه الطالب بنفسه.</p></div>';

  const teamPage = '<div class="page"><h2>بيانات الفريق</h2>'
    + '<table class="tm"><tr><th>#</th><th>الاسم</th><th>الدور</th><th>التوقيع</th></tr>'
    + team.rows.map(function (r) {
      return '<tr><td class="box">' + ['١', '٢', '٣', '٤', '٥'][r.n - 1] + '</td><td>' + (r.name ? esc(r.name) : '') + '</td><td>' + esc(r.role) + '</td><td></td></tr>';
    }).join('')
    + '</table>'
    + '<h3>توزيع الشغل</h3>'
    + '<p class="muted">باحث: يجمع المصادر ويقرأ. كاتب: يحوّل الإجابات لفقرات بأسلوبه. مراجع ومصادر: يتأكد إن كل معلومة ليها مصدر ويكتب المراجع. عارض: يجهّز العرض ويتدرب على المناقشة.</p>'
    + '<h3>ملاحظات الفريق</h3>' + ruledLines(8)
    + '<p class="rule">المناقشة فردية: كل عضو بيتسأل عن الجزء اللي اشتغل عليه.</p></div>';

  const index = '<div class="page"><h2>الفهرس</h2><ol class="idx">'
    + '<li>بيانات الفريق</li>'
    + '<li>منهجية البحث</li>'
    + '<li>الجدول الزمني للجلسات</li>'
    + sections.map(function (s2) { return '<li>' + esc(s2.title) + '</li>'; }).join('')
    + (defence.length ? '<li>أسئلة المناقشة</li>' : '')
    + '<li>المراجعة النهائية</li>'
    + '<li>المصادر</li>'
    + '</ol></div>';

  const method = '<div class="page"><h2>منهجية البحث</h2>'
    + METHOD_STEPS.map(function (m) { return '<div class="meth"><b>' + esc(m[0]) + '</b><p>' + esc(m[1]) + '</p></div>'; }).join('')
    + '<h3>شكل كتابة المصدر</h3>'
    + '<div class="cite"><p><b>كتاب:</b> اسم المؤلف، سنة النشر، عنوان الكتاب، دار النشر، الصفحة.</p>'
    + '<p><b>موقع:</b> اسم الموقع، عنوان الصفحة، اللينك، تاريخ الزيارة.</p>'
    + '<p><b>مثال:</b> وزارة التربية والتعليم، قرارات البكالوريا، moe.gov.eg، زُرت الموقع في ١٢/٢٠٢٦.</p></div>'
    + '<p class="rule">' + RULE + '</p></div>';

  const timeline = '<div class="page"><h2>الجدول الزمني للجلسات</h2>'
    + '<table class="tl"><tr><th>الجلسة</th><th>اللي لازم يخلص قبلها</th><th>عملته؟</th></tr>'
    + SESSIONS.map(function (r) { return '<tr><td>' + esc(r[0]) + '</td><td>' + esc(r[1]) + '</td><td class="box">☐</td></tr>'; }).join('')
    + '</table>'
    + '<h3>خطة الشغل بين الجلسات</h3>' + ruledLines(13) + '</div>';

  const sectionPages = sections.map(function (s2, i) {
    const qs = s2.questions.length
      ? '<ol class="qs">' + s2.questions.map(function (q) { return '<li>' + esc(q) + '</li>'; }).join('') + '</ol>'
      : '<p class="muted">الأسئلة: اكتب هنا الأسئلة اللي هتجاوب عليها في القسم ده.</p>';
    return '<div class="page sec">'
      + '<div class="sechead"><span class="num">' + (i + 1) + '</span><h2>' + esc(s2.title) + '</h2></div>'
      + '<h3>المطلوب في القسم</h3><p>' + esc(s2.need || 'اكتب في سطرين إيه اللي القسم ده لازم يغطيه.') + '</p>'
      + '<h3>أسئلة تتجاوب في القسم</h3>' + qs
      + '<h3>مصادره</h3>' + refsLine(s2.refs, sources)
      + '<h3>مساحة الكتابة</h3>' + ruledLines(15)
      + '<div class="chk"><b>خلصت القسم؟</b> ☐ جاوبت كل الأسئلة &nbsp; ☐ كل فقرة ليها مصدر &nbsp; ☐ الكلام بأسلوبي &nbsp; ☐ راجعته بصوت عالي</div>'
      + '</div>';
  }).join('');

  const defencePage = defence.length
    ? '<div class="page"><h2>أسئلة المناقشة</h2>'
      + defence.map(function (m) {
        return '<h3>' + esc(m.title) + '</h3><ul class="qs2">' + m.lines.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul>';
      }).join('')
      + '<p class="rule">المناقشة فردية: كل عضو بيتسأل عن الجزء اللي اشتغل عليه.</p></div>'
    : '';

  const finalCheck = '<div class="page"><h2>المراجعة النهائية قبل التسليم</h2>'
    + FINAL_CHECKS.map(function (t) { return '<p class="ck">☐ ' + esc(t) + '</p>'; }).join('')
    + '<h3>ملاحظات قبل التسليم</h3>' + ruledLines(13) + '</div>';

  const sourcesPage = '<div class="page"><h2>المصادر</h2>'
    + '<p class="muted">سجّل كل مصدر استخدمته فعلًا. اللي تحت دي نقطة بداية للبحث — راجعها واختار منها.</p>'
    + '<ol class="srcs">' + sources.map(srcItem).join('') + '</ol>'
    + '<h3>مصادرك الإضافية</h3>' + ruledLines(8)
    + '<p class="rule">' + RULE + ' واذكر إنك استخدمت مساعد ذكاء اصطناعي في التخطيط، مع ذكر المصادر اللي رجعت لها.</p></div>';

  return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">'
    + '<title>بحث — ' + esc(o.subject || '') + '</title><style>'
    + '@page{size:A4;margin:16mm 15mm 18mm}'
    + 'body{font-family:"Noto Naskh Arabic","Traditional Arabic",Tahoma,serif;line-height:1.75;color:#1d1b17;margin:0;font-size:13px}'
    + '.page{page-break-after:always}'
    + '.cover{page-break-after:always;text-align:center;padding-top:50mm}'
    + '.cover .kicker{letter-spacing:.12em;font-size:12px;color:#8a6a2a}'
    + '.cover h1{font-size:28px;margin:14px 0 6px;line-height:1.4}'
    + '.cover .sub{color:#5f574c;font-size:14px;margin-bottom:30px}'
    + '.cover table{margin:0 auto;border-collapse:collapse;font-size:14px}'
    + '.cover td{padding:6px 14px;border-bottom:1px solid #e8e1d4;text-align:right}'
    + '.cover td:first-child{color:#8a6a2a;font-weight:700;white-space:nowrap}'
    + '.cover-note{margin-top:26px;color:#6b6355;font-size:12px}'
    + 'h2{font-size:19px;color:#0e4f4a;border-bottom:2px solid #c9a15c;padding-bottom:4px;margin:0 0 12px}'
    + 'h3{font-size:13.5px;color:#221f1b;margin:13px 0 5px}'
    + 'p{margin:0 0 6px}'
    + '.idx{font-size:14px;line-height:1.9;padding:0 20px 0 0}'
    + '.meth{background:#fffdf8;border:1px solid #ece5d8;border-radius:8px;padding:7px 10px;margin-bottom:7px}'
    + '.meth p{font-size:12.5px;color:#4a443a;margin:2px 0 0}'
    + '.tm{width:100%;border-collapse:collapse;font-size:13px;margin-bottom:10px}'
    + '.tm th,.tm td{border:1px solid #e2dbcd;padding:9px 10px;text-align:right}'
    + '.tm th{background:#f6f1e6;color:#6b5628}'
    + '.tm td.box{text-align:center;width:44px;color:#8a6a2a;font-weight:700}'
    + '.cover td{padding:5px 12px}'
    + '.tl{width:100%;border-collapse:collapse;font-size:12.5px;margin-bottom:8px}'
    + '.tl th,.tl td{border:1px solid #e2dbcd;padding:6px 8px;text-align:right}'
    + '.tl th{background:#f6f1e6;color:#6b5628}'
    + '.tl td.box{text-align:center;width:60px}'
    + '.sechead{display:flex;align-items:center;gap:8px;margin-bottom:6px}'
    + '.sechead .num{background:#0e4f4a;color:#fff;border-radius:50%;width:22px;height:22px;display:inline-flex;align-items:center;justify-content:center;font-size:12px}'
    + '.sechead h2{border:0;margin:0;padding:0;flex:1;font-size:17px}'
    + '.qs,.qs2{padding:0 18px 0 0;margin:0}.qs li,.qs2 li{font-size:12.5px;margin-bottom:3px}'
    + '.refs{padding:0 18px 0 0;margin:0;list-style:none}.refs li{font-size:12px;color:#4a443a;margin-bottom:2px}'
    + '.u{color:#8b8375;font-size:10.5px;direction:ltr;display:inline-block}'
    + '.muted{color:#8b8375;font-size:11.5px}'
    + '.lines{margin-top:4px}'
    + '.ln{height:7mm;border-bottom:1px dotted #c9c1b1}'
    + '.chk{margin-top:9px;background:#eef5f1;border-right:4px solid #0e4f4a;border-radius:8px;padding:7px 10px;font-size:11.5px}'
    + '.ck{font-size:12.5px;margin:0 0 4px}'
    + '.srcs{padding:0 18px 0 0}.srcs li{font-size:12px;margin-bottom:5px}'
    + '.cite{background:#fffdf8;border:1px solid #ece5d8;border-radius:8px;padding:7px 10px;font-size:12px;color:#4a443a}'
    + '.cite p{margin:0 0 4px}'
    + '.rule{margin-top:14px;background:#f6f1e6;border-right:4px solid #a8843f;padding:8px 10px;font-size:11.5px}'
    + '</style></head><body>'
    + cover + teamPage + index + method + timeline + sectionPages + defencePage + finalCheck + sourcesPage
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

module.exports = { SUBJECTS, RULE, ROLES, plan, outline, questions, review, sources, exportHtml, exportDoc, buildIndex, dropSections, splitSections, splitDefence, parseTeam, teamInfo };
