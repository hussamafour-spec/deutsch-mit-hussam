// لوحة المعلّم: متابعة الطالبات، التصحيح، التحكم بالقفل والإعدادات
import { CONFIG } from './config.js';
import * as E from './engine.js';
import { A, actions, render, nav, unitFor, unitIds, STATUS_AR, EVENT_AR } from './ctx.js';
import { esc, de, nl2br, pct, ic, ago, dateTime, stars, toast, subHtml, mediaHtml } from './ui.js';

const T = { students: [], progress: {}, pending: [], cache: {} };

const shell = (inner) => `
  <header class="top">
    <a class="brand" href="#/"><span class="logo">D</span><b>${esc(CONFIG.APP_TITLE)} <small class="tag">لوحة المعلّم</small></b></a>
    <div class="chips"><button class="ib" data-act="logout" aria-label="خروج">${ic('out')}</button></div>
  </header>
  <main class="wrap wide">${inner}</main>`;

export async function teacherRoute(parts) {
  const [a, sid, tab] = parts;
  render(shell('<p class="muted">بنحمّل…</p>'));
  try {
    T.students = await A.store.listStudents();
    T.progress = await A.store.listProgress();
    T.pending = await A.store.listSubmissions({ status: 'new' });
    if (a === 's' && sid) return await studentView(sid, tab || 'overview');
    return homeView();
  } catch (e) {
    render(shell(`<div class="card pad"><h2>تعذّر التحميل</h2><p class="err">${esc(e.message)}</p><button class="btn" onclick="location.reload()">حاولي تاني</button></div>`));
  }
}

const stOf = (id) => T.progress[id]?.state || E.newState();
const lastDays = (st, n) => {
  const out = [], today = E.today();
  for (let i = n - 1; i >= 0; i--) { const d = E.addDays(today, -i); out.push({ d, xp: st.days?.[d]?.xp || 0 }); }
  return out;
};
const bars = (arr) => {
  const max = Math.max(1, ...arr.map((x) => x.xp));
  return `<div class="spark" role="img" aria-label="نشاط الأيام الأخيرة">${arr.map((x) => `<i title="${x.d}: ${x.xp} نقطة" class="${x.xp ? 'on' : ''}" style="height:${Math.max(6, Math.round((x.xp / max) * 100))}%"></i>`).join('')}</div>`;
};

/* ---------- الرئيسية ---------- */
function homeView() {
  const day = E.today();
  const cards = T.students.map((p) => {
    const st = stOf(p.id), s = p.settings || {};
    const nu = E.nextUnit(A.curriculum, st, s);
    const done = E.flatUnits(A.curriculum).filter((u) => E.unitStatus(A.curriculum, st, s, u.id) === 'passed').length;
    const total = E.flatUnits(A.curriculum).length;
    const pend = T.pending.filter((x) => x.student_id === p.id).length;
    const due = E.dueCards(st, day).length;
    const last = T.progress[p.id]?.updated_at;
    const idle = last ? E.daysBetween(last.slice(0, 10), day) : null;
    return `<a class="card pad scard" href="#/s/${p.id}">
      <div class="row between"><b class="big-name">${esc(p.name)}</b>${pend ? `<span class="pill warn">${pend} للتصحيح</span>` : ''}</div>
      <small class="muted">${nu ? `${nu.level} · ${esc(unitFor(nu.id, p).title_ar)}` : 'خلّصت كل المتاح'}</small>
      <div class="bar"><i style="width:${total ? Math.round((done / total) * 100) : 0}%"></i></div>
      <div class="kv"><span>وحدات ناجحة <b class="num">${done}/${total}</b></span><span>سلسلة <b class="num">${E.liveStreak(st, day)}</b></span><span>نقاط <b class="num">${st.xp}</b></span><span>كلمات مستحقة <b class="num">${due}</b></span></div>
      ${bars(lastDays(st, 14))}
      <small class="${idle != null && idle >= 3 ? 'err' : 'muted'}">آخر نشاط: ${last ? ago(last) : 'لسه ما بدأتش'}${idle != null && idle >= 3 ? ' ⚠' : ''}</small>
    </a>`;
  }).join('');
  const pend = T.pending.map((x) => {
    const p = T.students.find((s) => s.id === x.student_id);
    return `<a class="pendrow" href="#/s/${x.student_id}/subs"><b>${esc(p?.name || '')}</b><span class="muted" dir="auto">${esc((x.body || '').slice(0, 60))}${x.kind === 'voice' ? ' · تسجيل صوتي' : x.image_path ? ' · صورة' : ''}</span><small>${dateTime(x.created_at)}</small></a>`;
  }).join('');
  render(shell(`
    <h1 class="h1">الطالبات</h1>
    ${A.store.mode === 'local' ? '<div class="note">نسخة تجريبية: الطالبة التجريبية موجودة في المتصفح ده فقط. ادخلي كطالبة من شاشة الدخول لتجربي، وارجعي هنا تشوفي أثرها.</div>' : ''}
    ${T.pending.length ? `<section class="card pad"><h3>في انتظار تصحيحك (${T.pending.length})</h3><div class="pendlist">${pend}</div></section>` : ''}
    <div class="grid-cards">${cards || '<div class="card pad">ما فيش طالبات لسه. راجعي README لإضافة طالبة.</div>'}</div>`));
}

