import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('the version in the footer matches the offline cache', () => {
  const app = read('js/app.js').match(/const VERSION = (\d+);/)?.[1];
  const cache = read('sw.js').match(/const CACHE = 'medcheck-v(\d+)';/)?.[1];
  assert.ok(app);
  assert.equal(app, cache);
});
