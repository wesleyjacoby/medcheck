import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { productResult, search } from '../js/rules.js';

const rule = (extra) => ({ routes: ['oral'], status: 'ok', reviewed: true, source: 'x', ...extra });
const run = (rules, route = 'oral', ids = ['i']) =>
  productResult({ ingredients: { i: { name: 'I', rules } } }, { route, ingredients: ids });

test('a plain reviewed rule can be acceptable', () => assert.equal(run([rule()]).status, 'ok'));

test('anything unknown or uncheckable is never acceptable', () => {
  const cases = {
    'unknown ingredient': run([rule()], 'oral', ['nope']),
    'no ingredients': run([rule()], 'oral', []),
    'one ingredient unmapped': run([rule()], 'oral', ['i', 'nope']),
    'no rules': run([]),
    'unreviewed': run([rule({ reviewed: false })]),
    'missing reviewed flag': run([rule({ reviewed: undefined })]),
    'unknown status': run([rule({ status: 'fine' })]),
    'other route': run([rule()], 'eye'),
    'route unknown': run([rule()], null),
    'rule without routes': run([rule({ routes: undefined })]),
    'wait': run([rule({ wait: '24 hours' })]),
    'condition': run([rule({ condition: 'short course' })]),
    'dose limit': run([rule({ maxDose: '25 mg a day' })]),
    'no source wording': run([rule({ source: '' })]),
    'one clean and one conditional rule': run([rule(), rule({ wait: '1 day' })]),
  };
  for (const [name, result] of Object.entries(cases)) assert.equal(result.status, 'ask', name);
});

test('a note-only condition stays acceptable and travels with the result', () => {
  const noted = rule({ condition: 'short course', noteOnly: true });
  assert.equal(run([noted]).status, 'ok');
  assert.deepEqual(run([noted]).notes, ['short course']);
  assert.equal(run([noted, rule({ maxDose: '1 mg' })]).status, 'ask');
  assert.equal(run([rule({ condition: 'c', noteOnly: true, wait: '1 day' })]).status, 'ask');
  assert.equal(run([rule({ condition: 'c', noteOnly: true, reviewed: false })]).status, 'ask');
  assert.deepEqual(run([noted, rule({ status: 'no' })]).notes, []);
});

test('the most restrictive status wins', () => {
  assert.equal(run([rule(), rule({ status: 'no' })]).status, 'no');
  assert.equal(run([rule({ status: 'no' })], 'oral', ['i', 'nope']).status, 'no');
});

test('waits show under ask only, and only from reviewed rules', () => {
  assert.deepEqual(run([rule({ wait: '24 hours' })]).waits, [{ name: 'I', wait: '24 hours' }]);
  assert.deepEqual(run([rule({ wait: '24 hours' }), rule({ status: 'no' })]).waits, []);
  assert.deepEqual(run([rule({ wait: '24 hours', reviewed: false })]).waits, []);
});

test('sample data gives the expected results', () => {
  const data = JSON.parse(readFileSync(new URL('../data/sample.json', import.meta.url)));
  const got = data.products.map((p) => `${p.name} ${p.route} ${productResult(data, p).status}`);
  assert.deepEqual(got, ['Samplex 200 oral no', 'Trialol oral ask', 'Placebex oral ok', 'Mockamol oral ask',
    'Demozine oral ask', 'Dropex oral no', 'Dropex eye ok', 'Limitol oral ask', 'Notex oral ok']);
});

test('search finds brands, ingredients and aliases', () => {
  const data = JSON.parse(readFileSync(new URL('../data/sample.json', import.meta.url)));
  assert.equal(search(data, 'drop').length, 2);
  assert.ok(search(data, 'ingredeint').some((p) => p.name === 'Placebex'));
  assert.equal(search(data, 'p').length, 0);
});

test('Table A1 draft rules are well formed and behave', async () => {
  const { ingredientsFromRules } = await import('../scripts/rules-to-ingredients.mjs');
  const table = JSON.parse(readFileSync(new URL('../rules/table-a1.json', import.meta.url)));
  for (const e of table.entries) {
    assert.ok(['ok', 'ask', 'no'].includes(e.status) && e.source && e.names.every(Boolean), e.id);
    assert.ok(e.routes.every((r) => ['any', 'oral', 'injection', 'inhaled', 'eye', 'topical'].includes(r)), e.id);
  }
  const get = (rules, id, route = 'oral') =>
    productResult({ ingredients: ingredientsFromRules(rules) }, { route, ingredients: [id] }).status;
  for (const id of ['omeprazole', 'enalapril', 'paracetamol']) assert.equal(get(table, id), 'ask', `unapproved ${id}`);

  const approved = { ...table, entries: table.entries.map((e) => ({ ...e, reviewed: true })) };
  const expected = [['omeprazole', 'oral', 'ok'], ['omeprazole', 'injection', 'ask'], ['paracetamol', 'oral', 'ok'],
    ['loratadine', 'oral', 'ok'], ['aspirin', 'oral', 'ask'], ['temazepam', 'oral', 'ask'], ['sumatriptan', 'oral', 'no'], ['codeine', 'oral', 'no'],
    ['pilocarpine', 'eye', 'no'], ['acetazolamide', 'oral', 'no'], ['mefloquine', 'oral', 'no'],
    ['amoxicillin', 'oral', 'ask'], ['amoxicillin', 'injection', 'no'], ['budesonide', 'inhaled', 'ok'],
    ['budesonide', 'oral', 'no'], ['chloramphenicol', 'eye', 'ask']];
  for (const [id, route, status] of expected) assert.equal(get(approved, id, route), status, `${id} ${route}`);
});
