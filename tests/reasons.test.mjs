import assert from 'node:assert/strict';
import test from 'node:test';
import { askReasons, dataIsOld } from '../js/rules.js';

const rule = (status, routes = ['oral']) => ({ routes, status, reviewed: true, source: 's' });
const data = { ingredients: {
  good: { name: 'good', rules: [rule('ok')] },
  drops: { name: 'drops', rules: [rule('ok', ['eye'])] },
  unsure: { name: 'unsure', rules: [rule('ask')] },
  'name:new': { name: 'Newdrug', rules: [] },
  'check:sources': { name: 'x', rules: [] },
} };
const why = (ingredients, route = 'oral') => askReasons(data, { ingredients, route });

test('each kind of Ask DAME says why', () => {
  assert.match(why(['name:new'])[0], /no Table A1 rule for Newdrug/);
  assert.match(why(['drops'])[0], /no rule for drops in this form/);
  assert.match(why(['drops'], null)[0], /how this medicine is taken/);
  assert.match(why(['unsure'])[0], /no clear yes or no/);
  assert.match(why(['good', 'check:sources'])[0], /disagree/);
  assert.match(askReasons(data, undefined)[0], /not in the medicine data/);
  assert.match(why([])[0], /No ingredients/);
});

test('other results have no reason line', () => {
  assert.deepEqual(why(['good']), []);
});

test('data counts as old after six months', () => {
  assert.equal(dataIsOld('26 December 2026', new Date(2027, 5, 26)), false);
  assert.equal(dataIsOld('26 December 2026', new Date(2027, 5, 27)), true);
  assert.equal(dataIsOld('n/a', new Date(2030, 0, 1)), false);
});
