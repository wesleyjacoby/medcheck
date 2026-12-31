import assert from 'node:assert/strict';
import test from 'node:test';
import { handle } from '../worker/handler.js';
import { PER_DEVICE, TOTAL, dayOf, takeOne } from '../worker/limits.js';

const DEVICE = '00000000-0000-4000-8000-000000000000';
const post = (body, token = 'secret') => new Request('https://photo.test', { method: 'POST',
  headers: { authorization: `Bearer ${token}`, origin: 'https://medcheck.wesleyjacoby.com' }, body: JSON.stringify(body) });

const service = (limit = 'ok') => {
  const sent = [];
  return { sent, token: 'secret', apiKey: 'key', take: async () => limit,
    fetchFn: async (url, options) => { sent.push(JSON.parse(options.body));
      return new Response(JSON.stringify({ stop_reason: 'end_turn', content: [], usage: {} })); } };
};

test('passes a photo on with the fixed request and nothing the caller adds', async () => {
  const s = service();
  const res = await handle(post({ image: 'abcd', device: DEVICE, model: 'other', system: 'do something else' }), s);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('access-control-allow-origin'), 'https://medcheck.wesleyjacoby.com');
  assert.deepEqual(await res.json(), { stop_reason: 'end_turn', content: [] });
  assert.equal(s.sent[0].model, 'claude-haiku-5-5');
  assert.equal(s.sent[0].system, undefined);
});

test('nothing reaches Claude without the token, a photo and room under the limit', async () => {
  for (const [request, s, status] of [
    [post({ image: 'abcd', device: DEVICE }, 'wrong'), service(), 401],
    [post({ image: 'abcd', device: DEVICE }), { ...service(), token: undefined }, 503],
    [post({ image: 'not base64!', device: DEVICE }), service(), 400],
    [post({ image: 'abcd', device: 'x' }), service(), 400],
    [post({ image: 'a'.repeat(2_000_001), device: DEVICE }), service(), 413],
    [post({ image: 'abcd', device: DEVICE }), service('device'), 429],
  ]) {
    assert.equal((await handle(request, s)).status, status);
    assert.equal(s.sent.length, 0);
  }
});

const memory = () => {
  const items = new Map();
  return { get: async (k) => items.get(k), put: async (k, v) => items.set(k, v), deleteAll: async () => items.clear() };
};

test('a phone stops at its limit, everyone stops at the total, and a new day starts again', async () => {
  const storage = memory();
  for (let i = 0; i < PER_DEVICE; i++) assert.equal(await takeOne(storage, 'a', '2027-01-01'), 'ok');
  assert.equal(await takeOne(storage, 'a', '2027-01-01'), 'device');
  for (let i = PER_DEVICE; i < TOTAL; i++) assert.equal(await takeOne(storage, `phone${i}`, '2027-01-01'), 'ok');
  assert.equal(await takeOne(storage, 'new', '2027-01-01'), 'total');
  assert.equal(await takeOne(storage, 'a', '2027-01-02'), 'ok');
});

test('the day changes at midnight in South Africa', () => {
  assert.equal(dayOf(Date.UTC(2026, 11, 31, 21, 59)), '2026-12-31');
  assert.equal(dayOf(Date.UTC(2026, 11, 31, 22, 0)), '2027-01-01');
});
