import assert from 'node:assert/strict';
import test from 'node:test';
import { TERMS_VERSION, accept, hasAccepted } from '../js/terms.js';

const memory = (start = {}) => {
  const items = new Map(Object.entries(start));
  return { getItem: (k) => items.get(k) ?? null, setItem: (k, v) => items.set(k, String(v)) };
};
const blocked = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };

test('the terms are not accepted until the pilot accepts them', () => {
  const storage = memory();
  assert.equal(hasAccepted(storage), false);
  accept(storage);
  assert.equal(hasAccepted(storage), true);
});

test('accepting an older wording does not count', () => {
  assert.equal(hasAccepted(memory({ 'medcheck-terms': String(TERMS_VERSION - 1) })), false);
});

test('blocked storage asks again and does not fail', () => {
  assert.doesNotThrow(() => accept(blocked));
  assert.equal(hasAccepted(blocked), false);
});
