import { BIOLOGY_CHAPTER_01 } from './questions.js';

const STORAGE_KEY = 'madrasati_biology_ch01_v6';
const DB_NAME = 'madrasati_biology_ch01_drawings_v6';
const DB_STORE = 'drawings';
const app = document.getElementById('app');

const emptyState = () => ({
  screen: 'home',
  query: '',
  lesson: 'all',
  status: 'all',
  currentId: BIOLOGY_CHAPTER_01.questions[0]?.id || null,
  answers: {},
  fillAnswers: {},
  mcqAnswers: {},
  comparisonAnswers: {},
  shownAnswers: {},
  ratings: {}
});

let state = emptyState();
let drawings = {};
let searchTimer = null;

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (!saved || typeof saved !== 'object') return;
    const base = emptyState();
    for (const key of ['answers','fillAnswers','mcqAnswers','comparisonAnswers','shownAnswers','ratings']) {
      if (saved[key] && typeof saved[key] === 'object') base[key] = saved[key];
    }
    state = { ...base, ...saved, screen: 'home' };
  } catch {
    state = emptyState();
  }
}

function saveState() {
  const persisted = { ...state, screen: 'home' };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(persisted));
}

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(DB_STORE)) req.result.createObjectStore(DB_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function loadDrawings() {
  try {
    const db = await openDb();
    await new Promise(resolve => {
      const tx = db.transaction(DB_STORE, 'readonly');
      const req = tx.objectStore(DB_STORE).openCursor();
      req.onsuccess = e => {
        const cursor = e.target.result;
        if (!cursor) return resolve();
        drawings[String(cursor.key)] = cursor.value;
        cursor.continue();
      };
      req.onerror = resolve;
    });
  } catch {}
}

async function saveDrawing(id, dataUrl) {
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, 'readwrite');
    tx.objectStore(DB_STORE).put(dataUrl, id);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
  drawings[id] = dataUrl;
}

async function deleteDrawing(id) {
  const db = await openDb();
  await new Promise(resolve => {
    const tx = db.transaction(DB_STORE, 'readwrite');
    tx.objectStore(DB_STORE).delete(id);
    tx.oncomplete = resolve;
    tx.onerror = resolve;
  });
  delete drawings[id];
}

async function clearDrawings() {
  const db = await openDb();
  await new Promise(resolve => {
    const tx = db.transaction(DB_STORE, 'readwrite');
    tx.objectStore(DB_STORE).clear();
    tx.oncomplete = resolve;
    tx.onerror = resolve;
  });
  drawings = {};
}

function attempted(q) {
  if (!q) return false;
  if (q.questionType === 'fill') {
    const vals = state.fillAnswers[q.id] || [];
    return q.blanks.length > 0 && q.blanks.every((_, i) => String(vals[i] || '').trim());
  }
  if (q.questionType === 'mcq') return Number.isInteger(state.mcqAnswers[q.id]);
  if (q.questionType === 'comparison') {
    const saved = state.comparisonAnswers[q.id] || {};
    return Object.values(saved).some(value => String(value || '').trim().length > 0);
  }
  if (q.questionType === 'drawing') return Boolean(drawings[q.id]);
  return Boolean(String(state.answers[q.id] || '').trim());
}

