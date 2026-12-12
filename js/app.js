// تطبيق الطالبة + الراوتر + الحفظ. شاشات المعلم في teacher.js
import { CONFIG } from './config.js';
import * as E from './engine.js';
import { createStore, compressImage } from './store.js';
import { kv } from './kv.js';
import { A, actions, render, nav, curHash, settingsOf, unitFor, unitIds, STEP_AR, STATUS_AR } from './ctx.js';
import { esc, de, nl2br, pct, ic, speak, speakBtn, ttsOK, toast, specialBar, insertAtCursor, aiFbHtml, subHtml } from './ui.js';
import { teacherRoute } from './teacher.js';
import { paperHtml, paperPrompt, hasRead } from './paper.js';

/* ============================ الحفظ ============================ */
const pendKey = () => `dmh.pending.${A.user?.id}`;
let saveTimer = null, saving = false, dirty = false, evQueue = [];

function setSync(s) {
  A.sync = s;
  const el = document.getElementById('sync');
  if (el) { el.className = `sync ${s}`; el.title = s === 'ok' ? 'كل شيء محفوظ' : 'جاري الحفظ، لا تقلقي'; }
}
export function touch() {
  if (A.user?.role !== 'student') return;
  dirty = true; setSync('wait');
  kv.set(pendKey(), JSON.stringify(A.state));
  clearTimeout(saveTimer); saveTimer = setTimeout(flush, 600);
}
export async function flush() {
  if (!dirty || saving || A.user?.role !== 'student') return;
  saving = true; dirty = false;
  try {
    await A.store.saveState(A.user.id, A.state);
    if (!dirty) { kv.del(pendKey()); setSync('ok'); }
  } catch (e) {
    dirty = true; setSync('err'); clearTimeout(saveTimer); saveTimer = setTimeout(flush, 15000);
  } finally { saving = false; }
  await flushEvents();
}
async function flushEvents() {
  while (evQueue.length) {
    const ev = evQueue[0];
    try { await A.store.logEvent(A.user.id, ev.type, ev.payload); evQueue.shift(); } catch { setTimeout(flushEvents, 20000); return; }
  }
}
export function logEv(type, payload = {}) {
  if (A.user?.role !== 'student') return;
  evQueue.push({ type, payload }); flushEvents();
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
window.addEventListener('pagehide', flush);

/* ============================ الإقلاع ============================ */
async function loadContent() {
  A.curriculum = await (await fetch('content/curriculum.json')).json();
  await Promise.all(unitIds().map(async (id) => { A.raw[id] = await (await fetch(`content/units/${id}.json`)).json(); }));
  try { A.bank = await (await fetch('content/writing-bank.json')).json(); } catch { A.bank = []; }
}
async function loadStudent() {
  const pend = kv.get(pendKey());
  let st = null;
  if (pend) { try { st = JSON.parse(pend); } catch { /* تالف */ } }
  if (!st) { const r = await A.store.loadState(A.user.id); st = r?.state || null; }
  A.state = st || E.newState();
  if (pend && st) { dirty = true; flush(); }
  logEv('session_start', { ua: navigator.userAgent.slice(0, 80) });
}
const aiOn = () => CONFIG.AI_ENABLED && A.store.mode === 'cloud';

async function boot() {
  try {
    document.title = CONFIG.APP_TITLE;
    A.store = await createStore();
    await loadContent();
    A.user = await A.store.init();
    if (A.user?.role === 'student') await loadStudent();
  } catch (e) {
    render(`<div class="center"><div class="card pad"><h2>تعذّر التشغيل</h2><p class="muted">${esc(e.message)}</p><button class="btn amber" onclick="location.reload()">حاولي تاني</button></div></div>`);
    return;
  }
  window.addEventListener('hashchange', route);
  route();
}

/* ============================ الراوتر ============================ */
async function route() {
  window.scrollTo(0, 0);
  const parts = curHash().slice(2).split('/').map(decodeURIComponent);
  if (!A.user) return viewLogin();
  if (A.user.role === 'teacher') return teacherRoute(parts);
  const [a, b, c] = parts;
  if (!a) return viewHome();
  if (a === 'path') return viewPath();
  if (a === 'unit') return viewUnit(b);
  if (a === 'run') return viewRun(b, c);
  if (a === 'review') return viewReview();
  if (a === 'write') return viewWrite();
  if (a === 'paper') return viewPaper(b);
  nav('#/');
}

const status = (id) => E.unitStatus(A.curriculum, A.state, settingsOf(A.user), id);

function shell(inner, active) {
  const day = E.today(), st = A.state;
  return `
  <header class="top">
    <a class="brand" href="#/"><span class="logo">D</span><b>${esc(CONFIG.APP_SHORT)}</b></a>
    <div class="chips">
      <span class="chip flame" title="أيام متتالية">${ic('flame')}<b class="num">${E.liveStreak(st, day)}</b></span>
      <span class="chip xp" title="نقاط">${ic('star')}<b class="num">${st.xp}</b></span>
      <span id="sync" class="sync ${A.sync}"></span>
      <button class="ib" data-act="logout" aria-label="خروج">${ic('out')}</button>
    </div>
  </header>
  <main class="wrap">${inner}</main>
  <nav class="tabs" aria-label="التنقل">
    ${[['', 'home', 'اليوم'], ['path', 'path', 'المسار'], ['review', 'cards', 'كلماتي'], ['write', 'pen', 'كتابتي']]
      .map(([h, i, t]) => `<a href="#/${h}" class="${active === h ? 'on' : ''}">${ic(i)}<span>${t}</span></a>`).join('')}
  </nav>`;
}

/* ============================ الدخول ============================ */
function viewLogin() {
  const local = A.store.mode === 'local';
  render(`
  <div class="center">
    <div class="card pad login">
      <div class="skyline" aria-hidden="true">${skyline()}</div>
      <h1>${esc(CONFIG.APP_TITLE)}</h1>
      <p class="muted">ألماني خطوة بخطوة، من الحروف لحد B1.</p>
      ${local ? `
        <div class="note">نسخة تجريبية: البيانات محفوظة في المتصفح ده فقط. للاستخدام الحقيقي وصل المنصة بقاعدة البيانات (راجعي README).</div>
        <button class="btn amber block" data-act="demo" data-role="student">ادخلي كطالبة (تجربة)</button>
        <button class="btn block" data-act="demo" data-role="teacher">ادخل كمعلّم (تجربة)</button>`
      : `
        <label>الإيميل<input id="lg-email" type="email" autocomplete="username" dir="ltr" inputmode="email"></label>
        <label>كلمة السر<input id="lg-pass" type="password" autocomplete="current-password" dir="ltr" data-enter="login"></label>
        <button class="btn amber block" data-act="login">دخول</button>
        <p id="lg-err" class="err" role="alert"></p>`}
    </div>
  </div>`);
}
actions.demo = async (el) => { A.user = await A.store.loginDemo(el.dataset.role); if (A.user.role === 'student') await loadStudent(); nav('#/'); };
actions.login = async () => {
  const email = document.getElementById('lg-email').value.trim(), pass = document.getElementById('lg-pass').value;
  const err = document.getElementById('lg-err'); err.textContent = '';
  try { A.user = await A.store.login(email, pass); if (A.user.role === 'student') await loadStudent(); nav('#/'); }
  catch (e) { err.textContent = /invalid/i.test(e.message) ? 'الإيميل أو كلمة السر غلط.' : e.message; }
};
actions.logout = async () => { await flush(); await A.store.logout(); A.user = null; A.state = null; A.run = null; nav('#/'); };

function skyline() {
  // أفق برلين مبسّط: برج التلفزيون + أبنية
  return `<svg viewBox="0 0 320 70" preserveAspectRatio="xMidYMax slice"><g fill="currentColor">
    <rect x="0" y="52" width="320" height="18" opacity=".5"/><rect x="18" y="40" width="22" height="30" opacity=".6"/><rect x="46" y="46" width="18" height="24" opacity=".55"/>
    <rect x="236" y="38" width="26" height="32" opacity=".6"/><rect x="268" y="44" width="20" height="26" opacity=".55"/><rect x="292" y="36" width="20" height="34" opacity=".6"/>
    <rect x="159" y="14" width="2" height="50"/><polygon points="157,64 163,64 161,34 159,34" opacity=".9"/><circle cx="160" cy="26" r="7"/><rect x="154" y="22" width="12" height="2.5" opacity=".5"/>
    <rect x="159.3" y="2" width="1.4" height="14"/></g></svg>`;
}

/* ============================ اليوم ============================ */
function greet() {
  const h = new Date().getHours();
  return h < 11 ? ['Guten Morgen', 'صباح الخير'] : h < 18 ? ['Guten Tag', 'نهارك سعيد'] : ['Guten Abend', 'مساء الخير'];
}
function viewHome() {
  const st = A.state, s = settingsOf(A.user), day = E.today();
  const plan = E.dailyPlan(A.curriculum, st, s, day);
  const nu = E.nextUnit(A.curriculum, st, s);
  const [gd, ga] = greet();
  const totalU = E.flatUnits(A.curriculum).length, passedU = E.flatUnits(A.curriculum).filter((u) => status(u.id) === 'passed').length;
  const lv = nu ? A.curriculum.levels.find((l) => l.id === nu.level) : null;
  const lp = nu ? E.levelProgress(A.curriculum, st, nu.level, s) : { done: 0, total: 0 };
  const exam = E.examInfo(s, day);
  const examCard = exam ? `<section class="card pad examcard ${!exam.past && exam.days <= 14 ? 'soon' : ''}"><div class="row between"><b>${ic('clock')} ${esc(exam.name)}</b><b class="num">${exam.past ? 'انتهى الموعد' : exam.days === 0 ? 'النهارده!' : `باقي ${exam.days} يوم`}</b></div><small class="muted num">${esc(exam.date)}</small></section>` : '';
  const lastSpeak = (s.speaking || []).slice(-1)[0];
  const speakCard = lastSpeak ? `<section class="card pad notecard"><b>ملاحظات جلسة المحادثة الأخيرة <small class="muted num">${esc(lastSpeak.date || '')}</small></b><p>${nl2br(lastSpeak.note || '')}</p></section>` : '';
  const doneCount = plan.filter((t) => t.done).length;
  const minutes = plan.reduce((m, t) => m + t.minutes, 0);

  const taskHtml = plan.map((t) => {
    let title = '', sub = '', href = '#/', icon = 'check';
    if (t.kind === 'review') { title = 'راجعي كلماتك'; sub = t.count ? `${t.count} كلمة مستحقة للمراجعة` : 'مفيش كلمات مستحقة النهارده'; href = '#/review'; icon = 'cards'; }
    if (t.kind === 'unit') { const u = unitFor(t.unitId); title = u.kind === 'mock' ? `محاكاة امتحان: ${u.title_ar}` : `${STEP_AR[t.step]}: ${u.title_ar}`; sub = de(u.title_de); href = `#/unit/${t.unitId}`; icon = 'path'; }
    if (t.kind === 'write') { title = 'اكتبي جملك'; sub = 'اكتبي النهارده وابعتيها للأستاذ'; href = '#/write'; icon = 'pen'; }
    return `<a class="task ${t.done ? 'done' : ''}" href="${href}"><span class="tick">${t.done ? ic('check') : ic(icon)}</span><span class="tx"><b>${title}</b><small>${sub}</small></span><span class="min">${t.minutes}د</span></a>`;
  }).join('');

  render(shell(`
    <section class="card hero">
      <div class="skyline" aria-hidden="true">${skyline()}</div>
      <p class="hi">${de(gd)} <small>${ga}</small></p>
      <h1>أهلاً يا ${esc(A.user.name)}</h1>
      <p class="muted">${doneCount === plan.length ? 'خلّصتي خطة النهارده. برافو!' : `خطة النهارده حوالي ${minutes} دقيقة، ${doneCount} من ${plan.length} خلصوا.`}</p>
    </section>
    ${examCard}
    ${s.note ? `<section class="card pad notecard"><b>رسالة من الأستاذ</b><p>${nl2br(s.note)}</p></section>` : ''}
    ${speakCard}
    <div id="fb"></div>
    <section class="stats">
      <div class="card stat"><small>أيام متتالية</small><b class="num">${E.liveStreak(st, day)}</b></div>
      <div class="card stat"><small>الوحدات الناجحة</small><b class="num">${passedU}/${totalU}</b></div>
      <div class="card stat"><small>المستوى</small><b class="num">${lv ? lv.id : 'B1'}</b></div>
    </section>
    ${lv ? `<section class="card pad"><div class="row between"><b>${esc(lv.title_ar)}</b><small class="muted num">${lp.done}/${lp.total}</small></div>${bar(lp.total ? lp.done / lp.total : 0)}</section>` : ''}
    <h2 class="h2">خطة النهارده</h2>
    <section class="tasks">${taskHtml}</section>
    ${nu ? `<a class="btn amber block big" href="#/unit/${nu.id}">كمّلي: ${esc(unitFor(nu.id).title_ar)}</a>` : `<div class="card pad">خلّصتي كل الوحدات المتاحة حالياً. الأستاذ بيجهّز اللي بعدها.</div>`}
  `, ''));
  setSync(A.sync);
  loadFeedbackBadge();
}
const bar = (x) => `<div class="bar"><i style="width:${Math.round(Math.max(0, Math.min(1, x)) * 100)}%"></i></div>`;

async function loadFeedbackBadge() {
  try {
    const subs = await A.store.listSubmissions({ studentId: A.user.id });
    const seen = new Set(A.state.seen || []);
    const fresh = subs.filter((x) => x.status === 'reviewed' && !seen.has(x.id));
    const el = document.getElementById('fb');
    if (el && fresh.length) el.innerHTML = `<a class="card pad feedback-badge" href="#/write">${ic('spark')}<span><b>الأستاذ صحّح ${fresh.length === 1 ? 'كتابتك' : `${fresh.length} كتابات`}</b><small>اضغطي تشوفي التصحيح</small></span></a>`;
  } catch { /* بدون شبكة: نتجاهل */ }
}

/* ============================ المسار ============================ */
function viewPath() {
  const s = settingsOf(A.user), st = A.state;
  const levels = A.curriculum.levels.map((lv) => {
    const lp = E.levelProgress(A.curriculum, st, lv.id, s);
    const units = (lv.units || []).map((id) => {
      const u = unitFor(id), stt = status(id), r = st.units[id] || {};
      const lock = stt === 'locked';
      return `<a class="unit ${stt}" ${lock ? 'aria-disabled="true"' : `href="#/unit/${id}"`}>
        <span class="dot">${lock ? ic('lock') : stt === 'passed' ? ic('check') : ic('path')}</span>
        <span class="tx"><b>${esc(u.title_ar)}</b><small>${de(u.title_de)}</small></span>
        <span class="meta"><em>${STATUS_AR[stt]}</em>${r.best ? `<small class="num">أفضل نتيجة ${pct(r.best)}</small>` : ''}</span></a>`;
    }).join('');
    return `<section class="level ${lv.planned && !lv.units.length ? 'planned' : ''}">
      <div class="lvhead"><span class="lvid">${lv.id}</span><div><b>${esc(lv.title_ar)}</b><small class="muted">${esc(lv.desc_ar)}</small></div>${lp.total ? `<small class="num">${lp.done}/${lp.total}</small>` : '<small class="muted">قريباً</small>'}</div>
      ${units}</section>`;
  }).join('');
  render(shell(`<h1 class="h1">مسارك لحد B1</h1><p class="muted">كل وحدة بتتفتح لما تعدّي اختبار اللي قبلها بـ ${pct(E.thresholdFor(s))} أو أكتر.</p><div class="levels">${levels}</div>`, 'path'));
}

/* ============================ الوحدة ============================ */
const deco = (t) => esc(t).replace(/^(der|die|das)\s/i, (m, a) => `<i class="art art-${a.toLowerCase()}">${a}</i> `);

function viewUnit(id) {
  const u = unitFor(id);
  if (!u) return nav('#/path');
  const stt = status(id);
  if (stt === 'locked') { toast('الوحدة دي لسه مقفلة. عدّي اختبار الوحدة اللي قبلها.'); return nav('#/path'); }
  if (u.kind === 'mock') return viewMock(id, u, stt);
  const r = A.state.units[id] || {};
  const steps = ['learn', 'practice', 'test'].map((s, i) => {
    const ok = E.stepAvailable(stt, s);
    const done = (s === 'learn' && r.learned) || (s === 'practice' && r.practiced) || (s === 'test' && r.passed);
    return `<div class="step ${ok ? '' : 'off'} ${done ? 'done' : ''}"><span>${done ? ic('check') : ok ? i + 1 : ic('lock')}</span>${STEP_AR[s]}</div>`;
  }).join('');

  const blocks = u.learn.map((b) => {
    if (b.kind === 'tip') return `<div class="tip"><b>${esc(b.title_ar)}</b><p>${nl2br(b.body_ar)}</p></div>`;
    const rows = (b.table || []).map((r2) => `<tr><td class="de-td">${de(r2[0])}</td><td>${esc(r2[1])}</td></tr>`).join('');
    const ex = (b.examples || []).map((e) => `<div class="ex">${de(e[0])}<small>${esc(e[1])}</small></div>`).join('');
    return `<section class="card pad rule"><h3>${esc(b.title_ar)}</h3><p>${nl2br(b.body_ar)}</p>${rows ? `<table>${rows}</table>` : ''}${ex}</section>`;
  }).join('');

  const vocab = u.vocab.map((v) => `<li><span class="vde">${speakBtn(v.de.replace(/^(der|die|das)\s/i, '$1 '))}<span class="de" dir="ltr">${deco(v.de)}</span></span><span class="var">${esc(v.ar)}</span>
      <small class="vex">${de(v.ex_de)} · ${esc(v.ex_ar)}</small></li>`).join('');

  render(shell(`
    <a class="back" href="#/path">${ic('back')} المسار</a>
    <section class="card pad">
      <div class="lvid">${u.level}</div><h1 class="h1">${esc(u.title_ar)}</h1><p class="de-h">${de(u.title_de)}</p>
      <p class="muted">${esc(u.goal_ar)}</p>
      <div class="steps">${steps}</div>
    </section>
    <h2 class="h2">1) تعلّمي</h2>
    ${blocks}
    <section class="card pad"><h3>الكلمات (${u.vocab.length})</h3><ul class="vocab">${vocab}</ul></section>
    <section class="card pad"><h3>نص للقراءة ${speakBtn(u.reading.de)}</h3><p class="reading">${de(u.reading.de)}</p>
      <details><summary>الترجمة</summary><p>${esc(u.reading.ar)}</p></details></section>
    ${paperCard(id, u, r)}
    <div class="actions-col">
      ${!r.learned ? `<button class="btn amber block big" data-act="learned" data-unit="${id}">خلّصت التعلّم، افتحي التمارين</button>` : ''}
      <button class="btn ${r.learned ? 'amber' : ''} block big" data-act="startRun" data-unit="${id}" data-mode="practice" ${E.stepAvailable(stt, 'practice') ? '' : 'disabled'}>${ic('pen')} 2) تمارين (${u.practice.length} سؤال)</button>
      <button class="btn block big ${r.practiced ? 'amber' : ''}" data-act="startRun" data-unit="${id}" data-mode="test" ${E.stepAvailable(stt, 'test') ? '' : 'disabled'}>${E.stepAvailable(stt, 'test') ? ic('check') : ic('lock')} 3) اختبار الوحدة (${u.test.length} سؤال)</button>
      ${!E.stepAvailable(stt, 'test') ? '<small class="muted center-t">الاختبار بيتفتح بعد ما تخلّصي التمارين.</small>' : ''}
      ${r.attempts ? `<small class="muted center-t num">محاولات الاختبار: ${r.attempts} · أفضل نتيجة: ${pct(r.best)}</small>` : ''}
    </div>
  `, 'path'));
}
function viewMock(id, u, stt) {
  const r = A.state.units[id] || {};
  const secRows = u.sections.map((s) => `<tr><td><b>${esc(s.title_ar)}</b><br><small class="muted">${de(s.title_de || '')}</small></td><td class="num">${s.minutes} د</td><td class="num">${s.items.length}</td><td class="num">${r.sections?.[s.id] != null ? pct(r.sections[s.id]) : '-'}</td></tr>`).join('');
  const tips = u.learn.map((b) => `<div class="tip"><b>${esc(b.title_ar)}</b><p>${nl2br(b.body_ar)}</p></div>`).join('');
  const hist = (r.history || []).slice(-5).reverse().map((h) => `<li><small class="muted num">${esc(h.day)}</small> <b class="num">${pct(h.score)}</b></li>`).join('');
  render(shell(`
    <a class="back" href="#/path">${ic('back')} المسار</a>
    <section class="card pad"><div class="lvid">${u.level}</div><h1 class="h1">${esc(u.title_ar)}</h1><p class="de-h">${de(u.title_de)}</p>
      <p class="muted">${esc(u.goal_ar)}</p></section>
    ${tips}
    <section class="card pad scroll"><h3>أقسام المحاكاة (${E.mockMinutes(u)} دقيقة)</h3>
      <table class="tbl"><thead><tr><th>القسم</th><th>الوقت</th><th>أسئلة</th><th>أفضل نتيجة</th></tr></thead><tbody>${secRows}</tbody></table>
      <p class="muted small">نجاحك هنا بيتحسب من ${pct(E.thresholdFor(settingsOf(A.user), u))} على المجموع. الوقت بيتحسب تلقائياً، ولما يخلص بتتسلّم الإجابات.</p></section>
    ${u.note_ar ? `<div class="note">${nl2br(u.note_ar)}</div>` : ''}
    ${hist ? `<section class="card pad"><h3>محاولاتك الأخيرة</h3><ul class="plain">${hist}</ul></section>` : ''}
    <div class="actions-col"><button class="btn amber block big" data-act="startRun" data-unit="${id}" data-mode="mock">${ic('clock')} ابدئي المحاكاة دلوقتي</button>
      <small class="muted center-t">اقعدي في مكان هادي، وجهّزي ورقة وقلم. الاستماع هنا بصوت الجهاز؛ الاستماع الحقيقي مع نماذج telc الرسمية.</small></div>`, 'path'));
}
actions.speak = (el) => { if (!speak(el.dataset.say)) toast('النطق مش متاح على الجهاز ده.'); };
actions.learned = (el) => {
  const id = el.dataset.unit, u = unitFor(id), day = E.today();
  E.markLearned(A.state, id);
  const added = E.addUnitCards(A.state, u, day);
  E.recordActivity(A.state, day, 10, 'lesson');
  touch(); logEv('unit_learned', { unit: id, cards: added });
  toast('برافو! اتفتحت التمارين، والكلمات اتضافت لمراجعتك.', 'ok');
  nav(`#/unit/${id}`);
};

/* ============================ الواجب الورقي ============================ */
function paperCard(id, u, r) {
  if (!u.paper) return '';
  const need = E.needsPaper(u), done = !!r.paper, read = hasRead(u);
  const pend = need && r.testPassed && !r.passed;
  return `<section class="card pad paper-card ${done ? 'done' : ''}">
    <h3>${ic('pen')} ${esc(u.paper.title_ar)} ${need ? '<span class="pill">إلزامي</span>' : '<span class="pill ok">اختياري</span>'}</h3>
    <p class="muted">${esc(u.paper.about_ar || 'اطبعي الورقة واكتبي بإيدك، وبعدين صوّريها وارفعيها للأستاذ.')}${u.paper.minutes ? ` (حوالي ${u.paper.minutes} دقيقة)` : ''}</p>
    ${pend ? '<div class="note">نجحتي في الاختبار. ناقصك تسلّمي الورقة عشان تتفتح الوحدة اللي بعدها.</div>' : ''}
    <div class="actions-col">
      <a class="btn block" href="#/paper/${id}">${ic('pen')} 1) افتحي الورقة واطبعيها</a>
      <label class="btn block ${done ? '' : 'amber'}" for="pimg-${id}">${ic('img')} 2) ارفعي صورة الورقة بعد الكتابة${done ? ' (مرة تانية)' : ''}</label>
      <input id="pimg-${id}" type="file" accept="image/*" hidden data-act="paperUpload" data-unit="${id}">
      ${read ? `<label class="btn block" for="pvoice-${id}">${ic('mic')} 3) سجّلي صوتك وانتي بتقري الجمل</label>
      <input id="pvoice-${id}" type="file" accept="audio/*" capture hidden data-act="voiceUpload" data-unit="${id}">` : ''}
    </div>
    <div id="pstat-${id}" class="muted small">${done ? `${ic('check')} اتسلّمت ${r.paperCount > 1 ? `(${r.paperCount} مرات)` : ''}` : 'لسه ما اتسلّمتش.'}</div>
  </section>`;
}
function viewPaper(id) {
  const u = unitFor(id);
  if (!u || !u.paper || status(id) === 'locked') return nav('#/path');
  render(`<main class="wrap paperwrap">
    <div class="noprint">
      <a class="back" href="#/unit/${id}">${ic('back')} رجوع للوحدة</a>
      <div class="actions-col"><button class="btn amber block big" data-act="printPaper">${ic('pen')} اطبعي الورقة</button>
      <small class="muted center-t">لو مفيش طابعة: اكتبي نفس الأسطر في كراسة، أو اعملي «حفظ كـPDF» من نافذة الطباعة.</small></div>
    </div>
    ${paperHtml(u, { name: A.user.name || '', date: new Date().toLocaleDateString('de-DE') })}
  </main>`);
}
actions.printPaper = () => { try { window.print(); } catch { toast('الطباعة مش متاحة هنا. افتحي المنصة من المتصفح.'); } };
async function sendFile(el, { kind, blob, ext, ctype, prompt, id, label }) {
  const stat = document.getElementById(`${label}-${id}`);
  if (stat) stat.textContent = 'بنرفع…';
  const path = await A.store.uploadFile(A.user.id, blob, ext, ctype);
  return await A.store.createSubmission({ student_id: A.user.id, kind, unit_id: id, prompt, body: '', image_path: path });
}
actions.paperUpload = async (el) => {
  const f = el.files?.[0]; if (!f) return;
  const id = el.dataset.unit, u = unitFor(id);
  try {
    const blob = await compressImage(f);
    await sendFile(el, { kind: 'homework', blob, ext: 'jpg', ctype: 'image/jpeg', prompt: paperPrompt(u), id, label: 'pstat' });
    const info = E.submitPaper(A.state, id, E.today());
    E.recordActivity(A.state, E.today(), 20, 'write'); touch();
    logEv('paper_submitted', { unit: id });
    toast(info.unlocked ? 'اتسلّمت الورقة واتفتحت الوحدة اللي بعدها 🎉' : 'اتسلّمت الورقة للأستاذ ✔', 'ok');
    nav(`#/unit/${id}`);
  } catch (e) { const stat = document.getElementById(`pstat-${id}`); if (stat) stat.textContent = `تعذّر الرفع: ${e.message}`; }
  el.value = '';
};
actions.voiceUpload = async (el) => {
  const f = el.files?.[0]; if (!f) return;
  const id = el.dataset.unit, u = unitFor(id);
  if (f.size > 20 * 1024 * 1024) return toast('التسجيل كبير قوي. سجّلي أقل من 3 دقايق.');
  try {
    const ext = (f.name.split('.').pop() || 'm4a').toLowerCase().slice(0, 5);
    await sendFile(el, { kind: 'voice', blob: f, ext, ctype: f.type || 'audio/mp4', prompt: `تسجيل صوتي · ${u.title_ar}`, id, label: 'pstat' });
    E.recordActivity(A.state, E.today(), 10, 'speak'); touch();
    logEv('voice_submitted', { unit: id, kb: Math.round(f.size / 1024) });
    toast('اتبعت تسجيلك للأستاذ ✔', 'ok');
    const stat = document.getElementById(`pstat-${id}`); if (stat) stat.textContent = 'اتبعت التسجيل ✔';
  } catch (e) { toast(`تعذّر الرفع: ${e.message}`); }
  el.value = '';
};

