// The photo service. It takes one photo from an unlocked copy of the app and asks Claude to read the
// box. The model, prompt and answer format are fixed here, so it can't be used for anything else.
// Nothing about the photo is stored or logged.
import { buildRequest } from '../js/photo.js';

export const ORIGINS = ['https://medcheck.wesleyjacoby.com', 'http://localhost:8000'];
const MAX_BODY = 2_000_000; // characters; the app's photos are well under half of this
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const DEVICE = /^[0-9a-f-]{36}$/;

const digest = async (text) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
async function sameToken(given, expected) {
  const [a, b] = await Promise.all([digest(given), digest(expected)]);
  return a.reduce((diff, byte, i) => diff | (byte ^ b[i]), 0) === 0;
}

// take(device) counts one photo and answers 'ok', or which limit is used up: 'device' or 'total'.
export async function handle(request, { token, apiKey, take, fetchFn = fetch }) {
  const origin = request.headers.get('origin');
  const cors = ORIGINS.includes(origin) ? { 'access-control-allow-origin': origin, vary: 'origin' } : {};
  const answer = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...cors } });

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: { ...cors,
      'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'authorization, content-type', 'access-control-max-age': '86400' } });
  }
  if (request.method !== 'POST') return answer(405, {});
  if (!token || !apiKey) return answer(503, {}); // a missing secret must never leave the service open
  const given = request.headers.get('authorization')?.replace(/^Bearer /, '') ?? '';
  if (!(await sameToken(given, token))) return answer(401, {});

  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY) return answer(413, {});
  const text = await request.text();
  if (text.length > MAX_BODY) return answer(413, {});
  let body;
  try { body = JSON.parse(text); }
  catch { return answer(400, {}); }
  const { image, device } = body ?? {};
  if (typeof image !== 'string' || !BASE64.test(image) || typeof device !== 'string' || !DEVICE.test(device)) return answer(400, {});

  // Counted before the call, so a burst of requests can't get past the limit.
  const counted = await take(device);
  if (counted !== 'ok') return answer(429, { limit: counted });

  let reply;
  try {
    const res = await fetchFn('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2026-10-21' },
      body: JSON.stringify(buildRequest(image)),
    });
    if (!res.ok) return answer(502, {});
    reply = await res.json();
  } catch {
    return answer(502, {});
  }
  return answer(200, { stop_reason: reply.stop_reason, content: reply.content });
}
