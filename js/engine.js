// المحرك: منطق بحت بلا واجهة ولا شبكة، يعمل في المتصفح وفي Node للاختبار.
// يشمل: القوالب، التصحيح، قفل المراحل، لايتنر، السلسلة اليومية، خطة اليوم.

export const PASS_DEFAULT = 0.75;
export const LEITNER_DAYS = [0, 1, 3, 7, 14, 30, 60];

/* ---------- تواريخ (نصوص YYYY-MM-DD حتى تكون قابلة للاختبار) ---------- */
export function today(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}
export function daysBetween(a, b) {
  const t = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((t(b) - t(a)) / 86400000);
}

/* ---------- القوالب: {name} {child} ... ---------- */
export function fill(str, vars = {}) {
  return String(str ?? '').replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? vars[k] : m));
}
export function deepFill(v, vars) {
  if (typeof v === 'string') return fill(v, vars);
  if (Array.isArray(v)) return v.map((x) => deepFill(x, vars));
  if (v && typeof v === 'object') {
    const o = {};
    for (const k of Object.keys(v)) o[k] = deepFill(v[k], vars);
    return o;
  }
  return v;
}
export function varsFor(profile = {}) {
  const female = (profile.gender || 'f') !== 'm';
  return {
    name: profile.name || 'Name',
    child: profile.child_name || 'Kind',
    origin: profile.origin || 'Ägypten',
    origin_ar: profile.origin_ar || 'مصر',
    he_she: female ? 'sie' : 'er',
    He_She: female ? 'Sie' : 'Er',
  };
}

