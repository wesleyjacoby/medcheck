import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { INTRO, LIABILITY } from '../js/terms.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('the terms page says what the accept screen says, and works offline', () => {
  const page = read('terms.html');
  assert.ok(page.includes(INTRO.replace('This is', 'Fit to fly? is')));
  assert.ok(page.includes(LIABILITY.replace('using it.', 'using the app.')));
  assert.match(read('sw.js'), /'terms\.html'/);
});
