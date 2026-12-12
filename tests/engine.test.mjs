import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../js/engine.js';

const cur = { levels: [{ id: 'A0', units: ['u1'] }, { id: 'A1.1', units: ['u2', 'u3'] }, { id: 'B1', units: [] }] };

test('fill/deepFill templates', () => {
  assert.equal(E.fill('Mein Sohn heißt {child}.', { child: 'Adam' }), 'Mein Sohn heißt Adam.');
  assert.equal(E.fill('{x}', {}), '{x}');
  assert.deepEqual(E.deepFill({ a: ['{name}', { b: '{name}!' }] }, { name: 'X' }), { a: ['X', { b: 'X!' }] });
});

test('grade mcq', () => {
  assert.equal(E.grade({ type: 'mcq', answer: 1 }, 1).score, 1);
  assert.equal(E.grade({ type: 'mcq', answer: 1 }, 0).status, 'wrong');
});

test('grade fill: exact, case, punctuation, alt', () => {
  const ex = { type: 'fill', answer: 'bin', alt: ['Bin'] };
  assert.equal(E.grade(ex, ' Bin. ').status, 'ok');
  assert.equal(E.grade(ex, 'bist').status, 'wrong');
  assert.equal(E.grade(ex, '').status, 'wrong');
});

test('grade fill: nouns need capital letter when caseMatters', () => {
  const ex = { type: 'fill', answer: 'Schule', caseMatters: true };
  assert.equal(E.grade(ex, 'Schule').status, 'ok');
  assert.equal(E.grade(ex, 'schule').status, 'almost');
  assert.equal(E.grade(ex, 'schule').score, 0.5);
});

test('grade fill: umlaut transliteration and 1-letter typo are partial', () => {
  const ex = { type: 'fill', answer: 'schön' };
  assert.equal(E.grade(ex, 'schoen').status, 'almost');
  assert.equal(E.grade(ex, 'schon').status, 'almost'); // ö fehlt => lev 1
  assert.equal(E.grade(ex, 'hässlich').status, 'wrong');
  // kurze Wörter: kein Tippfehler-Bonus
  assert.equal(E.grade({ type: 'fill', answer: 'ist' }, 'ost').status, 'wrong');
});

test('grade order: accepts alternatives', () => {
  const ex = { type: 'order', answer: 'Ich lerne heute Deutsch', alt: ['Heute lerne ich Deutsch'] };
  assert.equal(E.grade(ex, ['Heute', 'lerne', 'ich', 'Deutsch']).status, 'ok');
  assert.equal(E.grade(ex, ['Ich', 'lerne', 'heute', 'Deutsch']).status, 'ok');
  assert.equal(E.grade(ex, ['Ich', 'heute', 'Deutsch', 'lerne']).status, 'wrong');
});

test('grade match: partial credit', () => {
  const ex = { type: 'match', pairs: [{ l: 'a', r: '1' }, { l: 'b', r: '2' }] };
  assert.equal(E.grade(ex, ['1', '2']).score, 1);
  assert.equal(E.grade(ex, ['1', '1']).score, 0.5);
  assert.equal(E.grade(ex, ['2', '1']).status, 'wrong');
});

test('gating: next unit locked until previous passed', () => {
  const s = E.newState();
  assert.equal(E.unitStatus(cur, s, {}, 'u1'), 'open');
  assert.equal(E.unitStatus(cur, s, {}, 'u2'), 'locked');
  E.markLearned(s, 'u1');
  assert.equal(E.unitStatus(cur, s, {}, 'u1'), 'learned');
  E.finishPractice(s, 'u1', 0.9);
  assert.equal(E.unitStatus(cur, s, {}, 'u1'), 'practiced');
  assert.equal(E.unitStatus(cur, s, {}, 'u2'), 'locked');
  const r = E.finishTest(s, 'u1', 0.7, {}, '2026-12-09');
  assert.equal(r.passed, false);
  assert.equal(E.unitStatus(cur, s, {}, 'u2'), 'locked');
  const r2 = E.finishTest(s, 'u1', 0.8, {}, '2026-12-09');
  assert.equal(r2.passed, true);
  assert.equal(s.units.u1.attempts, 2);
  assert.equal(s.units.u1.best, 0.8);
  assert.equal(E.unitStatus(cur, s, {}, 'u2'), 'open');
  assert.equal(E.unitStatus(cur, s, {}, 'u3'), 'locked');
});

test('gating: teacher threshold and overrides', () => {
  const s = E.newState();
  assert.equal(E.finishTest(s, 'u1', 0.6, { threshold: 0.5 }, 'd').passed, true);
  const s2 = E.newState();
  assert.equal(E.unitStatus(cur, s2, { overrides: { u3: true } }, 'u3'), 'open');
  assert.equal(E.unitStatus(cur, s2, { overrides: { u1: 'passed' } }, 'u2'), 'open');
  assert.equal(E.unitStatus(cur, s2, { overrides: { u1: 'passed' } }, 'u1'), 'passed');
  assert.deepEqual(E.levelProgress(cur, s2, 'A0', { overrides: { u1: 'passed' } }), { done: 1, total: 1 });
  assert.equal(E.nextUnit(cur, s2, { overrides: { u1: 'passed' } }).id, 'u2');
  assert.equal(E.thresholdFor({ threshold: 5 }), E.PASS_DEFAULT);
});

