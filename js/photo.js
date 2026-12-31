// Reads a photo of a medicine box with Claude and suggests entries from the local data.
// It never decides a status. The pilot taps the matching entry, and anything on the box that the
// entry lacks turns the result into "ask".
// Plain fetch: the app has no build step and no dependencies.
import { productKey } from './rules.js';

export const MODEL = 'claude-haiku-5-5';
export const MATCH_LIMIT = 8;
// The owner's photo service (worker/). The token for it is inside the encrypted data.
export const PHOTO_URL = 'https://medcheck-photo.wesleyjacoby.com';
const LONG_EDGE = 1568;

export class PhotoError extends Error {}

const PROMPT = `This is a photo of medicine packaging. Copy what is printed on it.
- name: the brand or product name, including words that tell variants apart (for example "Cold & Flu", "Co", "Extra").
- ingredients: each active ingredient as printed, without amounts. Leave out inactive ingredients.
- strength: the amounts as printed.
- form: tablet, capsule, syrup, eye drops, cream and so on.
Only report what you can read. Use an empty string or an empty list for anything you cannot read. Do not fill in from what you know about the brand.`;

const SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    ingredients: { type: 'array', items: { type: 'string' } },
    strength: { type: 'string' },
    form: { type: 'string' },
  },
  required: ['name', 'ingredients', 'strength', 'form'],
  additionalProperties: false,
};

export const buildRequest = (jpegBase64) => ({
  model: MODEL,
  max_tokens: 4000,
  output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
  messages: [{
    role: 'user',
    content: [
      { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: jpegBase64 } },
      { type: 'text', text: PROMPT },
    ],
  }],
});

const HTTP_ERRORS = {
  401: 'The photo service did not accept this copy of the app. Close and reopen it with signal, or type the name instead.',
  413: 'That photo is too large.',
};
const LIMITS = {
  device: "You have used today's photos on this phone. Type the name instead.",
  total: 'The photo service has reached its limit for today. Type the name instead.',
};
const UNREADABLE = 'Could not read the box. Try again, closer and in good light, or type the name.';

export async function readBox(token, device, jpegBase64, fetchFn = fetch) {
  let res;
  try {
    res = await fetchFn(PHOTO_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ image: jpegBase64, device }),
    });
  } catch {
    throw new PhotoError('Could not reach the photo service. A photo needs signal. Type the name instead.');
  }
  if (!res.ok) {
    const limit = res.status === 429 ? (await res.json().catch(() => null))?.limit : null;
    throw new PhotoError(LIMITS[limit] ?? HTTP_ERRORS[res.status] ?? `The photo service did not answer properly (error ${res.status}). Type the name instead.`);
  }
  let box;
  try {
    const reply = await res.json();
    // A refusal, a cut-off answer or a broken schema is not a reading.
    if (reply.stop_reason !== 'end_turn') throw new Error(reply.stop_reason);
    box = JSON.parse(reply.content.find((block) => block.type === 'text').text);
  } catch {
    throw new PhotoError(UNREADABLE);
  }
  const text = (value) => (typeof value === 'string' ? value.trim() : '');
  const read = {
    name: text(box.name),
    ingredients: (Array.isArray(box.ingredients) ? box.ingredients : []).map(text).filter(Boolean),
    strength: text(box.strength),
    form: text(box.form),
  };
  if (!read.name) throw new PhotoError(UNREADABLE);
  return read;
}

const words = (text) => (text ?? '').toLowerCase().match(/\p{L}+|\p{N}+/gu) ?? [];
// Words that describe the packet, not which product it is.
const FILLER = /^(and|the|with|tablets?|capsules?|caplets?|syrup|suspension|solution|drops|cream|ointment|gel|mg|ml|mcg|g)$/;
const SALTS = /^(hydrochloride|hydrobromide|maleate|phosphate|sulphate|sulfate|sodium|potassium|calcium|citrate|tartrate|acetate|fumarate|mesylate|besylate|succinate|dihydrochloride|hcl|bp|usp|ph|eur)$/;

// Box ingredients that cannot be found anywhere in an entry's ingredient names, aliases or label text.
export function missingFrom(data, product, ingredients) {
  const known = new Set((product.ingredients ?? []).flatMap((id) => {
    const ing = data.ingredients[id];
    return ing ? [ing.name, ...(ing.aliases ?? [])] : [];
  }).concat(product.strength ?? '').flatMap(words));
  return ingredients.filter((printed) => {
    const all = words(printed).filter((w) => !/^\p{N}+$/u.test(w));
    const main = all.filter((w) => !SALTS.test(w));
    return !(main.length ? main : all).every((w) => known.has(w));
  });
}

// Entries whose name carries the words read from the box. No fuzzy matching: a misread gives nothing.
export function matchBox(data, box) {
  const brand = words(box.name).filter((w) => !FILLER.test(w) && !/^\p{N}+$/u.test(w));
  if (!brand.length) return { matches: [], total: 0 };
  const named = data.products.map((product) => ({ product, name: new Set(words(product.name)) }));
  let found = named.filter((c) => brand.every((w) => c.name.has(w)));
  // Nothing with every word: show the rest of the brand family.
  if (!found.length) found = named.filter((c) => words(c.product.name)[0] === brand[0]);
  const numbers = words(`${box.name} ${box.strength}`).filter((w) => /^\p{N}+$/u.test(w));
  const matches = found.map(({ product, name }) => {
    const missing = missingFrom(data, product, box.ingredients);
    const label = new Set(words(`${product.name} ${product.strength ?? ''}`));
    return {
      product,
      key: productKey(product),
      missing,
      // Lower sorts first: nothing missing, same number of ingredients, same amounts, shortest name.
      order: [missing.length, box.ingredients.length ? Math.abs((product.ingredients ?? []).length - box.ingredients.length) : 0,
        -numbers.filter((n) => label.has(n)).length, name.size],
    };
  }).sort((a, b) => a.order.reduce((d, v, i) => d || v - b.order[i], 0) || a.key.localeCompare(b.key));
  return { matches: matches.slice(0, MATCH_LIMIT), total: matches.length };
}

// Scales the photo down (upright, as taken) so less is uploaded.
export async function shrink(file) {
  try {
    const image = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, LONG_EDGE / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    image.close();
    return canvas.toDataURL('image/jpeg', 0.85).split(',')[1];
  } catch {
    throw new PhotoError('That file could not be opened as a photo.');
  }
}
