// «أسئلة صعبة» — the hard-question bank.
// Shape of every item (the research batch lands here unchanged):
// { id, subject, lesson, difficulty, question, options[4], correct_index, explanation, source_name, source_url }
// Nothing is loaded from an external file: the batch is pasted into QUESTIONS below.
'use strict';

const QUESTIONS = [
  // ← الدفعة بتتحط هنا زي ما هي
];

function valid(q) {
  return q && typeof q.id !== 'undefined' && q.subject && q.question &&
    Array.isArray(q.options) && q.options.length === 4 &&
    Number.isInteger(q.correct_index) && q.correct_index >= 0 && q.correct_index < 4;
}

function load() {
  const ok = QUESTIONS.filter(valid);
  const bad = QUESTIONS.length - ok.length;
  console.log('[hardq] %d questions, %d rejected', ok.length, bad);
  return ok;
}

const ALL = load();

function subjects() {
  return [...new Set(ALL.map((q) => q.subject))];
}

function lessons(subject) {
  return [...new Set(ALL.filter((q) => q.subject === subject).map((q) => q.lesson))];
}

function pick(subject, lesson) {
  return ALL.filter((q) => q.subject === subject && q.lesson === lesson);
}

module.exports = { ALL, subjects, lessons, pick, valid };