test('stepAvailable follows learn -> practice -> test', () => {
  assert.equal(E.stepAvailable('open', 'practice'), false);
  assert.equal(E.stepAvailable('learned', 'practice'), true);
  assert.equal(E.stepAvailable('learned', 'test'), false);
  assert.equal(E.stepAvailable('practiced', 'test'), true);
  assert.equal(E.stepAvailable('locked', 'learn'), false);
});

test('nextUnit and levelProgress', () => {
  const s = E.newState();
  assert.equal(E.nextUnit(cur, s, {}).id, 'u1');
  E.finishTest(s, 'u1', 1, {}, 'd');
  assert.equal(E.nextUnit(cur, s, {}).id, 'u2');
  assert.deepEqual(E.levelProgress(cur, s, 'A0'), { done: 1, total: 1 });
  assert.deepEqual(E.levelProgress(cur, s, 'A1.1'), { done: 0, total: 2 });
});

test('streak: consecutive days, gap resets, same day idempotent', () => {
  const s = E.newState();
  E.recordActivity(s, '2026-12-01', 10);
  E.recordActivity(s, '2026-12-01', 10);
  assert.equal(s.streak, 1); assert.equal(s.xp, 20);
  E.recordActivity(s, '2026-12-02', 5);
  E.recordActivity(s, '2026-12-03', 5);
  assert.equal(s.streak, 3);
  assert.equal(E.liveStreak(s, '2026-12-04'), 3);
  assert.equal(E.liveStreak(s, '2026-12-05'), 0);
  E.recordActivity(s, '2026-12-06', 5);
  assert.equal(s.streak, 1);
  assert.equal(s.best_streak, 3);
});

