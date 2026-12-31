// Cloudflare Worker entry. One Durable Object holds the day's counts, so two requests can't both
// take the last photo.
import { DurableObject } from 'cloudflare:workers';
import { handle } from './handler.js';
import { takeOne } from './limits.js';

export class Counter extends DurableObject {
  take(device) {
    return this.ctx.blockConcurrencyWhile(() => takeOne(this.ctx.storage, device));
  }
}

export default {
  fetch: (request, env) => handle(request, {
    token: env.TOKEN,
    apiKey: env.ANTHROPIC_API_KEY,
    take: (device) => env.COUNTER.get(env.COUNTER.idFromName('all')).take(device),
  }),
};
