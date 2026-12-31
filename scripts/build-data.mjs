// Usage: node scripts/build-data.mjs
// Reads private/sahpra/, private/mpr.json and rules/. Writes private/meds.json (encrypt it next),
// rules/register-aliases.json (name matches to approve) and rules/ALIASES.md (the same, to read).
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { ingredientsFromRules } from './rules-to-ingredients.mjs';
import { compareKey, exactMatch, norm, parseIngredients, proposeMatch, routeAndForm, strengthText } from './register.mjs';

const read = (path) => JSON.parse(readFileSync(path));
const table = read('rules/table-a1.json');
const mpr = read('private/mpr.json');
const pages = readdirSync('private/sahpra').filter((f) => f.startsWith('page-')).sort();
const register = pages.flatMap((f) => read(`private/sahpra/${f}`).data);
const ALIASES = 'rules/register-aliases.json';
const saved = existsSync(ALIASES) ? read(ALIASES) : [];

const ruled = ingredientsFromRules(table);
const exact = new Map(Object.keys(ruled).map((n) => [n.toLowerCase(), n]));
for (const [name, list] of Object.entries(table.aliases)) for (const a of list) exact.set(a.toLowerCase(), name);
const known = new Map(exact); // exact names plus matches the owner has approved
for (const a of saved) if (a.reviewed === true) known.set(a.from, a.to);

const ingredients = {};
const proposals = new Map();

// Returns the ingredient id for a register name, and a looser key used only to compare the sources.
function resolve(name) {
  const hit = exactMatch(name, known);
  if (hit) {
    ingredients[hit] ??= { ...ruled[hit], aliases: [...ruled[hit].aliases] };
    if (name !== hit.toLowerCase() && !ingredients[hit].aliases.includes(name)) ingredients[hit].aliases.push(name);
    return { id: hit, key: compareKey(hit.toLowerCase()) };
  }
  const guess = proposeMatch(name, known);
  if (guess) {
    if (!proposals.has(name)) proposals.set(name, { to: guess, products: new Set() });
  }
  const id = `name:${name}`;
  ingredients[id] ??= { name: name[0].toUpperCase() + name.slice(1), rules: [] };
  return { id, key: compareKey((guess ?? name).toLowerCase()), guess };
}

// Something the app must show as a reason to ask, or a brand the table names.
function marker(id, name, rules = []) {
  ingredients[id] ??= { name, rules };
  return id;
}

const ALLOWED_INHALED = ['fluticasone+salmeterol', 'budesonide+formoterol'];
const ALONE = new Set(table.entries.filter((e) => e.id === 'p289-58').flatMap((e) => e.names));
const regKey = (n) => {
  const parts = String(n ?? '').replace(/\s/g, '').toUpperCase().split('/');
  return parts.length === 3 ? parts.map((p) => p.replace(/^0+(?=\d)/, '')).join('/') : null;
};