function filteredQuestions() {
  const query = state.query.trim().toLowerCase();
  return BIOLOGY_CHAPTER_01.questions.filter(q => {
    if (state.lesson !== 'all' && q.lessonTitle !== state.lesson) return false;
    if (state.status === 'unanswered' && attempted(q)) return false;
    if (state.status === 'unrated' && state.ratings[q.id] !== undefined) return false;
    if (state.status === 'rated' && state.ratings[q.id] === undefined) return false;
    if (query) {
      const sessionText = (q.examSessions || []).map(item => `${item.date || ''} ${item.note || ''}`).join(' ');
      const hay = `${q.number} ${q.lessonTitle} ${q.question} ${(q.referenceLabels || []).join(' ')} ${sessionText}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });
}

function progress(questions = BIOLOGY_CHAPTER_01.questions) {
  const done = questions.filter(attempted).length;
  return { done, total: questions.length, percent: questions.length ? Math.round(done * 100 / questions.length) : 0 };
}

function icon(name) {
  const map = {
    home:'⌂', report:'▥', book:'▤', search:'⌕', reset:'↻',
    eye:'◉', next:'←', prev:'→', check:'✓', camera:'▧', trash:'×'
  };
  return `<span aria-hidden="true">${map[name] || '•'}</span>`;
}

function shell(content) {
  return `
    <header class="topbar">
      <div class="topbar-inner">
        <button class="brand" data-action="home"><span class="brand-mark">م</span><span>تطبيق مدرسي</span></button>
        <nav class="nav">
          <button data-action="home" class="${state.screen === 'home' ? 'active' : ''}">${icon('home')} الدروس</button>
          <button data-action="report" class="${state.screen === 'report' ? 'active' : ''}">${icon('report')} النتائج والتقرير</button>
        </nav>
      </div>
    </header>
    <main class="page">${content}</main>
  `;
}

function lessonCard(lesson, index) {
  const questions = BIOLOGY_CHAPTER_01.questions.filter(q => q.lessonTitle === lesson);
  const p = progress(questions);
  const typeCount = new Set(questions.map(q => q.questionType)).size;
  return `<article class="lesson-card">
    <div class="lesson-card-head">
      <span class="lesson-order">الدرس ${index + 1}</span>
      <span class="lesson-question-count">${questions.length} سؤال</span>
    </div>
    <h3>${esc(lesson)}</h3>
    <p>${typeCount} ${typeCount === 1 ? 'نوع سؤال' : 'أنواع أسئلة'} ضمن هذا الدرس.</p>
    <div class="progress-label"><span>إنجاز الدرس</span><strong>${p.done} من ${p.total} (${p.percent}%)</strong></div>
    <div class="progress"><span style="width:${p.percent}%"></span></div>
    <button class="lesson-open" data-open-lesson="${esc(lesson)}">افتح الدرس ${icon('next')}</button>
  </article>`;
}

function homeView() {
  const p = progress();
  const lessonCards = BIOLOGY_CHAPTER_01.lessons.map(lessonCard).join('');
  return shell(`
    <section class="hero">
      <div class="hero-kicker">${esc(BIOLOGY_CHAPTER_01.meta.subject)}</div>
      <h1>${esc(BIOLOGY_CHAPTER_01.meta.chapterTitle)}</h1>
      <p>الفصل مقسّم إلى ${BIOLOGY_CHAPTER_01.lessons.length} درسًا مستقلًا. اختر الدرس المطلوب فتظهر أسئلته الوزارية فقط، مع حفظ تقدّم كل درس بصورة منفصلة.</p>
    </section>
    <section class="single-card chapter-overview">
      <div class="card-icon">${icon('book')}</div>
      <div class="card-copy">
        <h2>جميع الأسئلة الوزارية</h2>
        <p>تصفّح أسئلة الفصل كاملة أو انتقل مباشرة إلى درس محدد من قائمة الدروس أدناه.</p>
        <div class="progress-label"><span>إنجاز الفصل</span><strong>${p.done} من ${p.total} (${p.percent}%)</strong></div>
        <div class="progress"><span style="width:${p.percent}%"></span></div>
      </div>
      <button class="primary wide" data-action="open-all-questions">افتح جميع الأسئلة ${icon('next')}</button>
    </section>
    <section class="lessons-section" aria-labelledby="lessons-title">
      <div class="section-heading">
        <div><span class="section-kicker">تقسيم الفصل</span><h2 id="lessons-title">دروس الفصل الأول</h2></div>
        <span class="lesson-total">${BIOLOGY_CHAPTER_01.lessons.length} درسًا</span>
      </div>
      <div class="lessons-grid">${lessonCards}</div>
    </section>
    <button class="danger-outline" data-action="reset">${icon('reset')} إعادة تعيين بيانات الفصل الأول</button>
  `);
}

function refsHtml(q) {
  const labels = (q.referenceLabels || [])
    .map(label => `<span class="source-chip">${esc(label)}</span>`)
    .join('');
  const sessions = (q.examSessions || []).map(item => {
    const date = item.date ? `<span class="ref-chip"><bdi dir="ltr">${esc(item.date)}</bdi></span>` : '';
    const note = item.note ? `<span class="note-chip">${esc(item.note)}</span>` : '';
    return `<span class="exam-session">${date}${note}</span>`;
  }).join('');
  return `
    <div class="meta-row">
      <span class="lesson-chip">${esc(q.lessonTitle)}</span>
      ${labels}
      ${sessions}
      <span class="page-chip"><bdi dir="ltr">PDF ${q.pagePdf}</bdi> · ص ${q.pagePrinted}</span>
    </div>`;
}

function fillInput(q, shown) {
  const values = state.fillAnswers[q.id] || [];
  const parts = q.fillTemplate.split(/(\{\{\d+\}\})/g).filter(Boolean);
  const body = parts.map(part => {
    const m = part.match(/^\{\{(\d+)\}\}$/);
    if (!m) return `<span class="fill-text">${esc(part).replace(/\n/g, '<br>')}</span>`;
    const i = Number(m[1]);
    const answerLength = String(q.blanks?.[i] || '').length;
    const width = Math.min(360, Math.max(150, answerLength * 10 + 56));
    return `<span class="blank-slot" style="--blank-width:${width}px"><input dir="rtl" class="inline-blank" data-fill="${q.id}" data-index="${i}" value="${esc(values[i] || '')}" aria-label="الفراغ ${i + 1}" placeholder="الفراغ ${i + 1}" ${shown ? 'disabled' : ''}></span>`;
  }).join('');
  return `<div class="fill-sentence" dir="rtl">${body}</div>
    <div class="blank-count">عدد الفراغات: ${q.blanks.length}</div>`;
}

function writtenInput(q, shown) {
  return `<textarea class="answer-box" data-written="${q.id}" rows="5" placeholder="اكتب إجابتك هنا..." ${shown ? 'disabled' : ''}>${esc(state.answers[q.id] || '')}</textarea>`;
}

function mcqInput(q, shown) {
  const selected = state.mcqAnswers[q.id];
  return `<div class="choices">${q.options.map((o, i) => `
    <button class="choice ${selected === i ? 'selected' : ''}" data-mcq="${q.id}" data-index="${i}" ${shown ? 'disabled' : ''}>
      <span class="choice-letter">${String.fromCharCode(65 + i)}</span><span>${esc(o)}</span>
    </button>`).join('')}</div>`;
}

function comparisonInput(q, shown) {
  const table = q.comparisonTable;
  const saved = state.comparisonAnswers[q.id] || {};
  return `<div class="table-wrap"><table class="comparison-table student-table">
    <thead><tr>${table.headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead>
    <tbody>${table.rows.map((row, ri) => `<tr>${row.map((_, ci) => {
      if (table.headers[0] === 'وجه المقارنة' && ci === 0) return `<td class="criterion">${esc(row[0])}</td>`;
      const key = `${ri}:${ci}`;
      return `<td><textarea data-comparison="${q.id}" data-cell="${key}" rows="3" placeholder="اكتب هنا..." ${shown ? 'disabled' : ''}>${esc(saved[key] || '')}</textarea></td>`;
    }).join('')}</tr>`).join('')}</tbody>
  </table></div>`;
}

function drawingInput(q, shown) {
  const image = drawings[q.id];
  return `<div class="drawing-box">
    <p>ارفع صورة محاولتك بالرسم أو المخطط. الحد الأقصى 5 ميجابايت، والأنواع المقبولة PNG وJPG وWebP.</p>
    <label class="upload-btn">${icon('camera')} ${image ? 'استبدال الصورة' : 'اختيار صورة'}
      <input type="file" data-drawing="${q.id}" accept="image/png,image/jpeg,image/webp" ${shown ? 'disabled' : ''}>
    </label>
    ${image ? `<img class="drawing-preview" src="${image}" alt="محاولة الرسم"><button class="small-danger" data-delete-drawing="${q.id}">${icon('trash')} إزالة الصورة</button>` : ''}
  </div>`;
}

function inputFor(q, shown) {
  if (q.questionType === 'fill') return fillInput(q, shown);
  if (q.questionType === 'mcq') return mcqInput(q, shown);
  if (q.questionType === 'comparison') return comparisonInput(q, shown);
  if (q.questionType === 'drawing') return drawingInput(q, shown);
  return writtenInput(q, shown);
}

function answerFor(q) {
  if (q.questionType === 'comparison') {
    const t = q.comparisonTable;
    return `<div class="table-wrap"><table class="comparison-table model-table">
      <thead><tr>${t.headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead>
      <tbody>${t.rows.map(row => `<tr>${row.map((cell, ci) => `<td class="${t.headers[0] === 'وجه المقارنة' && ci === 0 ? 'criterion' : ''}">${esc(cell)}</td>`).join('')}</tr>`).join('')}</tbody>
    </table></div>`;
  }
  if (q.questionType === 'fill') {
    return `<ol class="answer-list">${q.blanks.map(b => `<li>${esc(b)}</li>`).join('')}</ol>`;
  }
  if (q.questionType === 'mcq') {
    const ans = q.options[q.correctAnswerIndex] ?? q.modelAnswer;
    return `<p class="answer-text">${esc(ans)}</p>`;
  }
  if (q.questionType === 'drawing') {
    return `<p class="answer-text drawing-answer-note">راجع الرسم أو المخطط مع التأشيرات في كتابك المنهجي.</p>`;
  }
  return `<p class="answer-text">${esc(q.modelAnswer).replace(/\n/g, '<br>')}</p>`;
}

function ratingBlock(q) {
  const current = Number(state.ratings[q.id]);
  return `<section class="rating"><h3>قيّم محاولتك بعد المقارنة</h3>
    <div>${Array.from({length:10}, (_,i)=>i+1).map(n => `<button data-rate="${q.id}" data-value="${n}" class="${current === n ? 'selected' : ''}">${n}</button>`).join('')}</div>
  </section>`;
}

function pagerButtons(list, index) {
  if (!list.length) return '';
  const indices = new Set([0, list.length - 1, index - 2, index - 1, index, index + 1, index + 2]);
  const sorted = [...indices].filter(i => i >= 0 && i < list.length).sort((a,b)=>a-b);
  let last = -2;
  return `<div class="number-pager">${sorted.map(i => {
    const gap = i - last > 1 ? '<span class="ellipsis">…</span>' : '';
    last = i;
    return `${gap}<button data-jump="${list[i].id}" class="${i === index ? 'active' : ''}">${list[i].number}</button>`;
  }).join('')}</div>`;
}

function questionsView() {
  const list = filteredQuestions();
  let index = list.findIndex(q => q.id === state.currentId);
  if (index < 0 && list.length) {
    state.currentId = list[0].id;
    index = 0;
  }
  const q = list[index];
  const p = progress(list);
  const filters = `
    <section class="filters">
      <label class="search"><span>${icon('search')}</span><input id="search" value="${esc(state.query)}" placeholder="ابحث في رقم السؤال أو نصه أو مرجعه..."></label>
      <select id="lesson-filter"><option value="all">كل الدروس</option>${BIOLOGY_CHAPTER_01.lessons.map(l => `<option value="${esc(l)}" ${state.lesson === l ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
      <div class="status-pills">
        ${[['all','الكل'],['unanswered','غير مجاب'],['unrated','غير مقيّم'],['rated','مقيّم']].map(([v,l])=>`<button data-status="${v}" class="${state.status===v?'active':''}">${l}</button>`).join('')}
      </div>
      <div class="filter-summary">${state.lesson === 'all' ? 'جميع الدروس' : `الدرس: ${esc(state.lesson)}`} · ${list.length} سؤال · مكتمل ${p.done}</div>
      <button class="back-lessons" data-action="home">${icon('home')} العودة إلى قائمة الدروس</button>
    </section>`;
  if (!q) return shell(`${filters}<section class="empty">لا توجد أسئلة تطابق الفلاتر الحالية.</section>`);
  const shown = Boolean(state.shownAnswers[q.id]);
  return shell(`
    ${filters}
    <section class="question-nav">
      <span>السؤال ${index + 1} من ${list.length}</span>
      ${pagerButtons(list, index)}
    </section>
    <article class="question-card">
      <div class="question-head"><span class="number">السؤال ${q.number}</span><span class="type">${typeLabel(q.questionType)}</span></div>
      ${refsHtml(q)}
      <h2 class="${q.questionType === 'fill' ? 'fill-question-title' : ''}">${q.questionType === 'fill' ? 'املأ الفراغات الآتية بما يناسبها:' : esc(q.question).replace(/\n/g,'<br>')}</h2>
      <div class="student-input">${inputFor(q, shown)}</div>
      ${!shown ? `<button class="outline reveal" data-reveal="${q.id}" ${attempted(q) ? '' : 'disabled'}>${icon('eye')} إظهار الجواب النموذجي</button>` : `
        <section class="model-answer"><div class="answer-title">${icon('check')} الجواب النموذجي</div>${answerFor(q)}</section>
        ${ratingBlock(q)}
      `}
    </article>
    <div class="prev-next">
      <button data-move="-1" ${index <= 0 ? 'disabled' : ''}>${icon('prev')} السؤال السابق</button>
      <button data-move="1" ${index >= list.length - 1 ? 'disabled' : ''}>السؤال التالي ${icon('next')}</button>
    </div>
  `);
}

function typeLabel(type) {
  return ({
    written:'سؤال كتابي', fill:'املأ الفراغات', mcq:'اختيار من متعدد',
    comparison:'مقارنة جدولية', drawing:'سؤال رسم'
  })[type] || 'سؤال';
}

function reportView() {
  const all = BIOLOGY_CHAPTER_01.questions;
  const p = progress(all);
  const rated = all.filter(q => state.ratings[q.id] !== undefined);
  const avg = rated.length ? (rated.reduce((s,q)=>s+Number(state.ratings[q.id]||0),0)/rated.length).toFixed(1) : '—';
  const rows = BIOLOGY_CHAPTER_01.lessons.map(lesson => {
    const qs=all.filter(q=>q.lessonTitle===lesson), lp=progress(qs);
    return `<tr><td>${esc(lesson)}</td><td>${lp.done} / ${lp.total}</td><td><div class="mini-progress"><span style="width:${lp.percent}%"></span></div>${lp.percent}%</td></tr>`;
  }).join('');
  return shell(`
    <section class="report-hero"><h1>النتائج والتقرير</h1><p>التقدم محفوظ محليًا على هذا الجهاز فقط.</p></section>
    <section class="stats">
      <div><strong>${p.total}</strong><span>إجمالي الأسئلة</span></div>
      <div><strong>${p.done}</strong><span>المحاولات المكتملة</span></div>
      <div><strong>${p.percent}%</strong><span>نسبة الإنجاز</span></div>
      <div><strong>${avg}</strong><span>متوسط التقييم</span></div>
    </section>
    <section class="report-table"><h2>التقدم حسب الدرس</h2><div class="table-wrap"><table><thead><tr><th>الدرس</th><th>المكتمل</th><th>النسبة</th></tr></thead><tbody>${rows}</tbody></table></div></section>
  `);
}

function scrollToQuestion() {
  requestAnimationFrame(() => {
    const card = document.querySelector('.question-card');
    if (!card) return;

    const header = document.querySelector('.topbar');
    const offset = (header?.offsetHeight || 0) + 14;
    const top = card.getBoundingClientRect().top + window.scrollY - offset;

    window.scrollTo({
      top: Math.max(0, top),
      behavior: 'smooth'
    });
  });
}

function render() {
  if (state.screen === 'questions') app.innerHTML = questionsView();
  else if (state.screen === 'report') app.innerHTML = reportView();
  else app.innerHTML = homeView();
}

app.addEventListener('click', async event => {
  const el = event.target.closest('button,[data-action]');
  if (!el) return;
  const action = el.dataset.action;
  if (action === 'home') { state.screen='home'; saveState(); render(); return; }
  if (action === 'report') { state.screen='report'; saveState(); render(); return; }
  if (action === 'open-all-questions') {
    state.lesson='all'; state.query=''; state.status='all';
    state.currentId=BIOLOGY_CHAPTER_01.questions[0]?.id || null;
    state.screen='questions'; saveState(); render(); return;
  }
  if (el.dataset.openLesson) {
    const lesson = el.dataset.openLesson;
    const first = BIOLOGY_CHAPTER_01.questions.find(q => q.lessonTitle === lesson);
    state.lesson=lesson; state.query=''; state.status='all';
    state.currentId=first?.id || null; state.screen='questions';
    saveState(); render(); window.scrollTo({top:0,behavior:'smooth'}); return;
  }
  if (action === 'reset') {
    if (confirm('هل تريد حذف جميع المحاولات والتقييمات والصور المحفوظة لهذا الفصل؟')) {
      state=emptyState(); await clearDrawings(); saveState(); render();
    }
    return;
  }
  if (el.dataset.status) { state.status=el.dataset.status; state.currentId=null; saveState(); render(); return; }
  if (el.dataset.jump) { state.currentId=el.dataset.jump; saveState(); render(); scrollToQuestion(); return; }
  if (el.dataset.move) {
    const list=filteredQuestions(); const i=list.findIndex(q=>q.id===state.currentId);
    const next=list[i+Number(el.dataset.move)];
    if (next) { state.currentId=next.id; saveState(); render(); scrollToQuestion(); }
    return;
  }
  if (el.dataset.reveal) { state.shownAnswers[el.dataset.reveal]=true; saveState(); render(); return; }
  if (el.dataset.mcq) { state.mcqAnswers[el.dataset.mcq]=Number(el.dataset.index); saveState(); render(); return; }
  if (el.dataset.rate) { state.ratings[el.dataset.rate]=Number(el.dataset.value); saveState(); render(); return; }
  if (el.dataset.deleteDrawing) { await deleteDrawing(el.dataset.deleteDrawing); render(); }
});

app.addEventListener('input', event => {
  const el=event.target;
  if (el.id==='search') {
    state.query=el.value; state.currentId=null; saveState();
    clearTimeout(searchTimer);
    const cursor = el.selectionStart ?? el.value.length;
    searchTimer = setTimeout(() => {
      render();
      const nextSearch = document.getElementById('search');
      if (nextSearch) {
        nextSearch.focus();
        nextSearch.setSelectionRange(Math.min(cursor, nextSearch.value.length), Math.min(cursor, nextSearch.value.length));
      }
    }, 180);
    return;
  }
  if (el.dataset.written) { state.answers[el.dataset.written]=el.value; saveState(); const b=document.querySelector('[data-reveal]'); if (b) b.disabled=!el.value.trim(); return; }
  if (el.dataset.fill) {
    const arr=state.fillAnswers[el.dataset.fill] || [];
    arr[Number(el.dataset.index)]=el.value; state.fillAnswers[el.dataset.fill]=arr; saveState();
    const q=BIOLOGY_CHAPTER_01.questions.find(x=>x.id===el.dataset.fill);
    const b=document.querySelector('[data-reveal]'); if (b) b.disabled=!attempted(q);
    return;
  }
  if (el.dataset.comparison) {
    const obj=state.comparisonAnswers[el.dataset.comparison] || {};
    obj[el.dataset.cell]=el.value; state.comparisonAnswers[el.dataset.comparison]=obj; saveState();
    const q=BIOLOGY_CHAPTER_01.questions.find(x=>x.id===el.dataset.comparison);
    const b=document.querySelector('[data-reveal]'); if (b) b.disabled=!attempted(q);
  }
});

app.addEventListener('change', async event => {
  const el=event.target;
  if (el.id==='lesson-filter') { state.lesson=el.value; state.currentId=null; saveState(); render(); return; }
  if (el.dataset.drawing) {
    const file=el.files?.[0]; if (!file) return;
    if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 5*1024*1024) {
      alert('الملف غير مقبول. اختر PNG أو JPG أو WebP بحجم لا يتجاوز 5 ميجابايت.'); return;
    }
    const reader=new FileReader();
    reader.onload=async()=>{ await saveDrawing(el.dataset.drawing,reader.result); render(); };
    reader.readAsDataURL(file);
  }
});

loadState();
await loadDrawings();
render();
