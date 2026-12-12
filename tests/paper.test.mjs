import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as E from '../js/engine.js';
import { validatePaper, paperHtml, paperPrompt, dictationWords, hasRead } from '../js/paper.js';

const cur = JSON.parse(fs.readFileSync(new URL('../content/curriculum.json', import.meta.url)));
const raws = E.flatUnits(cur).map((u) => JSON.parse(fs.readFileSync(new URL(`../content/units/${u.id}.json`, import.meta.url))));
const prof = { name: 'Salma', child_name: 'Omar' };

for (const raw of raws.filter((u) => u.paper)) {
  test(`${raw.id}: paper is valid and prints`, () => {
    const u = E.deepFill(raw, E.varsFor(prof));
    assert.deepEqual(validatePaper(u.paper), []);
    const html = paperHtml(u, { name: 'Salma', date: '1.1.2027' });
    assert.ok(html.includes('pp-trace') || html.includes('pp-free'));
    assert.ok(!/\{[a-z_]+\}/i.test(html), 'unresolved template');
    // كلمات الإملاء لا تظهر في ورقة الطالبة، وتصل للأستاذ في الـprompt
    const others = JSON.stringify(u.paper.sections.filter((s) => s.type !== 'dictation')).toLowerCase();
    for (const w of dictationWords(u)) {
      assert.ok(paperPrompt(u).includes(w));
      assert.ok(!new RegExp(`(?<![\\p{L}])${w.toLowerCase()}(?![\\p{L}])`, 'u').test(others), `dictation word visible elsewhere on the sheet: ${w}`);
    }
    assert.equal(hasRead(u), u.paper.sections.some((s) => s.type === 'read'));
  });
}

test('validatePaper catches bad input', () => {
  assert.ok(validatePaper(null).length);
  assert.ok(validatePaper({ title_ar: 'x', sections: [{ type: 'trace', title_ar: 't', lines: [] }] }).length);
  assert.ok(validatePaper({ title_ar: 'x', sections: [{ type: 'nope', title_ar: 't' }] }).length);
  assert.deepEqual(validatePaper({ title_ar: 'x', sections: [{ type: 'free', title_ar: 't', prompt_ar: 'p' }] }), []);
});

test('required paper gates the next unit until submitted', () => {
  const c = { levels: [{ id: 'A0', units: ['u1', 'u2'] }] };
  const unit = { paper: { required: true } };
  const st = E.newState();
  const info = E.finishTest(st, 'u1', 0.9, {}, '2027-01-01', unit);
  assert.equal(info.passed, true); assert.equal(info.pendingPaper, true);
  assert.equal(E.unitStatus(c, st, {}, 'u2'), 'locked');
  const sub = E.submitPaper(st, 'u1', '2027-01-02');
  assert.equal(sub.unlocked, true);
  assert.notEqual(E.unitStatus(c, st, {}, 'u2'), 'locked');
  assert.equal(st.units.u1.paperCount, 1);
});

test('paper first, test later still unlocks; optional paper never gates', () => {
  const c = { levels: [{ id: 'A0', units: ['u1', 'u2'] }] };
  const st = E.newState();
  assert.equal(E.submitPaper(st, 'u1', '2027-01-01').unlocked, false);
  assert.equal(E.finishTest(st, 'u1', 0.9, {}, '2027-01-02', { paper: { required: true } }).pendingPaper, false);
  assert.notEqual(E.unitStatus(c, st, {}, 'u2'), 'locked');
  const st2 = E.newState();
  E.finishTest(st2, 'u1', 0.9, {}, '2027-01-02', { paper: { required: false } });
  assert.notEqual(E.unitStatus(c, st2, {}, 'u2'), 'locked');
  const st3 = E.newState();
  E.finishTest(st3, 'u1', 0.4, {}, '2027-01-02', { paper: { required: true } });
  E.submitPaper(st3, 'u1', '2027-01-03');
  assert.equal(E.unitStatus(c, st3, {}, 'u2'), 'locked');
});
