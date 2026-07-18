import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const generated = path.join(root, 'assets', 'js', 'questions.js');
const { BIOLOGY_CHAPTER_01: data } = await import(`${pathToFileURL(generated).href}?v=${Date.now()}`);
const failures = [];
const questions = data.questions || [];
const lessons = data.lessons || [];

const drawingCue = q => {
  const source = `${q.sourceQuestionRaw || ''} ${q.question || ''} ${q.modelAnswer || ''}`;
  return source.includes('نوع السؤال: رسم') || source.includes('رسم وزاري') || /(^|\s)س\/\s*ارسم/.test(q.sourceQuestionRaw || '') || /(?:وضح|وضّح).*مخطط/.test(q.question || '');
};

if (!Array.isArray(lessons) || !lessons.length) failures.push('lessons list missing');
if (new Set(lessons).size !== lessons.length) failures.push('duplicate lesson titles');
if (questions.length !== 444) failures.push(`expected 444 questions, got ${questions.length}`);

const ids = new Set();
const lessonCounts = Object.fromEntries(lessons.map(lesson => [lesson, 0]));
const allowedTypes = new Set(['written', 'fill', 'mcq', 'comparison', 'drawing']);
const typeCounts = {};

questions.forEach((q, index) => {
  const expected = index + 1;
  typeCounts[q.questionType] = (typeCounts[q.questionType] || 0) + 1;

  if (!q.id || ids.has(q.id)) failures.push(`question ${expected}: missing/duplicate id`);
  ids.add(q.id);
  if (q.number !== expected) failures.push(`question ${expected}: invalid number ${q.number}`);
  if (!lessons.includes(q.lessonTitle)) failures.push(`question ${expected}: lesson not listed: ${q.lessonTitle}`);
  else lessonCounts[q.lessonTitle] += 1;
  if (!allowedTypes.has(q.questionType)) failures.push(`question ${expected}: unsupported type ${q.questionType}`);

  for (const field of ['lessonTitle', 'question', 'modelAnswer', 'questionType']) {
    if (!String(q[field] ?? '').trim()) failures.push(`question ${expected}: ${field} empty`);
  }

  const serialized = JSON.stringify(q);
  for (const token of ['undefined', '[object Object]', 'NaN']) {
    if (serialized.includes(token)) failures.push(`question ${expected}: contains ${token}`);
  }

  if (!Array.isArray(q.referenceLabels)) failures.push(`question ${expected}: referenceLabels not array`);
  if ((q.referenceLabels || []).some(label => /(?:19|20)\d{2}/.test(label))) failures.push(`question ${expected}: date leaked into referenceLabels`);
  if (!Array.isArray(q.examSessions)) failures.push(`question ${expected}: examSessions not array`);
  for (const session of q.examSessions || []) {
    if (!session || typeof session !== 'object') failures.push(`question ${expected}: malformed exam session`);
    if (session.date && !/^(?:\d{1,2}\/\d{4}|\d{4}\/[^\s]+)$/.test(session.date)) failures.push(`question ${expected}: invalid exam date ${session.date}`);
    if (session.note && /^(?:\d{1,2}\/\d{4}|\d{4}\/)/.test(session.note)) failures.push(`question ${expected}: date leaked into exam note`);
  }

  if (drawingCue(q) && q.questionType !== 'drawing') failures.push(`question ${expected}: drawing/diagram cue misclassified as ${q.questionType}`);
  if (!Number.isInteger(q.pagePdf) || !Number.isInteger(q.pagePrinted)) failures.push(`question ${expected}: invalid page`);

  if (q.questionType === 'fill') {
    if (!Array.isArray(q.blanks) || !q.blanks.length) failures.push(`question ${expected}: fill without blanks`);
    if (!String(q.fillTemplate || '').trim()) failures.push(`question ${expected}: fillTemplate empty`);
    const tokens = [...String(q.fillTemplate || '').matchAll(/\{\{(\d+)\}\}/g)].map(match => Number(match[1]));
    if (tokens.length !== q.blanks.length) failures.push(`question ${expected}: fill token count mismatch`);
    if (tokens.some((value, i) => value !== i)) failures.push(`question ${expected}: fill token order mismatch`);
    if (/_{3,}|\.{3,}/.test(q.fillTemplate)) failures.push(`question ${expected}: raw placeholder left in fillTemplate`);
  }

  if (q.questionType === 'mcq') {
    if (!Array.isArray(q.options) || q.options.length < 2) failures.push(`question ${expected}: invalid options`);
    if (!Number.isInteger(q.correctAnswerIndex) || q.correctAnswerIndex < 0 || q.correctAnswerIndex >= q.options.length) failures.push(`question ${expected}: invalid correctAnswerIndex`);
  }

  if (q.questionType === 'comparison') {
    const table = q.comparisonTable;
    if (!table || !Array.isArray(table.headers) || table.headers.length < 2 || !Array.isArray(table.rows) || !table.rows.length) failures.push(`question ${expected}: invalid comparison table`);
    else if (table.rows.some(row => !Array.isArray(row) || row.length !== table.headers.length)) failures.push(`question ${expected}: comparison row width mismatch`);
  }
});

