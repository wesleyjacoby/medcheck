import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { askReasons, productResult, search } from '../js/rules.js';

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
    'rule status "wait" is not a rule status': run([rule({ status: 'wait' })]),
    'no source wording': run([rule({ source: '' })]),
  };
  for (const [name, result] of Object.entries(cases)) assert.equal(result.status, 'ask', name);
});

test('conditions and dose limits stay acceptable and travel with the result', () => {
  const limited = run([rule({ condition: 'short course' }), rule({ maxDose: 'the daily allowance' })]);
  assert.equal(limited.status, 'ok');
  assert.deepEqual(limited.notes, ['short course', 'Dose limit: the daily allowance']);
  assert.equal(run([rule({ condition: 'c', reviewed: false })]).status, 'ask');
  assert.deepEqual(run([rule({ condition: 'c' }), rule({ status: 'no' })]).notes, []);
});

test('a stated wait shows as wait, never as acceptable', () => {
  assert.equal(run([rule({ wait: '24 hours', condition: 'c' })]).status, 'wait');
  assert.equal(run([rule(), rule({ wait: '1 day' })]).status, 'wait');
  assert.equal(run([rule({ wait: '1 day' })], 'oral', ['i', 'nope']).status, 'ask');
  assert.equal(run([rule({ wait: '1 day' }), rule({ status: 'no' })]).status, 'no');
});

test('the most restrictive status wins', () => {
  assert.equal(run([rule(), rule({ status: 'no' })]).status, 'no');
  assert.equal(run([rule({ status: 'no' })], 'oral', ['i', 'nope']).status, 'no');
});

test('waits show under wait or ask, and only from reviewed rules', () => {
  assert.deepEqual(run([rule({ wait: '24 hours' })]).waits, [{ name: 'I', wait: '24 hours' }]);
  assert.deepEqual(run([rule({ wait: '24 hours' }), rule({ status: 'ask' })]).waits, [{ name: 'I', wait: '24 hours' }]);
  assert.deepEqual(run([rule({ wait: '24 hours' }), rule({ status: 'no' })]).waits, []);
  assert.deepEqual(run([rule({ wait: '24 hours', reviewed: false })]).waits, []);
});

test('sample data gives the expected results', () => {
  const data = JSON.parse(readFileSync(new URL('../data/sample.json', import.meta.url)));
  const got = data.products.map((p) => `${p.name} ${p.route} ${productResult(data, p).status}`);
  assert.deepEqual(got, ['Samplex 200 oral no', 'Trialol oral wait', 'Placebex oral ok', 'Mockamol oral ask',
    'Demozine oral ask', 'Dropex oral no', 'Dropex eye ok', 'Limitol oral ok', 'Notex oral ok']);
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
  const none = { ...table, entries: table.entries.map((e) => ({ ...e, reviewed: false })) };
  for (const id of ['omeprazole', 'enalapril', 'paracetamol']) assert.equal(get(none, id), 'ask', `unapproved ${id}`);
  // As approved by the owner.
  for (const [id, status] of [['omeprazole', 'ok'], ['aspirin', 'ok'], ['temazepam', 'wait'], ['codeine', 'no'],
    ['sumatriptan', 'no'], ['fluoxetine', 'ask']]) assert.equal(get(table, id), status, `approved data ${id}`);

  const approved = { ...table, entries: table.entries.map((e) => ({ ...e, reviewed: true })) };
  const expected = [['omeprazole', 'oral', 'ok'], ['omeprazole', 'injection', 'ask'], ['paracetamol', 'oral', 'ok'],
    ['loratadine', 'oral', 'ok'], ['aspirin', 'oral', 'ok'], ['temazepam', 'oral', 'wait'],
    ['fluoxetine', 'oral', 'ask'], ['digoxin', 'oral', 'ask'], ['sildenafil', 'oral', 'wait'], ['sumatriptan', 'oral', 'no'], ['codeine', 'oral', 'no'],
    ['pilocarpine', 'eye', 'no'], ['acetazolamide', 'oral', 'no'], ['mefloquine', 'oral', 'no'],
    ['amoxicillin', 'oral', 'wait'], ['amoxicillin', 'injection', 'no'], ['budesonide', 'inhaled', 'ok'],
    ['budesonide', 'oral', 'no'], ['chloramphenicol', 'eye', 'ask']];
  for (const [id, route, status] of expected) assert.equal(get(approved, id, route), status, `${id} ${route}`);
});

const dosed = (strength, rules, name = 'Drug') => {
  const data = { ingredients: { d: { name, aliases: ['other name'], rules } } };
  const product = { route: 'oral', strength, ingredients: ['d'] };
  return { ...productResult(data, product), reasons: askReasons(data, product) };
};

test('a tablet over the only dose limit is Ask DAME', () => {
  const limit = [rule({ maxDose: '40 mg a day' })];
  assert.equal(dosed('Drug 40 mg', limit).status, 'ok');
  assert.equal(dosed('EACH TABLET CONTAINS DRUG A 20,0 mg', limit).status, 'ok');
  assert.equal(dosed('Other name 40 mg', limit).status, 'ok');
  const strong = dosed('Drug 500 mg', limit);
  assert.equal(strong.status, 'ask');
  assert.deepEqual(strong.notes, []);
  assert.deepEqual(strong.reasons, ['The strength of Drug here, 500 mg, is more than the limit of 40 mg a day.']);
  assert.equal(dosed('Drug 1 g', limit).status, 'ask');
  assert.equal(dosed('Drug 20 mg / Drug 50 mg', limit).status, 'ask');
});

test('a strength that cannot be read against a limit is Ask DAME', () => {
  const limit = [rule({ maxDose: '40 mg a day' })];
  for (const strength of ['', undefined, 'Drug mg', 'Drug', 'Drug 10 mg/ml', 'Another 10 mg']) {
    assert.equal(dosed(strength, limit).status, 'ask', String(strength));
  }
});

test('uses are alternatives, and one that does not fit says so', () => {
  const uses = [rule({ condition: 'short course', use: 'Pain' }), rule({ maxDose: '150 mg a day', use: 'Low dose' })];
  const low = dosed('Drug 81 mg', uses);
  assert.equal(low.status, 'ok');
  assert.deepEqual(low.choices, [{ name: 'Drug', uses: ['Pain. short course', 'Low dose. Dose limit: 150 mg a day'] }]);
  assert.deepEqual(low.notes, []);
  const high = dosed('Drug 300 mg', uses);
  assert.equal(high.status, 'ok');
  assert.deepEqual(high.choices, []);
  assert.deepEqual(high.notes, ['Pain. short course']);
  assert.match(high.excluded[0], /300 mg, is more than the limit of 150 mg a day for this use: Low dose/);
});
