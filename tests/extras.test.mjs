import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { flyTimes } from '../js/waits.js';
import { createStore } from '../js/store.js';
import { alternatives, productResult, signature } from '../js/rules.js';

const start = new Date(2026, 0, 1, 8, 0);
const sample = () => JSON.parse(readFileSync(new URL('../data/sample.json', import.meta.url)));

test('waits become times, and a range keeps both ends', () => {
  assert.deepEqual(flyTimes(start, '72 hours').times.map((t) => t.date), [new Date(2026, 0, 4, 8, 0)]);
  assert.deepEqual(flyTimes(start, '24-48 hours').times.map((t) => t.date), [new Date(2026, 0, 2, 8, 0), new Date(2026, 0, 3, 8, 0)]);
  assert.equal(flyTimes(start, 'More than 8 hours').times[0].label, 'After');
  assert.match(flyTimes(start, '48 hours without side effects').proviso, /side effects/);
  assert.deepEqual(flyTimes(new Date(2026, 10, 30), 'At least 3 months').times[0].date, new Date(2027, 1, 28));
});

test('wording that is not understood gets no time', () => {
  for (const wait of ['a while', '24 to 48 hours', '', undefined]) assert.equal(flyTimes(start, wait), null);
  assert.equal(flyTimes(new Date('nonsense'), '24 hours'), null);
});

test('every wait in the rules can be timed and says what it counts from', () => {
  const { entries } = JSON.parse(readFileSync(new URL('../rules/table-a1.json', import.meta.url)));
  for (const e of entries.filter((e) => e.wait && e.status === 'ok')) {
    assert.ok(flyTimes(start, e.wait), e.id);
    assert.ok(['first', 'last'].includes(e.from), e.id);
  }
});

test('cupboard and log are kept, and bad storage does not break them', () => {
  const memory = new Map();
  const store = createStore({ getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v) });
  store.save('A|x', 's1', 'Acceptable');
  store.save('A|x', 's2', 'Ask DAME');
  assert.deepEqual(store.cupboard(), [{ key: 'A|x', sig: 's2', label: 'Ask DAME' }]);
  store.addDose('A|x', start);
  store.addDose('B|y', new Date(2026, 0, 2));
  assert.equal(store.log()[0].key, 'B|y');
  store.removeDose('B|y', store.log()[0].at);
  assert.equal(store.log().length, 1);
  const broken = createStore({ getItem: () => 'not json', setItem: () => { throw new Error('full'); } });
  assert.deepEqual(broken.cupboard(), []);
  assert.equal(broken.addDose('A|x', start), false);
});

test('a changed result changes the signature', () => {
  const data = sample();
  const trialol = data.products.find((p) => p.name === 'Trialol');
  const before = signature(productResult(data, trialol));
  data.ingredients.d.rules[0].wait = '48 hours';
  assert.notEqual(signature(productResult(data, trialol)), before);
});

test('alternatives are acceptable, same group and same route', () => {
  const data = sample();
  const trialol = data.products.find((p) => p.name === 'Trialol');
  assert.deepEqual(alternatives(data, trialol), [{ group: 'Sample pain relief', options: [{ name: 'Ingredient B', conditional: false }] }]);
  assert.deepEqual(alternatives(data, { ...trialol, route: null }), []);
  data.ingredients.b.rules[0].reviewed = false;
  assert.deepEqual(alternatives(data, trialol), []);
});