/* ---------- تطبيع النصوص والمقارنة ---------- */
export function stripEnd(s) {
  return String(s ?? '').normalize('NFC').trim().replace(/\s+/g, ' ').replace(/[.!?,;:]+$/g, '').trim();
}
export function norm(s) { return stripEnd(s).toLowerCase(); }
export function translit(s) {
  return norm(s).replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss');
}
export function lev(a, b) {
  const m = a.length, n = b.length;
  if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

/* ---------- التصحيح ----------
   يرجع { score: 0..1, status: 'ok'|'almost'|'wrong', note } */
export function grade(ex, ans) {
  const why = ex.why || '';
  const ok = (note = '') => ({ score: 1, status: 'ok', note });
  const bad = (note = '') => ({ score: 0, status: 'wrong', note: note || why });
  const almost = (note) => ({ score: 0.5, status: 'almost', note });

  switch (ex.type) {
    case 'mcq':
      return ans === ex.answer ? ok(why) : bad(why);

    case 'fill': {
      const accepted = [ex.answer, ...(ex.alt || [])].filter((x) => x != null);
      const given = stripEnd(ans);
      if (!given) return bad('ما كتبتيش حاجة.');
      // تطابق تام (مع مراعاة الحروف الكبيرة للأسماء)
      for (const a of accepted) {
        if (norm(a) === norm(given)) {
          if (ex.caseMatters && stripEnd(a) !== given) {
            return almost('الكلمة صح، بس الأسماء في الألماني بتبدأ بحرف كبير (Großschreibung).');
          }
          return ok(why);
        }
      }
      for (const a of accepted) {
        if (translit(a) === translit(given)) {
          return almost(`قريب جداً! الكتابة الصحيحة: ${a} (ä ö ü ß مهمة في الألماني).`);
        }
      }
      for (const a of accepted) {
        const A = norm(a), G = norm(given);
        if (A.length >= 4 && lev(A, G) === 1) {
          return almost(`قريب! فيه حرف غلط. الصح: ${a}`);
        }
      }
      return bad(why);
    }

    case 'order': {
      const given = Array.isArray(ans) ? ans.join(' ') : String(ans ?? '');
      const accepted = [ex.answer, ...(ex.alt || [])];
      return accepted.some((a) => norm(a) === norm(given)) ? ok(why) : bad(why);
    }

    case 'match': {
      const pairs = ex.pairs || [];
      if (!Array.isArray(ans) || !pairs.length) return bad();
      let right = 0;
      pairs.forEach((p, i) => { if (ans[i] === p.r) right++; });
      const score = right / pairs.length;
      return { score, status: score === 1 ? 'ok' : score > 0 ? 'almost' : 'wrong', note: score === 1 ? why : why || 'راجعي الأزواج اللي غلط.' };
    }

    case 'cloze': {
      const gaps = ex.gaps || [];
      if (!Array.isArray(ans) || !gaps.length) return bad();
      let right = 0;
      gaps.forEach((g, i) => { if (norm(ans[i] ?? '') === norm(g.answer)) right++; });
      const score = right / gaps.length;
      return { score, status: score === 1 ? 'ok' : score > 0 ? 'almost' : 'wrong', note: why || (score < 1 ? 'راجعي الفراغات اللي غلط.' : '') };
    }

    default:
      return bad('نوع تمرين غير معروف');
  }
}
// متوسط مرجّح: لكل نتيجة وزن اختياري w (الافتراضي 1). في المحاكاة وزن الفراغات = عددها
export function averageScore(results) {
  if (!results.length) return 0;
  const tw = results.reduce((s, r) => s + (r.w ?? 1), 0);
  return tw ? results.reduce((s, r) => s + r.score * (r.w ?? 1), 0) / tw : 0;
}
export function weightOf(ex) { return ex?.type === 'cloze' ? (ex.gaps || []).length || 1 : Number(ex?.w) > 0 ? Number(ex.w) : 1; }

/* ---------- الحالة ---------- */
export function newState() {
  return { v: 1, xp: 0, streak: 0, best_streak: 0, lastDay: null, units: {}, cards: {}, days: {}, writing: 0 };
}
export function unitRec(state, id) {
  if (!state.units[id]) state.units[id] = { learned: false, practiced: false, passed: false, best: 0, attempts: 0, practice_runs: 0 };
  return state.units[id];
}

/* ---------- المنهج والقفل ---------- */
export function flatUnits(curriculum) {
  const out = [];
  for (const lv of curriculum.levels) for (const id of lv.units || []) out.push({ id, level: lv.id });
  return out;
}
export const MOCK_PASS = 0.6;
export function thresholdFor(settings = {}, unit = null) {
  if (unit && Number(unit.pass_threshold) > 0 && Number(unit.pass_threshold) <= 1) return Number(unit.pass_threshold);
  const t = Number(settings.threshold);
  return t > 0 && t <= 1 ? t : PASS_DEFAULT;
}
// حالة الوحدة: locked | open | learned | practiced | passed
export function unitStatus(curriculum, state, settings, unitId) {
  const flat = flatUnits(curriculum);
  const i = flat.findIndex((u) => u.id === unitId);
  if (i < 0) return 'locked';
  const rec = state.units[unitId];
  if (rec?.passed || settings?.overrides?.[unitId] === 'passed') return 'passed';
  const forced = settings?.overrides?.[unitId] === true;
  const prevPassed = i === 0 || !!state.units[flat[i - 1].id]?.passed || settings?.overrides?.[flat[i - 1].id] === 'passed';
  if (!forced && !prevPassed) return 'locked';
  if (rec?.practiced) return 'practiced';
  if (rec?.learned) return 'learned';
  return 'open';
}
// الخطوات داخل الوحدة: التعلّم دائماً متاح، التمرين بعد التعلّم، الاختبار بعد التمرين
export function stepAvailable(status, step) {
  if (status === 'locked') return false;
  if (step === 'learn') return true;
  if (step === 'practice') return ['learned', 'practiced', 'passed'].includes(status);
  if (step === 'test') return ['practiced', 'passed'].includes(status);
  return false;
}
export function nextUnit(curriculum, state, settings) {
  for (const u of flatUnits(curriculum)) {
    const st = unitStatus(curriculum, state, settings, u.id);
    if (st !== 'passed' && st !== 'locked') return { ...u, status: st };
  }
  return null;
}
export function levelProgress(curriculum, state, levelId, settings = {}) {
  const lv = curriculum.levels.find((l) => l.id === levelId);
  const ids = lv?.units || [];
  const done = ids.filter((id) => state.units[id]?.passed || settings?.overrides?.[id] === 'passed').length;
  return { done, total: ids.length };
}

/* ---------- تسجيل النشاط: سلسلة الأيام و XP ---------- */
export function dayRec(state, day) {
  if (!state.days[day]) state.days[day] = { xp: 0, done: {}, minutes: 0 };
  return state.days[day];
}
export function recordActivity(state, day, xp = 0, doneKey = null) {
  if (state.lastDay !== day) {
    state.streak = state.lastDay && daysBetween(state.lastDay, day) === 1 ? state.streak + 1 : 1;
    state.best_streak = Math.max(state.best_streak || 0, state.streak);
    state.lastDay = day;
  }
  state.xp += xp;
  const d = dayRec(state, day);
  d.xp += xp;
  if (doneKey) d.done[doneKey] = true;
  return state;
}
// السلسلة المعروضة: إن فات يوم كامل تُعرض 0
export function liveStreak(state, day) {
  if (!state.lastDay) return 0;
  const gap = daysBetween(state.lastDay, day);
  return gap <= 1 ? state.streak : 0;
}

/* ---------- لايتنر ---------- */
export function addUnitCards(state, unit, day) {
  let added = 0;
  (unit.vocab || []).forEach((v, i) => {
    const id = `${unit.id}:${i}`;
    if (!state.cards[id]) { state.cards[id] = { box: 0, due: day, seen: 0, wrong: 0 }; added++; }
  });
  return added;
}
export function dueCards(state, day) {
  return Object.entries(state.cards).filter(([, c]) => c.due <= day).map(([id]) => id)
    .sort((a, b) => state.cards[a].box - state.cards[b].box || a.localeCompare(b));
}
export function reviewCard(state, id, ok, day) {
  const c = state.cards[id];
  if (!c) return null;
  c.seen++;
  if (ok) { c.box = Math.min(c.box + 1, LEITNER_DAYS.length - 1); c.due = addDays(day, LEITNER_DAYS[c.box]); }
  else { c.wrong++; c.box = 0; c.due = day; }
  return c;
}
export function cardCounts(state) {
  const boxes = Array(LEITNER_DAYS.length).fill(0);
  for (const c of Object.values(state.cards)) boxes[c.box]++;
  return boxes;
}

/* ---------- نتائج الوحدة ---------- */
export function markLearned(state, unitId) {
  unitRec(state, unitId).learned = true;
}
export function finishPractice(state, unitId, score) {
  const r = unitRec(state, unitId);
  r.practice_runs++;
  r.practice_best = Math.max(r.practice_best || 0, score);
  r.practiced = true;
  return r;
}
export function finishTest(state, unitId, score, settings, day, unit = null) {
  const r = unitRec(state, unitId);
  r.attempts++;
  r.best = Math.max(r.best, score);
  r.last = score;
  const th = thresholdFor(settings, unit);
  const passed = score >= th;
  if (passed) {
    r.testPassed = true;
    if ((!needsPaper(unit) || r.paper) && !r.passed) { r.passed = true; r.passedAt = day; }
  }
  return { passed, pendingPaper: passed && !r.passed, record: r, threshold: th };
}
// وحدة بواجب ورقي إلزامي: النجاح في الاختبار وحده لا يفتح اللي بعدها
export function needsPaper(unit) { return !!(unit && unit.paper && unit.paper.required); }
// تسليم الورقة (صورة). لو الاختبار ناجح من قبل، تتفتح الوحدة اللي بعدها.
export function submitPaper(state, unitId, day) {
  const r = unitRec(state, unitId);
  if (!r.paper) r.paper = { at: day };
  r.paperCount = (r.paperCount || 0) + 1;
  let unlocked = false;
  if (r.testPassed && !r.passed) { r.passed = true; r.passedAt = day; unlocked = true; }
  return { unlocked, record: r };
}

/* ---------- المحاكاة ---------- */
// نتائج كل قسم: { sec: { score, n, w } }
export function sectionScores(results) {
  const by = {};
  for (const r of results) {
    const k = r.sec || '_';
    (by[k] ||= { sum: 0, w: 0, n: 0 });
    const w = r.w ?? 1;
    by[k].sum += r.score * w; by[k].w += w; by[k].n++;
  }
  const out = {};
  for (const [k, v] of Object.entries(by)) out[k] = { score: v.w ? v.sum / v.w : 0, n: v.n, w: v.w };
  return out;
}
export function mockMinutes(unit) {
  return (unit.sections || []).reduce((m, s) => m + (Number(s.minutes) || 0), 0);
}
export function mockItems(unit) {
  return (unit.sections || []).flatMap((s) => (s.items || []).map((it) => ({ ...it, _sec: s.id })));
}
export function finishMock(state, unitId, score, secs, settings, day, unit) {
  const info = finishTest(state, unitId, score, settings, day, unit);
  const r = info.record;
  r.sections = r.sections || {};
  for (const [k, v] of Object.entries(secs)) r.sections[k] = Math.max(r.sections[k] || 0, Math.round(v.score * 100) / 100);
  (r.history ||= []).push({ day, score: Math.round(score * 100) / 100, secs: Object.fromEntries(Object.entries(secs).map(([k, v]) => [k, Math.round(v.score * 100) / 100])) });
  if (r.history.length > 20) r.history.splice(0, r.history.length - 20);
  return info;
}

/* ---------- موعد الامتحان ---------- */
export function examInfo(settings = {}, day = today()) {
  const d = settings.exam?.date;
  if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return null;
  const days = daysBetween(day, d);
  return { name: settings.exam?.name || 'الامتحان', date: d, days, past: days < 0 };
}

/* ---------- كتابة الامتحان: عدّ الكلمات وفحوص الشكل ---------- */
export function countWords(text) {
  return String(text ?? '').split(/\s+/).filter((t) => /[\p{L}\p{N}]/u.test(t)).length;
}
const RX_ANREDE_F = /^\s*sehr\s+geehrte[rs]?\b/i;
const RX_ANREDE_I = /^\s*(liebe[rs]?|hallo|hi)\b/i;
const RX_GRUSS_F = /(mit\s+freundlichen\s+gr(ü|ue)(ß|ss)en|freundliche\s+gr(ü|ue)(ß|ss)e|hochachtungsvoll)/i;
const RX_GRUSS_I = /((viele|liebe|herzliche|beste|schöne|schoene)\s+gr(ü|ue)(ß|ss)e|bis\s+(bald|dann|zum|nächste)|tschüss|tschuess|alles\s+gute|dein(e)?\s*$)/i;
// task: { register: 'informal'|'formal', min_words, points: [{ text_ar, kw: ['stem',...] }] }
export function writingChecks(text, task = {}) {
  const t = String(text ?? '');
  const words = countWords(t), min = Number(task.min_words) || 0;
  const formal = task.register === 'formal';
  const tail = t.trim().slice(-170);
  const checks = [];
  if (min) checks.push({ key: 'len', label_ar: `عدد الكلمات ${words} (المطلوب ${min} على الأقل)`, ok: words >= min });
  checks.push({ key: 'anrede', label_ar: formal ? 'بدأتي بـ Sehr geehrte Damen und Herren / Sehr geehrte Frau …' : 'بدأتي بتحية (Liebe … / Lieber … / Hallo …)', ok: (formal ? RX_ANREDE_F : RX_ANREDE_I).test(t) });
  checks.push({ key: 'gruss', label_ar: formal ? 'خلّصتي بـ Mit freundlichen Grüßen' : 'خلّصتي بتحية ختام (Viele Grüße / Liebe Grüße …)', ok: (formal ? RX_GRUSS_F : RX_GRUSS_I).test(tail) });
  if (formal) checks.push({ key: 'sie', label_ar: 'استخدمتي Sie (مش du) في الرسالة الرسمية', ok: !/\b(du|dich|dir|dein|deine[mnrs]?)\b/i.test(t.replace(/^\s*[^\n]*\n/, '')) });
  else checks.push({ key: 'du', label_ar: 'استخدمتي du (مش Sie) مع صديق/ة', ok: !/[a-zäöüß,]\s+(Sie|Ihnen|Ihre[mnrs]?)\b/.test(t) });
  (task.points || []).forEach((p, i) => {
    const kw = (p.kw || []).map((k) => String(k).toLowerCase());
    checks.push({ key: `pt${i}`, label_ar: `نقطة ${i + 1}: ${p.text_ar}`, ok: kw.length ? kw.some((k) => t.toLowerCase().includes(k)) : false, soft: true });
  });
  return { words, min, checks };
}

/* ---------- خطة اليوم (حوالي 45 دقيقة) ---------- */
export function dailyPlan(curriculum, state, settings, day) {
  const due = dueCards(state, day).length;
  const d = state.days[day]?.done || {};
  const nu = nextUnit(curriculum, state, settings);
  const tasks = [];
  tasks.push({ key: 'review', kind: 'review', minutes: 10, count: due, done: !!d.review || due === 0 });
  if (nu) {
    const step = nu.status === 'open' ? 'learn' : nu.status === 'learned' ? 'practice' : 'test';
    tasks.push({ key: 'lesson', kind: 'unit', minutes: 20, unitId: nu.id, step, done: !!d.lesson });
  }
  tasks.push({ key: 'write', kind: 'write', minutes: 15, done: !!d.write });
  return tasks;
}

/* ---------- خلط عشوائي بذرة (للاختبار) ---------- */
export function shuffle(arr, rnd = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