/* ---------- تفاصيل طالبة ---------- */
const TABS = [['overview', 'نظرة عامة'], ['exam', 'الامتحان'], ['units', 'الوحدات'], ['subs', 'الكتابة والواجبات'], ['activity', 'النشاط'], ['settings', 'الإعدادات']];

async function studentView(sid, tab) {
  const p = T.students.find((x) => x.id === sid);
  if (!p) return nav('#/');
  const st = stOf(sid), s = p.settings || {};
  const data = { events: [], subs: [] };
  if (['overview', 'activity', 'exam'].includes(tab)) data.events = await A.store.listEvents(sid, 400);
  if (['subs', 'overview'].includes(tab)) data.subs = await A.store.listSubmissions({ studentId: sid });
  T.cache = { p, st, s, data };

  const head = `<a class="back" href="#/">${ic('back')} كل الطالبات</a>
    <div class="row between wrapx"><h1 class="h1">${esc(p.name)} <small class="muted">· ابنها/ابنه: ${esc(p.child_name || '-')}</small></h1>
    <small class="muted">آخر حفظ: ${ago(T.progress[sid]?.updated_at)}</small></div>
    <nav class="ttabs">${TABS.map(([k, t]) => `<a class="${tab === k ? 'on' : ''}" href="#/s/${sid}/${k}">${t}${k === 'subs' && T.pending.some((x) => x.student_id === sid) ? ' •' : ''}</a>`).join('')}</nav>`;
  const body = { overview: tabOverview, exam: tabExam, units: tabUnits, subs: tabSubs, activity: tabActivity, settings: tabSettings }[tab](T.cache);
  render(shell(head + body));
  if (tab === 'subs') loadSubImages(data.subs);
}

function exText(uid, exId, p) {
  const u = unitFor(uid, p); if (!u) return exId;
  const ex = [...(u.practice || []), ...(u.test || []), ...E.mockItems(u)].find((e) => e.id === exId);
  return ex ? ex.q : exId;
}

