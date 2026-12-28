import test from 'node:test';
import assert from 'node:assert/strict';
import { compareKey, exactMatch, parseIngredients, proposeMatch, routeAndForm, strengthText } from '../scripts/register.mjs';

const known = new Map([['codeine', 'codeine'], ['venlafaxine', 'venlafaxine'], ['sodium citrate', 'sodium citrate']]);

test('register text is split into ingredients', () => {
  assert.deepEqual(parseIngredients('EACH TABLET CONTAINS \nLOPINAVIR 200,0 mg\nRITONAVIR 50,0 mg'),
    { names: ['lopinavir', 'ritonavir'], complete: true, empty: false });
  assert.deepEqual(parseIngredients('EACH CAPSULE CONTAINS X HYDROCHLORIDE EQUIVALENT TO X 1 000 mg').names,
    ['x hydrochloride equivalent to x']);
});

test('text that is not read completely says so', () => {
  for (const text of ['EACH TABLET CONTAINS: A 5 mg B', 'DIPHENHYDRAMINE HCL', 'None', '', null,
    'EACH TABLET CONTAINS A 5 mg EQUIVALENT TO 3 mg B']) assert.equal(parseIngredients(text).complete, false, String(text));
});

test('only whole names match, and salts are proposals', () => {
  assert.equal(exactMatch('venlafaxine hydrochloride equivalent to venlafaxine', known), 'venlafaxine');
  assert.equal(exactMatch('codeine phosphate', known), null);
  assert.equal(proposeMatch('codeine phosphate', known), 'codeine');
  assert.equal(exactMatch('dihydrocodeine', known), null);
  assert.equal(proposeMatch('dihydrocodeine tartrate', known), null);
  assert.equal(compareKey('sodium citrate'), 'sodium citrate');
  assert.notEqual(compareKey('sodium citrate'), compareKey('sodium chloride'));
});

test('route is only given when nothing contradicts it', () => {
  assert.equal(routeAndForm('X', 'EACH TABLET CONTAINS').route, 'oral');
  assert.equal(routeAndForm('X VAGINAL TABLET', 'EACH TABLET CONTAINS').route, null);
  assert.equal(routeAndForm('X EYE DROPS', 'EACH 1 ml CONTAINS').route, 'eye');
  assert.equal(routeAndForm('X', 'EACH TABLET CONTAINS', ['INJ']).route, null);
  assert.equal(routeAndForm('X', 'EACH 5 ml SOLUTION CONTAINS').route, null);
  assert.equal(routeAndForm('X', '', ['TAB', 'INJ']).route, null);
});

test('packet wording and a letter O for a zero are taken off the ingredient', () => {
  for (const text of ['TABLET\nLORATADINE 1O MG', 'EACH 5 ml SYRUP CONAINS\nLORATADINE 5 mg', 'TABLET: LORATADINE 10 mg']) {
    assert.deepEqual(parseIngredients(text).names, ['loratadine'], text);
    assert.equal(parseIngredients(text).complete, true);
  }
  assert.deepEqual(parseIngredients('SOLUTION OF IRON 5 mg').names, ['solution of iron']);
});

test('a missing amount in the price file falls back to the register wording', () => {
  assert.equal(strengthText([['A', '5 mg']], 'A 10 mg'), 'A 5 mg');
  assert.equal(strengthText([['A', '5 mg'], ['B', '']], 'A 5 mg  B 25 mg'), 'A 5 mg B 25 mg');
  assert.equal(strengthText([['A', '']], ''), 'A');
  assert.equal(strengthText(undefined, 'A 10 mg'), 'A 10 mg');
  assert.equal(strengthText(undefined, ''), '');
});