const products = new Map();
const count = { read: 0, disagree: 0, unreadable: 0, none: 0 };
const seen = new Set();
for (const row of register) {
  if (!['Registered', 'Registrered', 'Old Medicine'].includes(row.status) || seen.has(row.secureId)) continue;
  seen.add(row.secureId);
  const name = String(row.productName ?? '').replace(/\s+/g, ' ').replace(/^[\s*]+/, '').trim();
  if (!name) continue;
  const priced = mpr[regKey(row.licence_no)];
  const text = parseIngredients(row.ingredient);
  const fromText = text.names.map((n) => ({ ...resolve(n), name: n }));
  const fromPrice = (priced?.ingredients ?? []).map(([n]) => ({ ...resolve(norm(n)), name: norm(n) }));
  const ids = new Set();
  const extra = [];

  if (fromPrice.length && !text.empty) {
    const a = new Set(fromPrice.map((i) => i.key));
    const b = new Set(fromText.map((i) => i.key));
    const same = text.complete && a.size === b.size && [...a].every((k) => b.has(k));
    // Keep every name from both, so each must be matched and a "not acceptable" one still counts.
    for (const i of [...fromText, ...fromPrice]) ids.add(i.id);
    if (!same) {
      extra.push(marker('check:sources', 'Ingredients differ or are unclear between the two sources'));
      count.disagree++;
    }
  } else if (fromPrice.length) {
    for (const i of fromPrice) ids.add(i.id);
  } else {
    for (const i of fromText) ids.add(i.id);
    if (!text.complete) {
      extra.push(marker('check:unread', 'The ingredient list could not be read completely'));
      text.empty ? count.none++ : count.unreadable++;
    }
  }
  for (const i of [...fromText, ...fromPrice]) if (i.guess) proposals.get(i.name).products.add(row.secureId);

  const { route, form } = routeAndForm(name, row.ingredient, priced?.forms);
  const names = [...ids].filter((id) => !id.startsWith('name:')).sort();
  if (ids.size > 1) {
    if (route === 'inhaled' && !ALLOWED_INHALED.includes(names.join('+'))) {
      extra.push(marker('check:inhaled', 'This inhaler combination is not one the table lists as acceptable'));
    }
    if (names.some((n) => ALONE.has(n))) extra.push(marker('check:alone', 'The table accepts this cough medicine only on its own'));
  }
  for (const brand of table.brands) {
    if (brand.reviewed === true && name.toLowerCase().startsWith(brand.brand.toLowerCase())) {
      extra.push(marker(`brand:${brand.brand}`, `${brand.brand} (named by brand)`, [{ routes: ['any'], status: brand.status,
        reviewed: true, source: `Table A1, page ${brand.page}: ${brand.source}` }]));
    }
  }

  const strength = strengthText(priced?.ingredients, text.empty ? '' : row.ingredient);
  const key = `${name}|${form}`;
  const product = products.get(key);
  if (!product) {
    products.set(key, { name, form, route, strength, ingredients: [...ids, ...extra] });
  } else {
    // Same name and form twice: combine them, so the stricter result wins.
    product.ingredients = [...new Set([...product.ingredients, ...ids, ...extra])];
    if (product.route !== route) product.route = null;
    if (strength && !product.strength.includes(strength)) product.strength = [product.strength, strength].filter(Boolean).join(' / ');
  }
  count.read++;
}

const list = [...products.values()].sort((a, b) => a.name.localeCompare(b.name));
const used = new Set(list.flatMap((p) => p.ingredients));
const date = statSync(`private/sahpra/${pages[0]}`).mtime.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
// Lets unlocked copies of the app use the photo service (worker/). Without it the camera is hidden.
const photoToken = existsSync('private/photo-token') ? readFileSync('private/photo-token', 'utf8').trim() : undefined;
writeFileSync('private/meds.json', JSON.stringify({
  meta: { rules: table.meta.rules, date, photoToken },
  ingredients: Object.fromEntries(Object.entries(ingredients).filter(([id]) => used.has(id))),
  products: list,
}));

// Approved matches are kept even when nothing needs them any more.
const aliases = [...saved.filter((a) => a.reviewed === true),
  ...[...proposals].map(([from, p]) => ({ from, to: p.to, products: p.products.size, reviewed: false }))
    .sort((a, b) => b.products - a.products || a.from.localeCompare(b.from))];
writeFileSync(ALIASES, `[\n${aliases.map((a) => `  ${JSON.stringify(a)}`).join(',\n')}\n]\n`);
const waiting = aliases.filter((a) => !a.reviewed);
writeFileSync('rules/ALIASES.md', `# Name matches to approve

Generated by scripts/build-data.mjs. Do not edit by hand.
Each line says: this name in the medicine data is the same as this ingredient in the rules.
Until approved, a medicine containing the name shows Ask DAME. ${waiting.length} waiting.

| # | Name in the medicine data | Rule ingredient | Medicines |
|---|---|---|---|
${waiting.map((a, i) => `| ${i + 1} | ${a.from.replaceAll('|', '/')} | ${a.to} | ${a.products} |`).join('\n')}
`);

const { productResult } = await import('../js/rules.js');
const data = read('private/meds.json');
const results = {};
for (const p of data.products) {
  const { status } = productResult(data, p);
  results[status] = (results[status] ?? 0) + 1;
}
console.log({ medicines: list.length, ...count, noRoute: list.filter((p) => !p.route).length, matchesWaiting: waiting.length, results });