const secTitle = (uid, sec, p) => unitFor(uid, p)?.sections?.find((x) => x.id === sec)?.title_ar || sec;
function tabOverview({ p, st, s, data }) {
  const day = E.today(), days = lastDays(st, 14);
  const active7 = lastDays(st, 7).filter((x) => x.xp > 0).length;
  const tests = data.events.filter((e) => e.type === 'test_result').slice(0, 6);
  // أضعف التمارين: من أحداث الإجابات
  const miss = {};
  for (const e of data.events.filter((x) => x.type === 'answers')) {
    for (const it of e.payload?.items || []) { const k = `${e.payload.unit}|${it.id}`; (miss[k] ||= { n: 0, bad: 0 }); miss[k].n++; if (it.s < 1) miss[k].bad++; }
  }
  const weak = Object.entries(miss).filter(([, v]) => v.bad > 0).sort((a, b) => b[1].bad - a[1].bad || b[1].bad / b[1].n - a[1].bad / a[1].n).slice(0, 8);
  const nu = E.nextUnit(A.curriculum, st, s);
  const boxes = E.cardCounts(st);
  const subsPending = data.subs.filter((x) => x.status === 'new').length;
  const exam = E.examInfo(s, day);
  const mocks = data.events.filter((e) => e.type === 'mock_result').slice(0, 5);
  return `
  ${exam ? `<section class="card pad examcard ${!exam.past && exam.days <= 14 ? 'soon' : ''}"><div class="row between"><b>${ic('clock')} ${esc(exam.name)}</b><b class="num">${exam.past ? 'انتهى الموعد' : exam.days === 0 ? 'النهارده' : `باقي ${exam.days} يوم`}</b></div><small class="muted num">${esc(exam.date)}</small></section>` : ''}
  <section class="stats4">
    <div class="card stat"><small>سلسلة الأيام</small><b class="num">${E.liveStreak(st, day)}</b><small class="muted">الأفضل ${st.best_streak || 0}</small></div>
    <div class="card stat"><small>أيام نشطة هذا الأسبوع</small><b class="num">${active7}/7</b></div>
    <div class="card stat"><small>النقاط</small><b class="num">${st.xp}</b></div>
    <div class="card stat"><small>كتابات للتصحيح</small><b class="num">${subsPending}</b></div>
  </section>
  <section class="card pad"><h3>النشاط آخر 14 يوم</h3>${bars(days)}<small class="muted">${nu ? `الوحدة الحالية: ${esc(unitFor(nu.id, p).title_ar)} (${STATUS_AR[nu.status]})` : 'خلّصت كل المتاح'}</small></section>
  ${mocks.length ? `<section class="card pad"><h3>محاكاة الامتحان</h3><ul class="plain">${mocks.map((e) => `<li>${esc(unitFor(e.payload.unit, p)?.title_ar || e.payload.unit)} <b class="num ${e.payload.passed ? 'okc' : 'errc'}">${pct(e.payload.score)}</b> <small class="muted">${Object.entries(e.payload.sections || {}).map(([k, v]) => `${esc(secTitle(e.payload.unit, k, p))} ${pct(v)}`).join(' · ')} · ${ago(e.created_at)}</small></li>`).join('')}</ul></section>` : ''}
  <div class="grid2c">
    <section class="card pad"><h3>آخر الاختبارات</h3>${tests.length ? `<ul class="plain">${tests.map((e) => `<li>${esc(unitFor(e.payload.unit, p)?.title_ar || e.payload.unit)} <b class="num ${e.payload.passed ? 'okc' : 'errc'}">${pct(e.payload.score)}</b> <small class="muted">${e.payload.passed ? 'نجحت' : 'لم تنجح'} · ${ago(e.created_at)}</small></li>`).join('')}</ul>` : '<p class="muted">لسه ما عملتش اختبارات.</p>'}</section>
    <section class="card pad"><h3>أكتر الأسئلة غلطاً</h3>${weak.length ? `<ul class="plain">${weak.map(([k, v]) => { const [u, id] = k.split('|'); return `<li dir="auto">${esc(exText(u, id, p))} <small class="muted num">غلط ${v.bad} من ${v.n}</small></li>`; }).join('')}</ul>` : '<p class="muted">لسه مفيش بيانات كفاية.</p>'}</section>
  </div>
  <section class="card pad"><h3>صندوق الكلمات (لايتنر)</h3><div class="boxes">${boxes.map((n, i) => `<div><b class="num">${n}</b><small>صندوق ${i}</small></div>`).join('')}</div></section>`;
}

