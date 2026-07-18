import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const appPath = path.join(root, 'assets', 'js', 'app.js');
const original = fs.readFileSync(appPath, 'utf8');
const failures = [];

async function renderCase(name, statePatch = {}, drawingsPatch = {}) {
  const appNode = {
    _html: '',
    addEventListener() {},
    set innerHTML(value) { this._html = String(value); },
    get innerHTML() { return this._html; }
  };
  globalThis.document = {
    getElementById(id) { return id === 'app' ? appNode : null; },
    querySelector() { return null; }
  };
  globalThis.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} };
  globalThis.window = { scrollTo() {} };
  globalThis.confirm = () => false;
  globalThis.alert = () => {};

  const tail = `state = { ...emptyState(), ...${JSON.stringify(statePatch)} };\ndrawings = ${JSON.stringify(drawingsPatch)};\nrender();\nglobalThis.__SMOKE_HTML__ = app.innerHTML;`;
  const source = original.replace(/loadState\(\);\s*await loadDrawings\(\);\s*render\(\);\s*$/, tail);
  if (source === original) throw new Error('Could not inject smoke-test state');
  const temp = path.join(root, 'assets', 'js', `.smoke-${name}-${Date.now()}.mjs`);
  fs.writeFileSync(temp, source, 'utf8');
  try {
    await import(`${pathToFileURL(temp).href}?case=${encodeURIComponent(name)}-${Date.now()}`);
    return String(globalThis.__SMOKE_HTML__ || '');
  } finally {
    fs.rmSync(temp, { force: true });
    delete globalThis.__SMOKE_HTML__;
  }
}

const home = await renderCase('home', { screen: 'home' });
if ((home.match(/class="lesson-card"/g) || []).length !== 51) failures.push('home does not render 51 lesson cards');
if (!home.includes('جميع الأسئلة الوزارية')) failures.push('home missing all-ministerial-questions card');
if (home.includes('الأسئلة الإثرائية')) failures.push('enrichment UI still rendered');

const q4 = await renderCase('q4', { screen: 'questions', lesson: 'all', currentId: 'ch01-0004' });
for (const token of ['تحليل وزاري', '1/2023', 'أسئلة مدارس المتميزين']) if (!q4.includes(token)) failures.push(`q4 metadata missing ${token}`);
if (q4.includes('تحليل وزاري(1/2023')) failures.push('q4 metadata remains concatenated');

const q40 = await renderCase('q40', { screen: 'questions', lesson: 'all', currentId: 'ch01-0040' });
if (!q40.includes('املأ الفراغات الآتية بما يناسبها:')) failures.push('fill generic title missing');
if ((q40.match(/class="inline-blank"/g) || []).length !== 2) failures.push('q40 does not render two fill inputs');
if (q40.includes('السايتوبلازم مادة معقدة تمثل مكون اساسي من مكونات الخلية تقع بين الغشاء البلازمي والنواة.')) failures.push('q40 complete answer leaked above inputs');

const q43 = await renderCase('q43', { screen: 'questions', lesson: 'all', currentId: 'ch01-0043' });
if ((q43.match(/class="inline-blank"/g) || []).length !== 2) failures.push('q43 does not render two fill inputs');
if (!q43.includes('1/2017') || !q43.includes('أسئلة الموصل') || !q43.includes('2024/تمهيدي')) failures.push('q43 metadata separation failed');

const comparison = await renderCase('comparison', {
  screen: 'questions', lesson: 'all', currentId: 'ch01-0018',
  comparisonAnswers: { 'ch01-0018': { '0:1': 'محاولة' } }
});
const revealTag = comparison.match(/<button class="outline reveal"[^>]*>/)?.[0] || '';
if (!revealTag || /disabled/.test(revealTag)) failures.push('comparison reveal is not enabled after one non-empty cell');

const drawingBefore = await renderCase('drawing-before', { screen: 'questions', lesson: 'all', currentId: 'ch01-0302' });
if (drawingBefore.includes('راجع الرسم أو المخطط مع التأشيرات في كتابك المنهجي.')) failures.push('drawing guidance appears before reveal');
if (/source-page-figure|assets\/source-pages/.test(drawingBefore)) failures.push('source image appears in drawing question');

const drawingAfter = await renderCase('drawing-after', {
  screen: 'questions', lesson: 'all', currentId: 'ch01-0302',
  shownAnswers: { 'ch01-0302': true }
});
if (!drawingAfter.includes('راجع الرسم أو المخطط مع التأشيرات في كتابك المنهجي.')) failures.push('drawing guidance missing after reveal');
if (/source-page-figure|assets\/source-pages/.test(drawingAfter)) failures.push('source image appears after drawing reveal');

const report = { status: failures.length ? 'FAIL' : 'PASS', cases: 7, failures };
console.log(JSON.stringify(report, null, 2));
if (failures.length) process.exit(1);