for (const [lesson, count] of Object.entries(lessonCounts)) {
  if (count === 0) failures.push(`lesson without questions: ${lesson}`);
}

const expectedTypeCounts = { written: 315, mcq: 21, fill: 64, drawing: 17, comparison: 27 };
for (const [type, count] of Object.entries(expectedTypeCounts)) {
  if (typeCounts[type] !== count) failures.push(`expected ${count} ${type} questions, got ${typeCounts[type] || 0}`);
}

const appPath = path.join(root, 'assets', 'js', 'app.js');
const cssPath = path.join(root, 'assets', 'css', 'style.css');
const indexPath = path.join(root, 'index.html');
const appCode = fs.readFileSync(appPath, 'utf8');
const cssCode = fs.readFileSync(cssPath, 'utf8');
const indexCode = fs.readFileSync(indexPath, 'utf8');

const requiredAppTokens = [
  'data-open-lesson',
  'lessons-grid',
  "state.lesson=lesson",
  'العودة إلى قائمة الدروس',
  'examSessions',
  'املأ الفراغات الآتية بما يناسبها:',
  'Object.values(saved).some',
  'راجع الرسم أو المخطط مع التأشيرات في كتابك المنهجي.',
  'searchTimer'
];
for (const token of requiredAppTokens) if (!appCode.includes(token)) failures.push(`app missing token: ${token}`);
for (const forbidden of ['source-page-figure', 'assets/source-pages', 'تأكد من دقة الرسم والتأشيرات في كتابك المنهجي']) {
  if (appCode.includes(forbidden)) failures.push(`app contains forbidden drawing implementation: ${forbidden}`);
}
if (/\beval\s*\(|new Function\s*\(/.test(appCode)) failures.push('unsafe dynamic code execution found');
if (!cssCode.includes('font-family:"Cairo"') && !cssCode.includes('font-family: "Cairo"')) failures.push('Cairo is not the primary CSS font');
if (/Traditional Arabic/.test(cssCode)) failures.push('legacy Traditional Arabic font remains');
if (!indexCode.includes('fonts.googleapis.com/css2?family=Cairo')) failures.push('Cairo web font link missing');
if (!indexCode.includes("font-src 'self' https://fonts.gstatic.com")) failures.push('Cairo font CSP permission missing');
if (fs.existsSync(path.join(root, 'assets', 'source-pages'))) failures.push('source-page images directory must not be shipped');

const report = {
  status: failures.length ? 'FAIL' : 'PASS',
  total: questions.length,
  lessons: lessons.length,
  lessonCounts,
  typeCounts,
  checks: {
    numbering: '1-444',
    lessonPartition: true,
    cairo: true,
    drawingAnswerPolicy: 'text-only guidance after reveal',
    comparisonRevealPolicy: 'any non-empty editable cell',
    examMetadataSeparated: true,
    sourceImagesShipped: false
  },
  failures
};

fs.mkdirSync(path.join(root, 'verification'), { recursive: true });
fs.writeFileSync(path.join(root, 'verification', 'verification-report.json'), JSON.stringify(report, null, 2), 'utf8');
console.log(JSON.stringify(report, null, 2));
if (failures.length) process.exit(1);