const SKILLS = [['lesen', 'القراءة'], ['sprach', 'قواعد ومفردات'], ['hoeren', 'الاستماع'], ['schreiben', 'الكتابة'], ['sprechen', 'المحادثة']];
function tabExam({ p, s, data }) {
  const ex = s.exam || {}, spk = s.speaking || [], mocks = s.mocks || [];
  const inApp = data.events.filter((e) => e.type === 'mock_result').slice(0, 8);
  return `
  <section class="card pad form"><h3>موعد الامتحان</h3>
    <label>اسم الامتحان بالتحديد<input id="x-name" value="${esc(ex.name || '')}" placeholder="مثلاً: telc Deutsch B1"></label>
    <label>التاريخ<input id="x-date" type="date" dir="ltr" value="${esc(ex.date || '')}"></label>
    <button class="btn amber" data-act="tSaveExam">حفظ (بيظهر لها عدّاد تنازلي)</button></section>
  <section class="card pad form"><h3>جلسة محادثة جديدة</h3>
    <p class="muted small">نمط امتحان المحادثة: تعارف · حديث عن موضوع · تخطيط مشترك. سجّل ملاحظاتك وهي بتشوف آخر ملاحظة في صفحتها.</p>
    <div class="grid3">${[['sp1', 'التعارف'], ['sp2', 'الحديث عن موضوع'], ['sp3', 'التخطيط المشترك']].map(([k, t]) => `<label>${t}<select id="${k}">${[0, 1, 2, 3, 4, 5].map((n) => `<option value="${n}" ${n === 3 ? 'selected' : ''}>${n}/5</option>`).join('')}</select></label>`).join('')}</div>
    <label>ملاحظاتك (نطق، جمل ناقصة، ما يجب تدريبه)<textarea id="sp-note" rows="4" placeholder="مثلاً: ممتازة في التعارف. تحتاج تدريب على: weil + فعل في آخر الجملة."></textarea></label>
    <button class="btn amber" data-act="tAddSpeaking">حفظ الجلسة</button>
    ${spk.length ? `<ul class="plain">${spk.slice().reverse().map((x) => `<li><small class="muted num">${esc(x.date)}</small> <span class="num">${x.sp1}·${x.sp2}·${x.sp3}</span><br><span>${nl2br(x.note || '')}</span></li>`).join('')}</ul>` : ''}</section>
  <section class="card pad form"><h3>نتيجة نموذج رسمي (telc أو غيره)</h3>
    <p class="muted small">لما تحل الطالبة نموذج رسمي بملفاته الصوتية، سجّل نسبة كل مهارة هنا لتتابع تقدمها نحو حد النجاح.</p>
    <label>اسم النموذج<input id="m-name" placeholder="مثلاً: Übungstest 1"></label>
    <div class="grid3">${SKILLS.map(([k, t]) => `<label>${t} %<input id="m-${k}" type="number" min="0" max="100" dir="ltr" inputmode="numeric"></label>`).join('')}</div>
    <button class="btn amber" data-act="tAddMock">حفظ النتيجة</button>
    ${mocks.length ? `<div class="scroll"><table class="tbl"><thead><tr><th>النموذج</th><th>التاريخ</th>${SKILLS.map(([, t]) => `<th>${t}</th>`).join('')}</tr></thead><tbody>${mocks.slice().reverse().map((m) => `<tr><td>${esc(m.name)}</td><td class="num">${esc(m.date)}</td>${SKILLS.map(([k]) => `<td class="num ${m[k] != null && m[k] >= 60 ? 'okc' : m[k] != null ? 'errc' : ''}">${m[k] != null ? m[k] + '%' : '-'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : ''}</section>
  ${inApp.length ? `<section class="card pad"><h3>محاكاة المنصة</h3><ul class="plain">${inApp.map((e) => `<li>${esc(unitFor(e.payload.unit, p)?.title_ar || e.payload.unit)} <b class="num ${e.payload.passed ? 'okc' : 'errc'}">${pct(e.payload.score)}</b> <small class="muted">${ago(e.created_at)}</small></li>`).join('')}</ul></section>` : ''}`;
}

function tabUnits({ p, st, s }) {
  const rows = E.flatUnits(A.curriculum).map(({ id, level }) => {
    const u = unitFor(id, p), r = st.units[id] || {}, stt = E.unitStatus(A.curriculum, st, s, id), ov = s.overrides?.[id];
    return `<tr><td><b>${esc(u.title_ar)}</b><br><small class="muted">${level} · ${de(u.title_de)}</small></td>
      <td><span class="pill ${stt === 'passed' ? 'ok' : stt === 'locked' ? '' : 'warn'}">${STATUS_AR[stt]}</span>${ov ? `<br><small class="muted">${ov === 'passed' ? 'ناجحة بقرارك' : 'مفتوحة بقرارك'}</small>` : ''}${r.testPassed && !r.passed && !ov ? '<br><small class="errc">اجتازت الاختبار، تنتظر تسليم الورقة</small>' : ''}${u.paper && r.paper ? `<br><small class="muted">ورقة اتسلّمت (${r.paperCount || 1})</small>` : ''}</td>
      <td class="num">${r.practice_runs || 0}</td><td class="num">${r.attempts || 0}</td><td class="num">${r.best ? pct(r.best) : '-'}</td><td class="num">${r.passedAt || '-'}</td>
      <td class="acts"><button class="btn sm" data-act="tOverride" data-unit="${id}" data-mode="open">فتح</button>
        <button class="btn sm" data-act="tOverride" data-unit="${id}" data-mode="passed">اعتبارها ناجحة</button>
        ${ov ? `<button class="btn sm" data-act="tOverride" data-unit="${id}" data-mode="clear">إلغاء قراري</button>` : ''}</td></tr>`;
  }).join('');
  return `<section class="card pad scroll"><table class="tbl"><thead><tr><th>الوحدة</th><th>الحالة</th><th>تمارين</th><th>اختبارات</th><th>أفضل نتيجة</th><th>تاريخ النجاح</th><th>تحكّم</th></tr></thead><tbody>${rows}</tbody></table></section>
    <p class="muted small">«فتح» يتجاوز القفل لوحدة واحدة. «اعتبارها ناجحة» تفتح اللي بعدها كمان. الطالبة بتشوف قرارك فوراً.</p>`;
}

function tabSubs({ data }) {
  if (!data.subs.length) return '<section class="card pad"><p class="muted">لسه ما بعتتش حاجة.</p></section>';
  return `<div class="subs">${data.subs.map((x) => `<div class="tsub" data-id="${x.id}">${subHtml({ ...x, status: 'new' }, null, 'teacher').replace('مستنية الأستاذ', x.status === 'reviewed' ? 'اتصحّحت' : 'مستنية تصحيحك')}
      <div class="card pad tform"><label>الدرجة<select class="t-score">${[5, 4, 3, 2, 1].map((n) => `<option value="${n}" ${(x.teacher_score || 0) === n ? 'selected' : ''}>${'★'.repeat(n)}</option>`).join('')}</select></label>
      ${(x.prompt || '').startsWith('امتحان') ? `<div class="grid3 rubric"><label>المحتوى والنقاط<select class="t-r1">${[5, 4, 3, 2, 1, 0].map((n) => `<option>${n}</option>`).join('')}</select></label><label>الأسلوب والشكل<select class="t-r2">${[5, 4, 3, 2, 1, 0].map((n) => `<option>${n}</option>`).join('')}</select></label><label>اللغة (قواعد وكلمات)<select class="t-r3">${[5, 4, 3, 2, 1, 0].map((n) => `<option>${n}</option>`).join('')}</select></label></div>` : ''}
      <label>ملاحظاتك للطالبة<textarea class="t-fb" rows="4" placeholder="اكتبي/اكتب التصحيح والتشجيع…">${esc(x.teacher_feedback || '')}</textarea></label>
      <button class="btn amber" data-act="tSaveSub" data-id="${x.id}">${x.status === 'reviewed' ? 'تحديث التصحيح' : 'حفظ وإرسال التصحيح'}</button></div></div>`).join('')}</div>`;
}
async function loadSubImages(subs) {
  for (const x of subs.filter((s) => s.image_path)) {
    try {
      const url = await A.store.imageUrl(x.image_path);
      const art = document.querySelector(`.tsub[data-id="${x.id}"] .subtext`);
      if (art && url) art.insertAdjacentHTML('afterend', mediaHtml(x, url));
    } catch { /* نتجاهل صورة تعذّر تحميلها */ }
  }
}

function describe(e, p) {
  const pl = e.payload || {};
  const un = pl.unit ? unitFor(pl.unit, p)?.title_ar || pl.unit : '';
  switch (e.type) {
    case 'test_result': return `اختبار ${un}: ${pct(pl.score)} (${pl.passed ? 'نجحت' : 'لم تنجح'})${pl.secs ? ` · ${Math.round(pl.secs / 60)} د` : ''}`;
    case 'mock_result': return `محاكاة ${un}: ${pct(pl.score)} (${pl.passed ? 'نجحت' : 'لم تنجح'})${pl.secs ? ` · ${Math.round(pl.secs / 60)} د` : ''}`;
    case 'practice_done': return `تمرين ${un}: ${pct(pl.score)}${pl.secs ? ` · ${Math.round(pl.secs / 60)} د` : ''}`;
    case 'paper_submitted': return `سلّمت ورقة ${un}`;
    case 'voice_submitted': return `أرسلت تسجيلاً صوتياً (${un})`;
    case 'unit_learned': return `خلّصت تعلّم ${un}`;
    case 'review_done': return `مراجعة كلمات: عرفت ${pl.ok} وغلطت ${pl.bad}`;
    case 'writing_submitted': return `أرسلت كتابة${pl.image ? ' مع صورة' : ''} (${pl.chars || 0} حرف)`;
    case 'ask_ai': return `سألت المساعد (${pl.kind || ''})`;
    default: return EVENT_AR[e.type] || e.type;
  }
}
function tabActivity({ p, data }) {
  const ev = data.events.filter((e) => e.type !== 'answers');
  return `<section class="card pad"><h3>سجل النشاط (آخر ${ev.length})</h3>${ev.length ? `<ul class="log">${ev.map((e) => `<li><small class="muted">${dateTime(e.created_at)}</small><span>${esc(describe(e, p))}</span></li>`).join('')}</ul>` : '<p class="muted">لسه مفيش نشاط.</p>'}</section>`;
}

function tabSettings({ p, s }) {
  const th = Math.round(E.thresholdFor(s) * 100);
  return `
  <section class="card pad form"><h3>القفل والرسالة</h3>
    <label>نسبة النجاح في اختبار الوحدة: <b id="thv" class="num">${th}%</b><input id="s-th" type="range" min="50" max="100" step="5" value="${th}" oninput="document.getElementById('thv').textContent=this.value+'%'"></label>
    <label>رسالة تظهر لها في الصفحة الرئيسية<textarea id="s-note" rows="3" placeholder="مثلاً: برافو على تقدمك الأسبوع ده!">${esc(s.note || '')}</textarea></label>
    <button class="btn amber" data-act="tSaveSettings">حفظ</button></section>
  <section class="card pad form"><h3>بيانات الطالبة (بتظهر في الجمل والأمثلة)</h3>
    <label>الاسم<input id="p-name" value="${esc(p.name)}"></label>
    <label>اسم الابن/الابنة<input id="p-child" value="${esc(p.child_name || '')}"></label>
    <label>البلد الأصلي (بالألماني)<input id="p-origin" dir="ltr" value="${esc(p.origin || 'Ägypten')}"></label>
    <label>البلد الأصلي (بالعربي)<input id="p-origin-ar" value="${esc(p.origin_ar || 'مصر')}"></label>
    <label>الجنس (لصيغة er/sie)<select id="p-gender"><option value="f" ${p.gender !== 'm' ? 'selected' : ''}>أنثى</option><option value="m" ${p.gender === 'm' ? 'selected' : ''}>ذكر</option></select></label>
    <button class="btn amber" data-act="tSaveProfile">حفظ</button></section>`;
}

/* ---------- أفعال المعلم ---------- */
const refresh = () => window.dispatchEvent(new HashChangeEvent('hashchange'));

actions.tSaveSub = async (el) => {
  const box = el.closest('.tsub'), id = el.dataset.id;
  let fb = box.querySelector('.t-fb').value.trim(); const score = Number(box.querySelector('.t-score').value);
  const r1 = box.querySelector('.t-r1');
  if (r1 && fb && !fb.startsWith('التقييم:')) fb = `التقييم: المحتوى ${r1.value}/5 · الأسلوب والشكل ${box.querySelector('.t-r2').value}/5 · اللغة ${box.querySelector('.t-r3').value}/5\n${fb}`;
  if (!fb) return toast('اكتبي ملاحظة قبل الحفظ.');
  el.disabled = true;
  try {
    await A.store.updateSubmission(id, { teacher_feedback: fb, teacher_score: score, status: 'reviewed' });
    toast('اتحفظ التصحيح، وهتشوفه الطالبة.', 'ok'); refresh();
  } catch (e) { toast(e.message, 'err'); el.disabled = false; }
};
actions.tOverride = async (el) => {
  const { p, s } = T.cache, ov = { ...(s.overrides || {}) };
  if (el.dataset.mode === 'clear') delete ov[el.dataset.unit]; else ov[el.dataset.unit] = el.dataset.mode === 'passed' ? 'passed' : true;
  try { await A.store.updateSettings(p.id, { overrides: ov }); toast('تم.', 'ok'); refresh(); } catch (e) { toast(e.message, 'err'); }
};
actions.tSaveSettings = async () => {
  const { p } = T.cache;
  try {
    await A.store.updateSettings(p.id, { threshold: Number(document.getElementById('s-th').value) / 100, note: document.getElementById('s-note').value.trim() });
    toast('اتحفظ.', 'ok'); refresh();
  } catch (e) { toast(e.message, 'err'); }
};
actions.tSaveProfile = async () => {
  const { p } = T.cache, g = (i) => document.getElementById(i).value.trim();
  if (!g('p-name')) return toast('الاسم مطلوب.');
  try {
    await A.store.updateProfile(p.id, { name: g('p-name'), child_name: g('p-child'), origin: g('p-origin') || 'Ägypten', origin_ar: g('p-origin-ar') || 'مصر', gender: document.getElementById('p-gender').value });
    toast('اتحفظ.', 'ok'); refresh();
  } catch (e) { toast(e.message, 'err'); }
};

actions.tSaveExam = async () => {
  const { p } = T.cache, name = document.getElementById('x-name').value.trim(), date = document.getElementById('x-date').value;
  try { await A.store.updateSettings(p.id, { exam: { name, date } }); toast('اتحفظ.', 'ok'); refresh(); } catch (e) { toast(e.message, 'err'); }
};
actions.tAddSpeaking = async () => {
  const { p, s } = T.cache, note = document.getElementById('sp-note').value.trim(), v = (i) => Number(document.getElementById(i).value);
  if (!note) return toast('اكتب ملاحظة قبل الحفظ.');
  const list = [...(s.speaking || []), { date: E.today(), sp1: v('sp1'), sp2: v('sp2'), sp3: v('sp3'), note }].slice(-30);
  try { await A.store.updateSettings(p.id, { speaking: list }); toast('اتحفظت الجلسة.', 'ok'); refresh(); } catch (e) { toast(e.message, 'err'); }
};
actions.tAddMock = async () => {
  const { p, s } = T.cache, name = document.getElementById('m-name').value.trim();
  if (!name) return toast('اكتب اسم النموذج.');
  const rec = { date: E.today(), name };
  for (const [k] of SKILLS) { const v = document.getElementById(`m-${k}`).value; if (v !== '') rec[k] = Math.max(0, Math.min(100, Number(v))); }
  try { await A.store.updateSettings(p.id, { mocks: [...(s.mocks || []), rec].slice(-40) }); toast('اتحفظت النتيجة.', 'ok'); refresh(); } catch (e) { toast(e.message, 'err'); }
};
