// The bits both bots share for «ورقة حل»: the intro, the buttons, the sheet and
// the PDF. One place, so the two bots cannot drift apart.
'use strict';

const solver = require('./solver');
const doc = require('./solution_doc');

const INTRO = [
  '<b>ورقة حل</b>',
  'ابعت السؤال نص أو صورة (مسألة أو ورقة امتحان)، وأنا أرجّعلك: السؤال، الفكرة، خطوات كل واحدة بسببها، الإجابة النهائية، وخد بالك.',
  '',
  'مفيش مصدر وهمي: لو مفيش مصدر حقيقي، مش هتلاقي قسم مصدر خالص.',
  'الورقة دي للشرح والتدريب — مش واجب بيتسلّم.'
].join('\n');

function kb() {
  return { inline_keyboard: [
    [{ text: '📄 PDF', callback_data: 'spdf' }, { text: '🔁 سؤال تاني', callback_data: 'snew' }]
  ] };
}

async function make(question, subject, image) {
  return solver.sheet(question, subject, image || null);
}

async function pdf(sheet, subject) {
  const pdfmod = require('./pdf');
  if (!pdfmod.available()) return null;
  return pdfmod.htmlToPdf(doc.solutionDoc(sheet, { subject: subject || '' }));
}

function text(sheet) {
  return solver.toText(sheet);
}

module.exports = { INTRO, kb, make, pdf, text };
