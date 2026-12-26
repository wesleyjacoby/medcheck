import { LABEL, SEARCH_LIMIT, productKey, productResult, search } from './rules.js';
import { openSaved, unlock } from './vault.js';

const $ = (id) => document.getElementById(id);
const el = (tag, cls, ...children) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  node.append(...children.filter((c) => c != null)); // strings become text, never HTML
  return node;
};

const PATHS = {
  ok: '<path d="M4 12.5l5 5L20 6.5"/>',
  wait: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  ask: '<path d="M8.5 8.5a3.5 3.5 0 1 1 5 3.2c-1 .5-1.5 1.2-1.5 2.3v.5M12 19h.01"/>',
  no: '<path d="M6 6l12 12M18 6L6 18"/>',
  back: '<path d="M15 6l-6 6 6 6"/>',
  next: '<path d="M9 6l6 6-6 6"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
};
const icon = (name) => {
  const span = el('span', 'icon');
  span.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${PATHS[name]}</svg>`; // constants only
  return span;
};

const LINE = {
  no: 'Do not fly. Speak to your DAME.',
  ask: "Don't fly until your DAME clears you.",
  wait: 'Do not fly until the stated wait has passed.',
  ok: 'No wait or condition stated.',
};
const RECENT = 'medcheck-recent';
let data;

function show(id) {
  for (const s of ['unlock', 'search', 'detail']) $(s).hidden = s !== id;
  scrollTo(0, 0);
}

// Only which medicines were opened is stored. Status is always worked out from the current data.
function recentKeys() {
  try { return JSON.parse(localStorage.getItem(RECENT)).filter((k) => typeof k === 'string'); }
  catch { return []; }
}
function remember(key) {
  try { localStorage.setItem(RECENT, JSON.stringify([key, ...recentKeys().filter((k) => k !== key)].slice(0, 4))); }
  catch { /* storage blocked: no recent list */ }
}

function ingredientBlock(part) {
  return el('div', 'ing',
    el('div', 'top', el('span', null, part.name), el('span', `chip ${part.status}`, LABEL[part.status])),
    ...part.sources.map((s) => el('p', 'dim', `“${s}”`)),
    ...part.waits.map((w) => el('p', null, `Stated wait: ${w}`)),
    ...part.conditions.map((c) => el('p', null, c.includes('Dose limit') ? c : `Condition: ${c}`)),
    part.note && el('p', 'dim', part.note));
}

function openDetail(name, form, result) {
  const { status, parts, waits, notes = [], strength } = result;
  const back = el('button', 'back', icon('back'), 'Search');
  back.onclick = () => { renderList(); show('search'); };
  const heading = el('h1', null, name);
  heading.tabIndex = -1;
  const block = el('div', `status ${status}`,
    icon(status), el('strong', null, LABEL[status]),
    el('p', null, status === 'ok' && notes.length ? 'Acceptable only if you meet the conditions below.' : LINE[status]),
    waits.length ? el('div', 'panel', icon('wait'), el('div', null,
      ...waits.flatMap((w) => [
        el('span', null, parts.length > 1 ? `Stated wait, ${w.name}` : 'Stated wait'),
        el('b', null, w.wait)]))) : null,
    notes.length ? el('div', 'panel cond', icon('info'), el('div', null,
      el('span', null, notes.length > 1 ? 'Conditions' : 'Condition'),
      ...notes.map((n) => el('b', null, n)))) : null);
  $('detail').replaceChildren(back, heading, el('p', 'dim', form), strength ? el('p', 'dim', strength) : '', block,
    ...(parts.length
      ? [el('h2', null, 'Ingredients and source wording'), el('div', 'group', ...parts.map(ingredientBlock))]
      : [el('p', null, 'Not in this data.')]));
  show('detail');
  heading.focus({ preventScroll: true });
}

function item(name, form, result, showForm) {
  const { status, notes = [] } = result;
  let label = LABEL[status];
  if (status === 'wait') {
    const times = [...new Set(result.waits.map((w) => w.wait))];
    label = times.length === 1 ? `Wait: ${times[0]}` : 'Wait, see details';
  }
  if (notes.length) label += ', with conditions';
  const button = el('button', 'item',
    el('span', `dot ${status}`, icon(status)),
    el('span', 'text', el('b', null, name), el('small', null, showForm ? `${label} · ${form}` : label)),
    icon('next'));
  button.onclick = () => {
    if (result.parts.length) remember(`${name}|${form}`);
    openDetail(name, form, result);
  };
  return el('li', null, button);
}

const productItem = (p) => item(p.name, p.form ?? '', productResult(data, p),
  data.products.filter((other) => other.name === p.name).length > 1);
const missingItem = (name, form, title) => item(title ?? name, form, { status: 'ask', parts: [], waits: [] });

function renderList() {
  const query = $('q').value.trim();
  let items = [];
  let heading = '';
  let more = false;
  if (query.length >= 2) {
    const found = search(data, query);
    more = found.length > SEARCH_LIMIT;
    items = found.slice(0, SEARCH_LIMIT).map(productItem);
    heading = 'Results';
    if (!found.length) items = [missingItem(query, '', `"${query}" not found`)];
  } else {
    items = recentKeys().map((key) => {
      const p = data.products.find((x) => productKey(x) === key);
      return p ? productItem(p) : missingItem(...key.split('|'));
    });
    heading = 'Recent searches';
  }
  $('listTitle').textContent = heading;
  $('listTitle').hidden = $('results').hidden = !items.length;
  $('more').hidden = !more;
  $('results').replaceChildren(...items);
}

function start(loaded) {
  data = loaded;
  $('banner').hidden = !data.meta.sample;
  $('meta').textContent = `${data.meta.rules}. Medicine data dated ${data.meta.date}.`;
  renderList();
  show('search');
}

$('q').addEventListener('input', renderList);

async function boot() {
  const res = await fetch('data/meds.enc');
  if (res.status === 404) return start(await (await fetch('data/sample.json')).json());
  if (!res.ok) throw new Error('Could not load the data.');
  const bytes = new Uint8Array(await res.arrayBuffer());
  const saved = await openSaved(bytes);
  if (saved) return start(saved);
  show('unlock');
  $('unlock').onsubmit = async (e) => {
    e.preventDefault();
    $('error').textContent = '';
    try { start(await unlock(bytes, $('pass').value)); }
    catch { $('error').textContent = 'That passphrase did not work.'; }
  };
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
boot().catch(() => { $('meta').textContent = 'Could not load the data. Treat as Ask DAME.'; });
