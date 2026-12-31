import assert from 'node:assert/strict';
import test from 'node:test';
import { MODEL, PhotoError, buildRequest, matchBox, missingFrom, readBox } from '../js/photo.js';

const data = {
  ingredients: {
    p: { name: 'paracetamol', aliases: ['acetaminophen'] },
    c: { name: 'codeine' },
    i: { name: 'ibuprofen' },
  },
  products: [
    { name: 'DOLOR TABLETS', form: 'Tablet, swallowed', ingredients: ['p'], strength: 'Paracetamol 500 mg' },
    { name: 'DOLOR CO', form: 'Tablet, swallowed', ingredients: ['p', 'c'], strength: 'Paracetamol 500 mg, Codeine Phosphate 8 mg' },
    { name: 'DOLORITE', form: 'Tablet, swallowed', ingredients: ['i'] },
  ],
};
const box = (name, ingredients = [], strength = '') => ({ name, ingredients, strength, form: '' });
const names = (result) => result.matches.map((m) => m.product.name);

test('matches whole words of the name only', () => {
  assert.deepEqual(names(matchBox(data, box('Dolor'))).sort(), ['DOLOR CO', 'DOLOR TABLETS']);
  assert.deepEqual(names(matchBox(data, box('Dolr'))), []);
  assert.deepEqual(names(matchBox(data, box('Dolor Tablets 500 mg'))).length, 2);
});

test('an unknown variant shows the brand family, with what is missing', () => {
  const result = matchBox(data, box('Dolor Night', ['Paracetamol', 'Diphenhydramine HCl']));
  assert.equal(result.total, 2);
  assert.ok(result.matches.every((m) => m.missing.includes('Diphenhydramine HCl')));
});

test('an ingredient on the box but not in the entry is reported', () => {
  const [plain, co] = data.products;
  assert.deepEqual(missingFrom(data, plain, ['Paracetamol', 'Codeine phosphate']), ['Codeine phosphate']);
  assert.deepEqual(missingFrom(data, co, ['Acetaminophen', 'Codeine phosphate']), []);
});

test('the entry with the ingredients on the box comes first', () => {
  assert.equal(names(matchBox(data, box('Dolor', ['Paracetamol', 'Codeine'])))[0], 'DOLOR CO');
  assert.equal(names(matchBox(data, box('Dolor', ['Paracetamol'])))[0], 'DOLOR TABLETS');
});

const reply = (body, ok = true, status = 200) => async () => ({ ok, status, json: async () => body });
const answer = (value, stop = 'end_turn') => ({ stop_reason: stop,
  content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: JSON.stringify(value) }] });

test('reads the reply past any thinking block', async () => {
  const read = await readBox('k', 'd', 'abc', reply(answer(box(' Dolor ', ['Paracetamol', '']))));
  assert.deepEqual(read, box('Dolor', ['Paracetamol']));
  assert.equal(buildRequest('abc').model, MODEL);
});

test('anything short of a clean reading is an error', async () => {
  for (const fetchFn of [
    reply(answer(box('Dolor'), 'refusal')),
    reply(answer(box('Dolor'), 'max_tokens')),
    reply(answer(box(''))),
    reply({ stop_reason: 'end_turn', content: [] }),
    reply({}, false, 401),
    reply({ limit: 'device' }, false, 429),
    async () => { throw new TypeError('offline'); },
  ]) await assert.rejects(readBox('k', 'd', 'abc', fetchFn), PhotoError);
});