/* ============================ التمارين والاختبار ============================ */
function prepare(ex0, mode) {
  const ex = JSON.parse(JSON.stringify(ex0));
  if (ex.type === 'mcq' && !ex.fixed) {
    const idx = E.shuffle(ex.options.map((_, i) => i));
    ex.answer = idx.indexOf(ex.answer);
    ex.options = idx.map((i) => ex0.options[i]);
  }
  if (ex.type === 'match') ex.rights = E.shuffle(ex.pairs.map((p) => p.r));
  if (ex.type === 'order') {
    let pool = E.shuffle(ex.words), tries = 0;
    while (pool.join(' ') === ex.answer && tries++ < 5) pool = E.shuffle(ex.words);
    ex.pool = pool;
  }
  return ex;
}
let clockId = null;
function stopClock() { if (clockId) { clearInterval(clockId); clockId = null; } }
function tick() {
  const r = A.run;
  if (!r || r.mode !== 'mock' || r.done) return stopClock();
  const left = Math.max(0, Math.round((r.deadline - Date.now()) / 1000));
  const el = document.getElementById('clk');
  if (el) { el.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`; el.parentElement.classList.toggle('low', left <= 300); }
  if (left === 0) { toast('انتهى الوقت. بنسلّم إجاباتك.'); stopClock(); finishRun(); }
}
actions.startRun = (el) => {
  const id = el.dataset.unit, mode = el.dataset.mode, u = unitFor(id);
  const texts = u.texts || {};
  const withText = (e) => (e.passage_id && texts[e.passage_id] ? { ...e, passage: texts[e.passage_id] } : e);
  let list;
  if (mode === 'mock') list = E.mockItems(u).map((e) => ({ ...prepare(withText(e), mode), sec: e._sec }));
  else { list = (mode === 'test' ? u.test : u.practice).map((e) => prepare(withText(e), mode)); if (mode === 'test') list = E.shuffle(list); }
  stopClock();
  A.run = { unitId: id, mode, queue: list, i: 0, results: [], cur: {}, done: null, total: list.length, startedAt: Date.now() };
  if (mode === 'mock') { A.run.deadline = Date.now() + E.mockMinutes(u) * 60000; clockId = setInterval(tick, 1000); }
  nav(`#/run/${id}/${mode}`);
};

function viewRun(id, mode) {
  const r = A.run;
  if (!r || r.unitId !== id || r.mode !== mode) return nav(`#/unit/${id}`);
  if (r.done) return renderRunDone();
  const ex = r.queue[r.i], cur = r.cur, n = r.i + 1;
  const fb = cur.result;
  const isExam = r.mode === 'test' || r.mode === 'mock';
  const secTitle = r.mode === 'mock' ? (unitFor(id).sections.find((s) => s.id === ex.sec)?.title_ar || '') : '';
  let body = '';
  const dis = fb ? 'disabled' : '';

  if (ex.type === 'mcq') {
    body = `<div class="opts">${ex.options.map((o, i) => `<button class="opt ${cur.sel === i ? 'sel' : ''} ${fb ? (i === ex.answer ? 'right' : cur.sel === i ? 'wrongsel' : '') : ''}" data-act="pick" data-i="${i}" ${dis} dir="auto">${esc(o)}</button>`).join('')}</div>`;
  } else if (ex.type === 'fill') {
    body = `<input id="ans" class="ans" dir="ltr" lang="de" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" data-enter="check" value="${esc(cur.text || '')}" ${dis} placeholder="اكتبي هنا">${specialBar('ans')}`;
  } else if (ex.type === 'order') {
    const used = cur.order || [];
    body = `<div class="line" dir="ltr">${used.length ? used.map((pi, k) => `<button class="chipw used" data-act="unorder" data-k="${k}" ${dis}>${esc(ex.pool[pi])}</button>`).join('') : '<span class="hint">اضغطي على الكلمات بالترتيب</span>'}</div>
      <div class="pool" dir="ltr">${ex.pool.map((w, pi) => `<button class="chipw ${used.includes(pi) ? 'gone' : ''}" data-act="order" data-pi="${pi}" ${used.includes(pi) || fb ? 'disabled' : ''}>${esc(w)}</button>`).join('')}</div>`;
  } else if (ex.type === 'cloze') {
    const gapSel = (i) => { const g = ex.gaps[i]; if (!g) return ''; const opts = g.options || ex.bank || [];
      const cls = fb ? (E.norm(cur.cloze?.[i] ?? '') === E.norm(g.answer) ? 'right' : 'wrongsel') : '';
      return `<select class="gap ${cls}" data-act="clozesel" data-i="${i}" ${dis} aria-label="الفراغ ${i + 1}"><option value="">${i + 1}</option>${opts.map((o) => `<option value="${esc(o)}" ${cur.cloze?.[i] === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`; };
    body = `${ex.bank ? `<div class="bank" dir="ltr" lang="de">${ex.bank.map((w) => `<span>${esc(w)}</span>`).join('')}</div>` : ''}<div class="cloze" dir="ltr" lang="de">${esc(ex.text).replace(/\[(\d+)\]/g, (m, k) => gapSel(Number(k) - 1)).replace(/\n/g, '<br>')}</div>`;
  } else if (ex.type === 'match') {
    body = `<div class="match">${ex.pairs.map((p, i) => `<div class="mrow"><span class="de" dir="ltr">${esc(p.l)}</span>
      <select data-act="matchsel" data-i="${i}" ${dis}><option value="">اختاري…</option>${ex.rights.map((x) => `<option value="${esc(x)}" ${cur.match?.[i] === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></div>`).join('')}</div>`;
  }

  const maxPlays = ex.plays || 2, plays = cur.plays || 0;
  const listenHtml = ex.listen ? `<div class="card pad listen">${ttsOK() ? `<button class="btn amber big" data-act="listenplay" ${plays >= maxPlays ? 'disabled' : ''}>${ic('speaker')} استمعي (${Math.max(0, maxPlays - plays)} مرة متبقية)</button><small class="muted">ركّزي في الأرقام والأسماء والأوقات.</small>` : `<p class="muted">الصوت الألماني مش متاح على جهازك. اقرأي النص بدل الاستماع:</p><p>${de(ex.listen)}</p>`}</div>` : '';
  const sayBtn = ex.say ? (speakBtn(ex.say, 'big-spk') || '') : '';
  const prompt = ex.say && !sayBtn && ex.fallback_ar ? `${esc(ex.q)} <b>(${esc(ex.fallback_ar)})</b>` : esc(ex.q);
  const showFb = fb && r.mode === 'practice';
  const fbClass = fb ? { ok: 'ok', almost: 'almost', wrong: 'bad' }[fb.status] : '';
  const fbText = fb ? { ok: 'صح! 👏', almost: 'قريب جداً', wrong: 'مش دقيق' }[fb.status] : '';

  render(`
  <header class="runtop"><a class="x" href="#/unit/${id}" data-act="quit" aria-label="خروج">✕</a>${bar(r.i / r.total)}<small class="num">${Math.min(n, r.total)}/${r.total}</small>${r.mode === 'mock' ? `<span class="clock">${ic('clock')}<b id="clk" class="num">--:--</b></span>` : ''}</header>
  <main class="wrap run">
    <p class="modetag">${r.mode === 'mock' ? esc(secTitle) : r.mode === 'test' ? 'اختبار الوحدة' : ex._retry ? 'تاني مرة، ركّزي' : 'تمرين'}</p>
    ${ex.passage ? `<div class="card pad passage">${isExam ? '' : speakBtn(ex.passage)}<p><span class="de" dir="ltr" lang="de">${nl2br(ex.passage)}</span></p></div>` : ''}
    ${listenHtml}
    <h2 class="q" dir="auto">${prompt} ${sayBtn}</h2>
    ${body}
    ${showFb ? `<div class="fb ${fbClass}" role="status"><b>${fbText}</b>${fb.status !== 'ok' ? `<p>الإجابة الصحيحة: ${correctShow(ex)}</p>` : ''}${fb.note ? `<p class="why">${esc(fb.note)}</p>` : ''}${ex.listen ? `<p class="why">نص الاستماع: ${de(ex.listen)}</p>` : ''}
      ${aiOn() && fb.status !== 'ok' ? '<button class="btn sm" data-act="aiExplain">اشرحيلي بالمصري (ذكاء اصطناعي)</button><div id="aiexp"></div>' : ''}</div>` : ''}
    <div class="runbtns">${fb && r.mode === 'practice' ? `<button class="btn amber block big" data-act="next">${r.i + 1 >= r.queue.length ? 'شوفي النتيجة' : 'التالي'}</button>` : `<button class="btn amber block big" data-act="check">${isExam ? 'التالي' : 'تحقق'}</button>${r.mode === 'mock' ? '<button class="btn block" data-act="skip">تخطّي السؤال</button>' : ''}`}</div>
  </main>`);
  if (ex.type === 'fill' && !fb) document.getElementById('ans')?.focus({ preventScroll: true });
  if (r.mode === 'mock') tick();
  if (ex.say && !fb) setTimeout(() => speak(ex.say), 250);
}
function correctShow(ex) {
  if (ex.type === 'mcq') return `<span dir="auto">${esc(ex.options[ex.answer])}</span>`;
  if (ex.type === 'match') return ex.pairs.map((p) => `${de(p.l)} = ${esc(p.r)}`).join(' · ');
  if (ex.type === 'cloze') return ex.gaps.map((g, i) => `${i + 1}) ${de(g.answer)}`).join(' · ');
  return de(ex.answer);
}
actions.quit = (el, e) => { if (A.run && A.run.results.length && !A.run.done && !confirm('لو خرجتي دلوقتي هتضيع نتيجة المحاولة دي. تخرجي؟')) e.preventDefault(); else { stopClock(); A.run = null; } };
actions.pick = (el) => { A.run.cur.sel = Number(el.dataset.i); viewRun(A.run.unitId, A.run.mode); };
actions.order = (el) => { const c = A.run.cur; (c.order ||= []).push(Number(el.dataset.pi)); viewRun(A.run.unitId, A.run.mode); };
actions.unorder = (el) => { A.run.cur.order.splice(Number(el.dataset.k), 1); viewRun(A.run.unitId, A.run.mode); };
actions.matchsel = (el) => { const c = A.run.cur; (c.match ||= [])[Number(el.dataset.i)] = el.value; };
actions.clozesel = (el) => { const c = A.run.cur; (c.cloze ||= [])[Number(el.dataset.i)] = el.value; };
actions.listenplay = () => { const r = A.run, ex = r.queue[r.i], max = ex.plays || 2; if ((r.cur.plays || 0) >= max) return; r.cur.plays = (r.cur.plays || 0) + 1; speak(ex.listen); viewRun(r.unitId, r.mode); };
document.addEventListener('input', (e) => { if (e.target.id === 'ans' && A.run) A.run.cur.text = e.target.value; });
actions.ins = (el) => { const t = document.getElementById(el.dataset.target); if (t) insertAtCursor(t, el.dataset.ch); };

function readAnswer(ex) {
  const c = A.run.cur;
  if (ex.type === 'mcq') return c.sel ?? null;
  if (ex.type === 'fill') { const v = (document.getElementById('ans')?.value ?? c.text ?? '').trim(); return v || null; }
  if (ex.type === 'order') return c.order?.length === ex.pool.length ? c.order.map((i) => ex.pool[i]) : null;
  if (ex.type === 'match') { const m = ex.pairs.map((_, i) => c.match?.[i]); return m.every(Boolean) ? m : null; }
  if (ex.type === 'cloze') { const m = ex.gaps.map((_, i) => c.cloze?.[i] || ''); return m.every(Boolean) || (A.run.mode === 'mock' && m.some(Boolean)) ? m : null; }
  return null;
}
actions.check = () => {
  const r = A.run; if (!r || r.done) return;
  const ex = r.queue[r.i];
  const ans = readAnswer(ex);
  if (ans == null) return toast(ex.type === 'order' ? 'رتّبي كل الكلمات الأول.' : ex.type === 'match' ? 'وصّلي كل الأزواج.' : ex.type === 'cloze' ? 'املي كل الفراغات الأول.' : 'اختاري أو اكتبي إجابة الأول.');
  const g = E.grade(ex, ans);
  r.cur.result = g; r.cur.ans = ans;
  if (!ex._retry) r.results.push({ id: ex.id, score: g.score, status: g.status, given: Array.isArray(ans) ? ans.join(' ') : ans, q: ex.q, sec: ex.sec, w: r.mode === 'mock' ? E.weightOf(ex) : 1 });
  if (g.status === 'wrong' && !ex._retry && r.mode === 'practice') r.queue.push({ ...ex, _retry: true });
  if (r.mode === 'test' || r.mode === 'mock') { r.wrongs = r.wrongs || []; if (g.status !== 'ok') r.wrongs.push({ ex, ans, g }); return actions.next(); }
  viewRun(r.unitId, r.mode);
};
actions.skip = () => {
  const r = A.run; if (!r || r.done || r.mode !== 'mock') return;
  const ex = r.queue[r.i];
  r.results.push({ id: ex.id, score: 0, status: 'wrong', given: '', q: ex.q, sec: ex.sec, w: E.weightOf(ex) });
  (r.wrongs ||= []).push({ ex, ans: '', g: { score: 0, status: 'wrong', note: '' } });
  actions.next();
};
actions.next = () => {
  const r = A.run;
  r.i++; r.cur = {};
  if (r.i >= r.queue.length) return finishRun();
  viewRun(r.unitId, r.mode);
};
actions.aiExplain = async (el) => {
  const r = A.run, ex = r.queue[r.i], box = document.getElementById('aiexp');
  el.disabled = true; box.textContent = '...';
  try {
    const d = await A.store.ai('explain', { question: ex.q + (ex.passage ? ` (${ex.passage})` : ''), given: Array.isArray(r.cur.ans) ? r.cur.ans.join(' ') : String(ex.options && typeof r.cur.ans === 'number' ? ex.options[r.cur.ans] : r.cur.ans), correct: ex.type === 'mcq' ? ex.options[ex.answer] : ex.answer });
    box.innerHTML = `<p class="ai">${nl2br(d.answer)}</p>`; logEv('ask_ai', { kind: 'explain', unit: r.unitId });
  } catch (e) { box.textContent = e.message; }
};

function finishRun() {
  const r = A.run, day = E.today();
  stopClock();
  if (r.mode === 'mock') {
    // أسئلة لم تُجب (انتهى الوقت): صفر
    for (const ex of r.queue.slice(r.i)) { r.results.push({ id: ex.id, score: 0, status: 'wrong', given: '', q: ex.q, sec: ex.sec, w: E.weightOf(ex) }); (r.wrongs ||= []).push({ ex, ans: '', g: { score: 0, status: 'wrong', note: '' } }); }
  }
  const score = E.averageScore(r.results);
  let xp = 0, passed = null, info = null;
  if (r.mode === 'mock') {
    const u = unitFor(r.unitId), secs = E.sectionScores(r.results);
    info = E.finishMock(A.state, r.unitId, score, secs, settingsOf(A.user), day, u);
    passed = info.passed; xp = passed ? 100 : 30;
    E.recordActivity(A.state, day, xp, 'lesson');
    touch();
    logEv('mock_result', { unit: r.unitId, score: Math.round(score * 100) / 100, passed, xp, secs: Math.round((Date.now() - r.startedAt) / 1000), sections: Object.fromEntries(Object.entries(secs).map(([k, v]) => [k, Math.round(v.score * 100) / 100])) });
    logEv('answers', { unit: r.unitId, mode: 'mock', items: r.results.map((x) => ({ id: x.id, s: x.score })) });
    r.done = { score, xp, passed, threshold: info.threshold, sections: secs };
    return renderRunDone();
  }
  if (r.mode === 'practice') {
    const first = (A.state.units[r.unitId]?.practice_runs || 0) === 0;
    xp = Math.round(r.results.reduce((s, x) => s + x.score, 0) * (first ? 10 : 2));
    E.finishPractice(A.state, r.unitId, score);
    E.recordActivity(A.state, day, xp, 'lesson');
  } else {
    const wasPassed = !!A.state.units[r.unitId]?.passed;
    info = E.finishTest(A.state, r.unitId, score, settingsOf(A.user), day, unitFor(r.unitId));
    passed = info.passed;
    xp = passed && !wasPassed ? 50 : passed ? 5 : 5;
    E.recordActivity(A.state, day, xp, 'lesson');
  }
  touch();
  logEv(r.mode === 'test' ? 'test_result' : 'practice_done', { unit: r.unitId, score: Math.round(score * 100) / 100, passed, xp, secs: Math.round((Date.now() - r.startedAt) / 1000) });
  logEv('answers', { unit: r.unitId, mode: r.mode, items: r.results.map((x) => ({ id: x.id, s: x.score })) });
  r.done = { score, xp, passed, threshold: info?.threshold, pendingPaper: !!info?.pendingPaper };
  renderRunDone();
}
function renderRunDone() {
  const r = A.run, d = r.done, id = r.unitId, u = unitFor(id);
  const nextU = E.nextUnit(A.curriculum, A.state, settingsOf(A.user));
  const isExam = r.mode === 'test' || r.mode === 'mock';
  const wrongs = isExam ? (r.wrongs || []) : r.results.filter((x) => x.status !== 'ok');
  let title, msg;
  if (r.mode === 'mock') {
    title = d.passed ? 'عدّيتي المحاكاة! 🎉' : 'لسه مش عدّيتي، وده طبيعي في أول محاولات';
    msg = d.passed ? `نتيجتك ${pct(d.score)} والمطلوب ${pct(d.threshold)}.` : `نتيجتك ${pct(d.score)} والمطلوب ${pct(d.threshold)}. شوفي القسم الأضعف وراجعي وحدته.`;
  } else if (r.mode === 'test') {
    title = d.passed ? 'عدّيتي الاختبار! 🎉' : 'لسه مش عدّيتي، قربتي';
    msg = d.passed ? (d.pendingPaper ? `نتيجتك ${pct(d.score)}. ناقصك تسلّمي الورقة (صورة واجبك الورقي) عشان تتفتح الوحدة اللي بعدها.` : `نتيجتك ${pct(d.score)}، والوحدة اللي بعدها اتفتحت.`) : `نتيجتك ${pct(d.score)}، والمطلوب ${pct(d.threshold)}. راجعي الغلطات وجرّبي تاني.`;
  } else { title = 'خلّصتي التمارين'; msg = `نتيجتك ${pct(d.score)}. ${d.score >= 0.75 ? 'جاهزة للاختبار.' : 'كرري التمارين لو حابة قبل الاختبار.'}`; }
  const items = isExam
    ? wrongs.map((w) => `<li><b dir="auto">${esc(w.ex.q)}</b><br>إجابتك: ${de(Array.isArray(w.ans) ? w.ans.join(' ') : w.ex.type === 'mcq' ? w.ex.options[w.ans] : w.ans)}<br>الصح: ${correctShow(w.ex)}${w.g.note ? `<br><small>${esc(w.g.note)}</small>` : ''}</li>`).join('')
    : '';
  render(`<main class="wrap done"><section class="card pad center-t"><div class="score ${d.passed === false ? 'low' : ''}"><b class="num">${pct(d.score)}</b></div>
    <h1>${title}</h1><p>${msg}</p><p class="xpgain">+${d.xp} نقطة</p></section>
    ${r.mode === 'mock' ? `<section class="card pad"><h3>نتيجتك في كل قسم</h3><ul class="plain secs">${u.sections.map((s) => { const v = d.sections[s.id]; return `<li><span>${esc(s.title_ar)}</span><b class="num ${v && v.score >= d.threshold ? 'okc' : 'errc'}">${v ? pct(v.score) : '-'}</b>${bar(v ? v.score : 0)}</li>`; }).join('')}</ul></section>` : ''}
    ${items ? `<section class="card pad"><h3>راجعي الغلطات</h3><ul class="wrongs">${items}</ul></section>` : ''}
    <div class="actions-col">
      ${isExam && d.passed && d.pendingPaper ? `<a class="btn amber block big" href="#/unit/${id}">سلّمي الورقة</a>` : ''}
      ${isExam && d.passed && !d.pendingPaper && nextU ? `<a class="btn amber block big" href="#/unit/${nextU.id}">للوحدة الجاية</a>` : ''}
      ${r.mode === 'practice' ? `<button class="btn amber block big" data-act="startRun" data-unit="${id}" data-mode="test">ابدئي الاختبار</button>` : ''}
      <button class="btn block big" data-act="startRun" data-unit="${id}" data-mode="${r.mode}">${isExam ? 'حاولي تاني' : 'كرري التمارين'}</button>
      <a class="btn block" href="#/unit/${id}" data-act="clearRun">رجوع للوحدة: ${esc(u.title_ar)}</a>
    </div></main>`);
}
actions.clearRun = () => { A.run = null; };

/* ============================ مراجعة الكلمات (لايتنر) ============================ */
function cardInfo(cid) {
  const [uid, i] = cid.split(':'); const u = unitFor(uid); return { v: u.vocab[Number(i)], unit: u };
}
function viewReview() {
  const st = A.state, day = E.today();
  if (!A.rev) {
    const due = E.dueCards(st, day).slice(0, 15);
    A.rev = { ids: due, i: 0, flip: false, ok: 0, bad: 0, done: false, total: due.length };
  }
  const rv = A.rev;
  if (!rv.total) {
    const boxes = E.cardCounts(st), all = Object.keys(st.cards).length;
    const nextDue = Object.values(st.cards).map((c) => c.due).sort()[0];
    A.rev = null;
    return render(shell(`<h1 class="h1">كلماتي</h1><section class="card pad center-t"><h2>${all ? 'مفيش كلمات مستحقة دلوقتي ✅' : 'لسه ما عندكيش كلمات'}</h2>
      <p class="muted">${all ? `عندك ${all} كلمة في صندوق المراجعة${nextDue ? `. الجاية بتستحق ${nextDue}` : ''}.` : 'الكلمات بتتضاف أول ما تخلّصي «تعلّمي» في أي وحدة.'}</p>
      ${all ? `<div class="boxes">${boxes.map((n, i) => `<div><b class="num">${n}</b><small>صندوق ${i}</small></div>`).join('')}</div>` : ''}</section>`, 'review'));
  }
  if (rv.done) {
    return render(shell(`<section class="card pad center-t"><div class="score"><b class="num">${rv.ok}/${rv.total}</b></div><h1>خلّصتي المراجعة</h1>
      <p>عرفتي ${rv.ok} وفاضل ${rv.bad} هتتكرر النهارده.</p><p class="xpgain">+${rv.ok * 2} نقطة</p>
      <a class="btn amber block big" href="#/" data-act="clearRev">رجوع</a></section>`, 'review'));
  }
  const { v } = cardInfo(rv.ids[rv.i]);
  render(shell(`
    <div class="row between"><small class="muted">كلمة ${rv.i + 1} من ${rv.total}</small>${bar(rv.i / rv.total)}</div>
    <section class="card flash ${rv.flip ? 'flip' : ''}" data-act="flip" role="button" tabindex="0">
      <div class="face">${speakBtn(v.de)}<div class="big-de">${deco(v.de)}</div>${rv.flip ? `<div class="ar">${esc(v.ar)}</div><div class="exs">${de(v.ex_de)}<small>${esc(v.ex_ar)}</small></div>` : '<small class="muted">اضغطي عشان تشوفي المعنى</small>'}</div>
    </section>
    <div class="grid2 ${rv.flip ? '' : 'hide-v'}">
      <button class="btn big bad" data-act="rate" data-ok="0">لسه مش حافظاها</button>
      <button class="btn big good" data-act="rate" data-ok="1">عرفتها</button>
    </div>`, 'review'));
}
actions.flip = () => { A.rev.flip = !A.rev.flip; viewReview(); };
actions.rate = (el) => {
  const rv = A.rev, ok = el.dataset.ok === '1', day = E.today(), cid = rv.ids[rv.i];
  E.reviewCard(A.state, cid, ok, day);
  if (ok) rv.ok++; else { rv.bad++; }
  if (!ok && !rv.ids.slice(rv.i + 1).includes(cid)) { rv.ids.push(cid); rv.total = rv.ids.length; }
  rv.i++; rv.flip = false;
  if (rv.i >= rv.ids.length) {
    rv.done = true;
    E.recordActivity(A.state, day, rv.ok * 2, 'review');
    logEv('review_done', { ok: rv.ok, bad: rv.bad });
  }
  touch(); viewReview();
};
actions.clearRev = () => { A.rev = null; };

/* ============================ الكتابة والواجبات ============================ */
let wImage = null, wTask = null, wSel = 'unit', wStart = null, wTimer = null;
const REG_AR = { formal: 'رسمية (Sie)', informal: 'غير رسمية (du)' };

// مهمة الكتابة الحالية: من الوحدة (task أو prompt قديم) أو من بنك مهام الامتحان
function taskFor(sel, u) {
  if (sel !== 'unit') {
    const b = (A.bank || []).find((x) => x.id === sel);
    if (b) return { ...b, exam: true, unit: null, checklist_ar: b.checklist_ar || [] };
  }
  if (!u) return { title_ar: 'كتابة حرة', free: true, checklist_ar: [], points: [] };
  const w = u.writing;
  if (w.task) return { ...w.task, title_ar: w.task.title_ar || w.prompt_ar, example_de: w.example_de, checklist_ar: w.checklist_ar, exam: true, unit: u.id, prompt_ar: w.prompt_ar };
  return { title_ar: w.prompt_ar, example_de: w.example_de, checklist_ar: w.checklist_ar, points: [], unit: u.id, prompt_ar: w.prompt_ar };
}
function taskHtml(t) {
  if (t.free) return '<h3>اكتبي بحرية جمل بالألماني</h3>';
  const pts = (t.points || []).map((p, i) => `<li><b>${i + 1}.</b> ${p.text_de ? de(p.text_de) : ''}<small>${esc(p.text_ar)}</small></li>`).join('');
  const meta = [t.register ? REG_AR[t.register] : '', t.min_words ? `${t.min_words}+ كلمة` : '', t.time_min ? `${t.time_min} دقيقة` : ''].filter(Boolean);
  return `${t.exam ? '<p class="modetag">مهمة على نمط الامتحان</p>' : t.unit ? '<p class="modetag">من وحدتك</p>' : ''}
    <h3>${esc(t.title_ar)}</h3>
    ${t.situation_de ? `<div class="situation">${de(t.situation_de)}${t.situation_ar ? `<details><summary>الترجمة</summary><p>${esc(t.situation_ar)}</p></details>` : ''}</div>` : ''}
    ${pts ? `<p class="muted small">لازم تغطّي كل النقاط دي:</p><ol class="leit">${pts}</ol>` : ''}
    ${meta.length ? `<div class="metas">${meta.map((m) => `<span class="pill">${esc(m)}</span>`).join('')}</div>` : ''}
    ${t.example_de || (t.checklist_ar || []).length ? `<details><summary>مثال وقائمة مراجعة</summary>${t.example_de ? `<p class="example"><span class="de" dir="ltr">${nl2br(t.example_de)}</span></p>` : ''}<ul class="check">${(t.checklist_ar || []).map((c) => `<li>${esc(c)}</li>`).join('')}</ul></details>` : ''}`;
}
function updateLive() {
  const ta = document.getElementById('wtext'), box = document.getElementById('wlive');
  if (!ta || !box) { clearInterval(wTimer); wTimer = null; return; }
  const t = wTask || {}, r = E.writingChecks(ta.value, t);
  const show = t.exam || t.min_words || (t.points || []).length;
  const clock = wStart && t.time_min ? (() => { const sec = Math.floor((Date.now() - wStart) / 1000), left = t.time_min * 60 - sec; return `<span class="clock ${left < 300 ? 'low' : ''}">${ic('clock')} <b class="num">${left >= 0 ? '' : '-'}${Math.floor(Math.abs(left) / 60)}:${String(Math.abs(left) % 60).padStart(2, '0')}</b></span>`; })() : '';
  box.innerHTML = `<div class="row between"><small class="muted">عدد الكلمات: <b class="num">${r.words}</b></small>${clock}</div>${show ? `<ul class="live">${r.checks.map((c) => `<li class="${c.ok ? 'ok' : ''} ${c.soft ? 'soft' : ''}"><i>${c.ok ? '✓' : '○'}</i>${esc(c.label_ar)}</li>`).join('')}</ul><small class="muted">الفحص الآلي تقريبي (بيدوّر على كلمات مفتاحية). الأستاذ هو اللي بيقيّم فعلاً.</small>` : ''}`;
}
async function viewWrite() {
  const st = A.state, s = settingsOf(A.user);
  const nu = E.nextUnit(A.curriculum, st, s);
  // موضوع الكتابة: من الوحدة الحالية، أو آخر وحدة نجحت
  const lastPassed = unitIds().filter((id) => status(id) === 'passed' && unitFor(id).kind !== 'mock').pop();
  const uid = nu && st.units[nu.id]?.learned && unitFor(nu.id).kind !== 'mock' ? nu.id : (lastPassed || (nu && unitFor(nu.id).kind !== 'mock' ? nu.id : null));
  const u = uid ? unitFor(uid) : null;
  if (wSel !== 'unit' && !(A.bank || []).some((x) => x.id === wSel)) wSel = 'unit';
  wTask = taskFor(wSel, u); wImage = null; wStart = null;
  const opts = `<option value="unit" ${wSel === 'unit' ? 'selected' : ''}>${u ? `من وحدتك: ${esc(u.title_ar)}` : 'كتابة حرة'}</option>${(A.bank || []).map((b) => `<option value="${esc(b.id)}" ${wSel === b.id ? 'selected' : ''}>تدريب امتحان: ${esc(b.title_ar)}</option>`).join('')}`;
  render(shell(`
    <h1 class="h1">كتابتي</h1>
    <section class="card pad">
      ${(A.bank || []).length ? `<label class="wsel">اختاري مهمة الكتابة<select id="wtask" data-act="wpick">${opts}</select></label>` : ''}
      ${taskHtml(wTask)}
      <textarea id="wtext" dir="ltr" lang="de" rows="9" autocapitalize="sentences" spellcheck="false" placeholder="اكتبي هنا بالألماني…"></textarea>
      ${specialBar('wtext')}
      <div id="wlive" class="wlive"></div>
      <div class="row gap">
        <label class="btn" for="wimg">${ic('img')} صورة واجب (اختياري)</label><input id="wimg" type="file" accept="image/*" hidden>
        <span id="wimgname" class="muted small"></span>
      </div>
      <button class="btn amber block big" data-act="submitWriting">إرسال للأستاذ</button>
      <div id="wresult"></div>
    </section>
    ${aiOn() ? `<section class="card pad"><h3>${ic('spark')} عندك سؤال في الألماني؟</h3><textarea id="askq" rows="2" placeholder="مثلاً: إمتى أستخدم die وإمتى das؟"></textarea><button class="btn block" data-act="askAI">اسألي</button><div id="askres"></div></section>` : ''}
    <h2 class="h2">شغلي السابق</h2><div id="mysubs" class="subs"><p class="muted">بنحمّل…</p></div>`, 'write'));
  document.getElementById('wimg').addEventListener('change', (e) => {
    wImage = e.target.files[0] || null; document.getElementById('wimgname').textContent = wImage ? wImage.name : '';
  });
  document.getElementById('wtext').addEventListener('input', () => { if (!wStart) wStart = Date.now(); updateLive(); });
  updateLive(); clearInterval(wTimer); wTimer = setInterval(updateLive, 1000);
  loadMySubs();
}
actions.wpick = (el) => { wSel = el.value; viewWrite(); };
async function loadMySubs() {
  const box = document.getElementById('mysubs');
  try {
    const subs = await A.store.listSubmissions({ studentId: A.user.id });
    if (!subs.length) { box.innerHTML = '<p class="muted">لسه ما بعتيش حاجة.</p>'; return; }
    const seen = new Set(A.state.seen || []);
    const html = await Promise.all(subs.map(async (x) => {
      const img = x.image_path ? await A.store.imageUrl(x.image_path).catch(() => null) : null;
      return subHtml(x, img, 'student');
    }));
    box.innerHTML = html.join('');
    const fresh = subs.filter((x) => x.status === 'reviewed' && !seen.has(x.id));
    if (fresh.length) { A.state.seen = [...seen, ...fresh.map((x) => x.id)]; touch(); }
  } catch (e) { box.innerHTML = `<p class="err">تعذّر تحميل شغلك: ${esc(e.message)}</p>`; }
}
actions.submitWriting = async (el) => {
  const text = document.getElementById('wtext').value.trim();
  if (text.length < 3 && !wImage) return toast('اكتبي حاجة الأول، أو ارفقي صورة.');
  const t = wTask || {}, rep = E.writingChecks(text, t);
  el.disabled = true; const res = document.getElementById('wresult'); res.innerHTML = '<p class="muted">بنرسل…</p>';
  const mins = wStart ? Math.round((Date.now() - wStart) / 60000) : null;
  const prompt = [t.exam ? 'امتحان · ' : '', t.title_ar || 'كتابة حرة'].join('') +
    (t.situation_de ? `\n${t.situation_de}` : '') + ((t.points || []).length ? '\n' + t.points.map((p, i) => `${i + 1}. ${p.text_de || p.text_ar}`).join('\n') : '') +
    (t.exam ? `\n[${rep.words} كلمة${mins != null ? ` · ${mins} د` : ''}]` : '');
  try {
    let path = null;
    if (wImage) path = await A.store.uploadImage(A.user.id, await compressImage(wImage));
    const sub = await A.store.createSubmission({ student_id: A.user.id, kind: wImage ? 'homework' : 'writing', unit_id: t.unit || null, prompt, body: text, image_path: path });
    const day = E.today(); A.state.writing = (A.state.writing || 0) + 1;
    E.recordActivity(A.state, day, t.exam ? 25 : 15, 'write'); touch();
    logEv('writing_submitted', { unit: t.unit || null, chars: text.length, words: rep.words, exam: !!t.exam, mins, image: !!path });
    res.innerHTML = '<p class="okmsg">اتبعت للأستاذ ✔ هيراجعه ويرد عليكي.</p>';
    document.getElementById('wtext').value = ''; wStart = null; updateLive();
    if (aiOn() && text.length >= 3) {
      res.insertAdjacentHTML('beforeend', '<p class="muted" id="aiwait">بنجهّز تصحيح مبدئي…</p>');
      try { const d = await A.store.ai('correct', { text, prompt: t.title_ar || '', submission_id: sub.id }); document.getElementById('aiwait').remove(); res.insertAdjacentHTML('beforeend', aiFbHtml(d.feedback)); }
      catch (e) { const w = document.getElementById('aiwait'); if (w) w.textContent = e.code === 'limit' ? e.message : 'التصحيح الآلي مش متاح دلوقتي، والأستاذ هيراجع شغلك.'; }
    }
    wImage = null; el.disabled = false; loadMySubs();
  } catch (e) { res.innerHTML = `<p class="err">${esc(e.message)}</p>`; el.disabled = false; }
};
actions.askAI = async (el) => {
  const q = document.getElementById('askq').value.trim(), box = document.getElementById('askres');
  if (q.length < 2) return; el.disabled = true; box.textContent = '...';
  try { const d = await A.store.ai('ask', { question: q }); box.innerHTML = `<p class="ai">${nl2br(d.answer)}</p>`; logEv('ask_ai', { kind: 'ask' }); }
  catch (e) { box.innerHTML = `<p class="err">${esc(e.message)}</p>`; }
  el.disabled = false;
};

/* ============================ أحداث عامة ============================ */
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (el && actions[el.dataset.act]) actions[el.dataset.act](el, e);
});
document.addEventListener('click', (e) => {
  if (!CONFIG.MEMORY_ROUTE || e.defaultPrevented) return;
  const a = e.target.closest('a[href^="#/"]');
  if (a) { e.preventDefault(); nav(a.getAttribute('href')); }
});
document.addEventListener('change', (e) => { const el = e.target.closest('select[data-act], input[type=file][data-act]'); if (el && actions[el.dataset.act]) actions[el.dataset.act](el, e); });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.dataset?.enter && !e.isComposing) { e.preventDefault(); actions[e.target.dataset.enter]?.(e.target, e); }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('.flash[data-act]')) { e.preventDefault(); actions.flip(); }
});

boot();
