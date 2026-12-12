import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as E from '../js/engine.js';

const cur = JSON.parse(fs.readFileSync(new URL('../content/curriculum.json', import.meta.url)));
const units = E.flatUnits(cur).map((u) => JSON.parse(fs.readFileSync(new URL(`../content/units/${u.id}.json`, import.meta.url))));
const profiles = [{ name: 'Salma', child_name: 'Omar' }, { name: 'Omar', child_name: 'Lina', gender: 'm' }];

function perfectAnswer(ex) {
  if (ex.type === 'cloze') return ex.gaps.map((g) => g.answer);
  if (ex.type === 'mcq') return ex.answer;
  if (ex.type === 'fill') return ex.answer;
  if (ex.type === 'order') return ex.answer.split(' ');
  if (ex.type === 'match') return ex.pairs.map((p) => p.r);
}

for (const raw of units) {
  for (const prof of profiles) {
    const u = E.deepFill(raw, E.varsFor(prof));
    test(`${u.id} (${prof.name}): structure and self-grading`, () => {
      assert.ok(u.title_ar && u.title_de && u.goal_ar);
      const mock = u.kind === 'mock';
      const exs = mock ? E.mockItems(u) : [...u.practice, ...u.test];
      if (mock) {
        assert.ok(u.sections.length >= 2 && E.mockMinutes(u) > 0 && u.pass_threshold > 0);
        for (const s of u.sections) assert.ok(s.id && s.title_ar && s.minutes > 0 && s.items.length, `section ${s.id}`);
      } else {
        assert.ok(u.vocab.length >= 8);
        assert.ok(u.learn.length >= 2);
        assert.ok(u.writing.prompt_ar && u.writing.example_de);
        for (const arr of [u.practice, u.test]) assert.equal(new Set(arr.map((e) => e.id)).size, arr.length, 'ids unique');
      }
      if (mock) assert.equal(new Set(exs.map((e) => e.id)).size, exs.length, 'mock ids unique');
      for (const ex of exs) {
        assert.ok(!/\{\w+\}/.test(JSON.stringify(ex)), `unfilled template in ${ex.id}`);
        if (ex.passage_id) assert.ok(u.texts?.[ex.passage_id], `${ex.id}: passage_id ${ex.passage_id} missing in texts`);
        if (ex.type === 'mcq') { assert.ok(ex.options[ex.answer] != null, `${ex.id}: answer index`); assert.equal(new Set(ex.options).size, ex.options.length, `${ex.id}: duplicate options`); }
        if (ex.type === 'order') {
          const a = ex.answer.toLowerCase().split(' ').sort().join('|');
          const w = ex.words.map((x) => x.toLowerCase()).sort().join('|');
          assert.equal(w, a, `${ex.id}: words must equal answer words`);
          for (const alt of ex.alt || []) assert.equal(alt.toLowerCase().split(' ').sort().join('|'), a, `${ex.id}: alt words`);
        }
        if (ex.type === 'match') assert.ok(ex.pairs.length >= 3 && new Set(ex.pairs.map((p) => p.r)).size === ex.pairs.length, `${ex.id}: unique right sides`);
        if (ex.type === 'cloze') {
          const n = [...ex.text.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1]));
          assert.deepEqual(n, ex.gaps.map((_, i) => i + 1), `${ex.id}: gap markers must be 1..n in order`);
          ex.gaps.forEach((g, i) => { const o = g.options || ex.bank; assert.ok(o && o.includes(g.answer), `${ex.id}: gap ${i + 1} answer must be among options`); });
          if (ex.bank) assert.equal(new Set(ex.gaps.map((g) => g.answer)).size, ex.gaps.length, `${ex.id}: bank answers must be distinct`);
        }
        if (ex.listen) assert.ok(ex.listen.length > 20);
        const g = E.grade(ex, perfectAnswer(ex));
        assert.equal(g.score, 1, `${u.id}/${ex.id} perfect answer must score 1 (${g.note})`);
      }
      const w = u.writing?.task;
      if (w) { assert.ok(['formal', 'informal'].includes(w.register) && w.min_words > 0 && w.points.length >= 3); for (const p of w.points) assert.ok(p.kw?.length, 'point keywords'); }
    });
  }
}

// بنك مهام الكتابة
test('writing bank: valid tasks and their examples pass their own checks', () => {
  const bank = JSON.parse(fs.readFileSync(new URL('../content/writing-bank.json', import.meta.url)));
  assert.ok(bank.length >= 4);
  const ids = new Set(bank.map((b) => b.id)); assert.equal(ids.size, bank.length);
  for (const b0 of bank) {
    const b = E.deepFill(b0, E.varsFor({ name: 'Salma' }));
    assert.ok(['formal', 'informal'].includes(b.register) && b.points.length === 4 && b.situation_de && b.example_de, b.id);
    const r = E.writingChecks(b.example_de, b);
    const failed = r.checks.filter((c) => !c.ok);
    assert.deepEqual(failed.map((c) => c.key), [], `${b.id}: example fails checks: ${failed.map((c) => c.label_ar)}`);
  }
});
