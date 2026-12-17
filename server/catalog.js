// «البحث» — the official topic catalogue (titles and questions only, from the
// Ministry topic list; no marketing text, no page copy).
'use strict';

const CATALOG = {
 "اللغة العربية": [
  {
   "code": "ARAB-01",
   "title": "التحول الرقمي والهوية",
   "q": "ما أثر تطبيق أساليب التحول الرقمي على تعزيز الهوية الثقافية واللغوية لدى طلاب المرحلة الثانوية في المدارس المصرية ؟"
  },
  {
   "code": "ARAB-02",
   "title": "الذكاء الاصطناعي واللغة",
   "q": "كيف تؤثر أدوات وتطبيقات الذكاء الاصطناعي التوليدي على مهارات التعبير والكتابة الإبداعية باللغة العربية لدى شباب الوطن ؟"
  },
  {
   "code": "ARAB-03",
   "title": "العامية والفصحى في الإعلانات",
   "q": "ما مدى تأثير استخدام اللغة الفصحى مقابل العامية في الإعلانات التجارية على سلوك المستهلك وزيادة القبول الاجتماعي لدى الشباب المصري؟"
  },
  {
   "code": "ARAB-04",
   "title": "الأدب وصورة المجتمع المصري",
   "q": "كيف يعكس الأدب الروائي والقصصي الحديث التحولات الاجتماعية والاقتصادية في المجتمع المصري لدى القراء في العصر الحديث ؟"
  },
  {
   "code": "ARAB-05",
   "title": "القراءة الناقدة",
   "q": "ما دور استراتيجيات القراءة الناقدة في تنمية التفكير التحليلي وتمييز الأخبار الزائفة لدى طلاب المرحلة الثانوية ؟"
  },
  {
   "code": "ARAB-06",
   "title": "الخطأ اللغوي والفكر العلمي",
   "q": "كيف يؤثر الشائع من الأخطاء اللغوية والنحوية على سلامة الصياغة والدقة المفاهيمية بالفكر العلمي على الشباب؟"
  },
  {
   "code": "ARAB-07",
   "title": "البلاغة والخطاب الإعلامي التفاعلي",
   "q": "كيف يؤثر استثمار الأساليب البلاغية والبيانية في الخطاب الإعلامي الرقمي على توجيه الرأي العام وبناء الوعي النقدي لدى طلاب المرحلة الثانوية؟"
  },
  {
   "code": "ARAB-08",
   "title": "الحوار والتناظر والتسامح",
   "q": "كيف تساهم ممارسة المناظرات والحوار المنهجي في ترسيخ قيم التسامح وتقبل الآخر لدى طلاب المرحلة الثانوية ؟"
  },
  {
   "code": "ARAB-09",
   "title": "صورة الوطن في الشعر والنثر",
   "q": "كيف أثرت التغيرات التاريخية والسياسية على تنوع وتطور أساليب تجسيد صورة الوطن في النصوص الشعرية والنثرية لدى الأدباء المصريين ؟"
  },
  {
   "code": "ARAB-10",
   "title": "رحلة البطل في الرواية",
   "q": "كيف تؤثر البنية الأسلوبية لنمط \"رحلة البطل\" على تشكيل الوعي والنضج الذاتي لشخصيات الرواية في الروايات العربية المعاصرة الموجهة للشباب العربي ؟"
  }
 ],
 "اللغة الإنجليزية": [
  {
   "code": "ENG1-01",
   "title": "History Told Through School Life",
   "q": "What would a school museum need to show to explain changes in Egyptian students' lives since their grandparents' generation?"
  },
  {
   "code": "ENG1-02",
   "title": "Food as a Historical Archive",
   "q": "What can the history of one familiar Egyptian dish change family life?"
  },
  {
   "code": "ENG1-03",
   "title": "A School Day That Supports Sleep",
   "q": "Which two realistic changes to a teenager's school-day routine could best protect time for sleep?"
  },
  {
   "code": "ENG1-04",
   "title": "A Calmer Examination Week",
   "q": "What changes to an examination-week plan would reduce pressure while preserving effective preparation?"
  },
  {
   "code": "ENG1-05",
   "title": "Movement Within a Crowded School",
   "q": "What practical design would allow students to include short movement breaks without disrupting lessons?"
  },
  {
   "code": "ENG1-06",
   "title": "The Reading Escape Room",
   "q": "Which puzzle sequence could encourage teenagers to read closely rather than guess answers?"
  },
  {
   "code": "ENG1-07",
   "title": "The Mini Arts Festival",
   "q": "How could a small school festival give equal visibility to five different creative interests?"
  },
  {
   "code": "ENG1-08",
   "title": "Choosing What to Share",
   "q": "What checking process should a student use before forwarding a claim that could affect another person's reputation?"
  },
  {
   "code": "ENG1-09",
   "title": "Where a School's Electricity Goes",
   "q": "Which three school electricity uses offer the most realistic opportunities for reducing avoidable consumption?"
  },
  {
   "code": "ENG1-10",
   "title": "Trees or Shade Structures",
   "q": "When would trees, shade structures or a combination offer the best response to a hot school courtyard?"
  },
  {
   "code": "ENG2-01",
   "title": "A Good Friend",
   "q": "How can we show what makes a good friend?"
  },
  {
   "code": "ENG2-02",
   "title": "Working Together",
   "q": "How can our class work well as a team?"
  },
  {
   "code": "ENG2-03",
   "title": "My Useful Town",
   "q": "Which places in our town are most useful to students?"
  },
  {
   "code": "ENG2-04",
   "title": "Find Your Way",
   "q": "How can we help a new student find places near school?"
  },
  {
   "code": "ENG2-05",
   "title": "My School-Day Routine",
   "q": "How can students make a good daily routine?"
  },
  {
   "code": "ENG2-06",
   "title": "Using the Internet Safely",
   "q": "How can teenagers use the internet in a safe way?"
  },
  {
   "code": "ENG2-07",
   "title": "A Healthy School Day",
   "q": "What can students do to have a healthier school day?"
  },
  {
   "code": "ENG2-08",
   "title": "A Festival Memory",
   "q": "How can we tell visitors about a celebration in Egypt?"
  },
  {
   "code": "ENG2-09",
   "title": "My Future Job",
   "q": "How can students tell others about their future jobs?"
  },
  {
   "code": "ENG2-10",
   "title": "Our Technology Idea",
   "q": "What simple technology idea can help students at school?"
  }
 ],
 "التاريخ": [
  {
   "code": "HIST-01",
   "title": "دور مصر في مساندة حركات التحرر العربية",
   "q": "إلى أي مدى كان دور مصر أقوى في مساندة الدول التالية (ليبيا – تونس – الجزائر – المغرب – اليمن) ؟"
  },
  {
   "code": "HIST-02",
   "title": "العدوان الثلاثي والمقاومة الشعبية والتوازنات الدولية",
   "q": "أي مما يلي كان العامل الأقوى في خروج العدوان الثلاثي من مصر: المقاومة الشعبية أم التوازنات الدولية؟"
  },
  {
   "code": "HIST-03",
   "title": "امتياز قناة السويس ومواقف بريطانيا وفرنسا الاستعمارية",
   "q": "إلى أي مدى كانت بريطانيا وفرنسا ستقوم بإعادة قناة السويس إلى مصر بعد انتهاء فترة امتياز قناة السويس 1968م بناءً على مواقفهم في البلاد التالية: الهند وغانا وكينيا والجزائر وفيتنام؟"
  },
  {
   "code": "HIST-04",
   "title": "أحمس الأول وحرب التحرير ضد الهكسوس",
   "q": "إلى أي مدى كان أحمس الأول هو صاحب الدور الرئيسي في طرد الهكسوس من مصر؟"
  },
  {
   "code": "HIST-05",
   "title": "دور مصر في مواجهة الخطر المغولي وعين جالوت",
   "q": "إلى أي مدى كان لمصر دور رئيسي في مواجهة المغول؟"
  },
  {
   "code": "HIST-06",
   "title": "التأثيرات الاجتماعية لثورة 1919م في المجتمع المصري",
   "q": "إلى أي مدى أثرت ثورة 1919م على النواحي الاجتماعية في المجتمع المصري؟"
  },
  {
   "code": "HIST-07",
   "title": "التأثيرات الاجتماعية لثورة 1952م في المجتمع المصري",
   "q": "إلى أي مدى أثرت ثورة 1952م على النواحي الاجتماعية في المجتمع المصري؟"
  },
  {
   "code": "HIST-08",
   "title": "الإرادة الشعبية ومواجهة الاحتلال البريطاني",
   "q": "إلى أي مدى كان للإرادة الشعبية دور في مواجهة الاحتلال البريطاني؟"
  },
  {
   "code": "HIST-09",
   "title": "تأثيرات الحرب العالمية الأولى على مصر",
   "q": "إلى أي مدى أثرت الحرب العالمية الأولى على مصر؟"
  },
  {
   "code": "HIST-10",
   "title": "تلاحم الشعب والجيش لاسترداد الأراضي المصرية (1967–1989م)",
   "q": "إلى أي مدى تلاحم الشعب والجيش لاسترداد الأراضي المصرية من عام 1967م وحتى 1989م؟"
  }
 ],
 "البرمجة والذكاء الاصطناعي": [
  {
   "code": "PROG-01",
   "title": "قانون مور وطاقة الخوادم: بين كفاءة المعالجات والطلب المتزايد على الحوسبة",
   "q": "ما أثر استمرار تصغير حجم معالجات الحواسيب (تطبيقاً لقانون مور) على خفض استهلاك الطاقة الكهربائية في أجهزة الخوادم Servers؟"
  },
  {
   "code": "PROG-02",
   "title": "الحوسبة الطرفية والمدن الذكية: نحو كفاءة أعلى في استهلاك الطاقة",
   "q": "إلى أي مدى تسهم الحوسبة الطرفية (Edge Computing) في تقليل استهلاك الطاقة في أنظمة المدن الذكية مقارنةً بالاعتماد الكلي على الحوسبة السحابية (Cloud Computing)؟"
  },
  {
   "code": "PROG-03",
   "title": "التسلسل الهيكلي لتقنيات الذكاء الاصطناعي (AI, ML, DL, GenAI)",
   "q": "إلى أي مدى يختلف دور المبرمج في كتابة القواعد صراحةً (البرمجة التقليدية) عن دوره في تدريب نموذج تعلم آلي عند حل المشكلة نفسها، مثل تصنيف رسائل البريد الإلكتروني المزعجة؟"
  },
  {
   "code": "PROG-04",
   "title": "المراجعة البشرية وأخطاء الذكاء الاصطناعي التوليدي: تقييم أثر التحقق من المعلومات في الأبحاث المدرسية",
   "q": "إلى أي مدى تقلل المراجعة البشرية (التحقق من المصادر والمعلومات) من الأخطاء (\"الهلوسة\") في المعلومات التي يولدها أداة ذكاء اصطناعي توليدي عند استخدامها في كتابة بحث مدرسي؟"
  },
  {
   "code": "PROG-05",
   "title": "تنوع البيانات والتحيز في الذكاء الاصطناعي التوليدي: تقييم أثره في المحتوى المولّد",
   "q": "إلى أي مدى يؤثر ضعف تنوع البيانات التي تتعلم منها أدوات الذكاء الاصطناعي التوليدي في ظهور التحيز في المحتوى الذي تولّده؟ ويُحصر النطاق عملياً في أداة توليدية واحدة ونوعين من التحيز (مثل التحيز لجنس معين في التوظيف، والتحيز الثقافي)."
  },
  {
   "code": "PROG-06",
   "title": "آليات التشفير والمصادقة وتأمين الاتصال عبر الإنترنت (HTTPS/TLS)",
   "q": "إلى أي مدى ترتبط ثقة طلاب المرحلة الثانوية عند إدخال بياناتهم الشخصية في المواقع الإلكترونية بوجود مؤشرات التشفير المرئية (HTTPS وعلامة القفل)، وإلى أي مدى تعكس هذه المؤشرات أماناً حقيقياً؟"
  },
  {
   "code": "PROG-07",
   "title": "الصلاحيات الأقل وحماية الملفات المدرسية: تقييم أثر تقييد الوصول في الحد من الحذف الخطأ",
   "q": "إلى أي مدى يمكن أن يحد تطبيق مبدأ \"الصلاحيات الأقل\" (Least Privilege) من مخاطر الحذف الخطأ للملفات المدرسية المشتركة، مقارنةً بمنح جميع المستخدمين صلاحيات كاملة؟"
  },
  {
   "code": "PROG-08",
   "title": "عزل الجهاز المصاب وسرعة احتواء انتشار الفيروس في شبكة المدرسة",
   "q": "إلى أي مدى تؤثر سرعة عزل جهاز مصاب عن الشبكة في عدد الأجهزة الإضافية التي تصلها العدوى؟"
  },
  {
   "code": "PROG-09",
   "title": "الهيكلية ثلاثية الطبقات وآليات الاتصال في تطبيقات الويب",
   "q": "إلى أي مدى يحمي تشفير الاتصال (HTTPS) وفصل قاعدة البيانات في طبقة مستقلة البيانات الحساسة في تطبيق ويب ثلاثي الطبقات، وما الذي يحمي كل منهما منه؟"
  },
  {
   "code": "PROG-10",
   "title": "تصميم تجربة المستخدم (UX/UI)، تقنيات الواجهة الأمامية، والتحسين التكراري للمواقع",
   "q": "إلى أي مدى يساعد تطبيق دورة التحسين المستمر (PDCA) على تحسين رضا المستخدمين عن واجهة ويب بسيطة مبنية بـ HTML وCSS وJavaScript؟"
  }
 ]
};

function subjects() { return Object.keys(CATALOG); }
function topics(subject) { return CATALOG[subject] || []; }
function topic(subject, code) { return topics(subject).find(function (t) { return t.code === code; }) || null; }

module.exports = { CATALOG, subjects, topics, topic };