test('dates across month/year', () => {
  assert.equal(E.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(E.addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(E.daysBetween('2026-12-01', '2026-12-09'), 8);
});

test('leitner: boxes, intervals, wrong resets', () => {
  const s = E.newState();
  const unit = { id: 'u1', vocab: [{ de: 'a' }, { de: 'b' }] };
  assert.equal(E.addUnitCards(s, unit, '2026-12-01'), 2);
  assert.equal(E.addUnitCards(s, unit, '2026-12-01'), 0);
  assert.deepEqual(E.dueCards(s, '2026-12-01'), ['u1:0', 'u1:1']);
  E.reviewCard(s, 'u1:0', true, '2026-12-01');
  assert.equal(s.cards['u1:0'].box, 1);
  assert.equal(s.cards['u1:0'].due, '2026-12-02');
  E.reviewCard(s, 'u1:0', true, '2026-12-02');
  assert.equal(s.cards['u1:0'].due, '2026-12-05'); // +3
  E.reviewCard(s, 'u1:0', false, '2026-12-05');
  assert.equal(s.cards['u1:0'].box, 0);
  assert.equal(s.cards['u1:0'].due, '2026-12-05');
  for (let i = 0; i < 10; i++) E.reviewCard(s, 'u1:1', true, '2026-12-01');
  assert.equal(s.cards['u1:1'].box, 6);
  assert.deepEqual(E.dueCards(s, '2026-12-05'), ['u1:0']);
});

test('dailyPlan: review done when nothing due, lesson step follows status', () => {
  const s = E.newState();
  let plan = E.dailyPlan(cur, s, {}, '2026-12-01');
  assert.equal(plan[0].done, true);
  assert.equal(plan[1].step, 'learn');
  E.markLearned(s, 'u1');
  plan = E.dailyPlan(cur, s, {}, '2026-12-01');
  assert.equal(plan[1].step, 'practice');
  E.finishPractice(s, 'u1', 1);
  plan = E.dailyPlan(cur, s, {}, '2026-12-01');
  assert.equal(plan[1].step, 'test');
  E.recordActivity(s, '2026-12-01', 1, 'write');
  assert.equal(E.dailyPlan(cur, s, {}, '2026-12-01').find((t) => t.key === 'write').done, true);
});

test('varsFor gender', () => {
  assert.equal(E.varsFor({ name: 'A', child_name: 'B' }).he_she, 'sie');
  assert.equal(E.varsFor({ gender: 'm' }).He_She, 'Er');
});

/* ===== أدوات الامتحان ===== */
test('grade cloze: partial credit per gap', () => {
  const ex = { type: 'cloze', gaps: [{ answer: 'weil' }, { answer: 'dass' }, { answer: 'wenn' }, { answer: 'aber' }] };
  assert.equal(E.grade(ex, ['weil', 'dass', 'wenn', 'aber']).status, 'ok');
  const g = E.grade(ex, ['weil', 'dass', 'x', 'y']);
  assert.equal(g.score, 0.5); assert.equal(g.status, 'almost');
  assert.equal(E.grade(ex, ['a', 'b', 'c', 'd']).status, 'wrong');
  assert.equal(E.grade(ex, ['Weil', ' dass ', 'wenn', 'aber']).score, 1);
  assert.equal(E.grade(ex, null).status, 'wrong');
});

test('weighted averages: cloze weight = gaps, sectionScores per section', () => {
  const cl = { type: 'cloze', gaps: [{}, {}, {}, {}] };
  assert.equal(E.weightOf(cl), 4); assert.equal(E.weightOf({ type: 'mcq' }), 1); assert.equal(E.weightOf({ type: 'mcq', w: 3 }), 3);
  const res = [{ score: 1, w: 1, sec: 'a' }, { score: 0, w: 1, sec: 'a' }, { score: 1, w: 4, sec: 'b' }];
  assert.equal(E.averageScore(res), 5 / 6);
  const ss = E.sectionScores(res);
  assert.equal(ss.a.score, 0.5); assert.equal(ss.b.score, 1); assert.equal(ss.a.n, 2);
  assert.equal(E.averageScore([{ score: 1 }, { score: 0 }]), 0.5); // بدون أوزان: المتوسط العادي
});

test('threshold: unit pass_threshold wins over teacher setting', () => {
  assert.equal(E.thresholdFor({ threshold: 0.9 }, { pass_threshold: 0.6 }), 0.6);
  assert.equal(E.thresholdFor({ threshold: 0.9 }, {}), 0.9);
  assert.equal(E.thresholdFor({}, null), E.PASS_DEFAULT);
});

test('finishMock: records best section scores, history, pass by unit threshold', () => {
  const st = E.newState(), unit = { pass_threshold: 0.6 };
  let r = E.finishMock(st, 'm1', 0.55, { lesen: { score: 0.5 }, hoeren: { score: 0.6 } }, { threshold: 0.9 }, '2026-12-10', unit);
  assert.equal(r.passed, false); assert.equal(st.units.m1.sections.lesen, 0.5);
  r = E.finishMock(st, 'm1', 0.7, { lesen: { score: 0.4 }, hoeren: { score: 0.9 } }, { threshold: 0.9 }, '2026-12-11', unit);
  assert.equal(r.passed, true); assert.equal(st.units.m1.sections.lesen, 0.5); assert.equal(st.units.m1.sections.hoeren, 0.9);
  assert.equal(st.units.m1.history.length, 2); assert.equal(st.units.m1.passedAt, '2026-12-11');
});

test('examInfo: days left, past, invalid', () => {
  assert.equal(E.examInfo({ exam: { date: '2027-01-10' } }, '2027-01-01').days, 9);
  assert.equal(E.examInfo({ exam: { date: '2027-01-10' } }, '2027-01-11').past, true);
  assert.equal(E.examInfo({ exam: { date: '' } }, '2027-01-01'), null);
  assert.equal(E.examInfo({}, '2027-01-01'), null);
  assert.equal(E.examInfo({ exam: { date: 'bald' } }, '2027-01-01'), null);
});

test('writingChecks: informal and formal registers, words, key points', () => {
  const task = { register: 'informal', min_words: 8, points: [{ text_ar: 'x', kw: ['dank'] }, { text_ar: 'y', kw: ['geschenk'] }] };
  const good = 'Liebe Anna,\nvielen Dank für deine Einladung. Ich komme gern.\nViele Grüße\nSalma';
  const r = E.writingChecks(good, task);
  assert.equal(r.checks.find((c) => c.key === 'anrede').ok, true);
  assert.equal(r.checks.find((c) => c.key === 'gruss').ok, true);
  assert.equal(r.checks.find((c) => c.key === 'pt0').ok, true);
  assert.equal(r.checks.find((c) => c.key === 'pt1').ok, false);
  const bad = E.writingChecks('Ich komme. Können Sie mir helfen', task);
  assert.equal(bad.checks.find((c) => c.key === 'anrede').ok, false);
  assert.equal(bad.checks.find((c) => c.key === 'du').ok, false); // Sie in der informellen Mail
  assert.equal(bad.checks.find((c) => c.key === 'len').ok, false);
  const f = E.writingChecks('Sehr geehrte Damen und Herren,\nich schreibe Ihnen.\nMit freundlichen Grüßen\nSalma', { register: 'formal' });
  assert.ok(f.checks.every((c) => c.ok), JSON.stringify(f.checks));
  const f2 = E.writingChecks('Hallo,\nkannst du mir helfen?\nTschüss', { register: 'formal' });
  assert.equal(f2.checks.find((c) => c.key === 'anrede').ok, false);
  assert.equal(f2.checks.find((c) => c.key === 'sie').ok, false);
  assert.equal(E.countWords('Hallo, wie geht’s ? !'), 3);
});
