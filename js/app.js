import { LABEL, SEARCH_LIMIT, alternatives, productKey, productResult, search, signature } from './rules.js';
import { createStore } from './store.js';
import { flyTimes } from './waits.js';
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
let origin = 'search'; // where the back button on a result returns to
// Reading localStorage itself can throw when storage is blocked.
const store = createStore({ getItem: (k) => localStorage.getItem(k), setItem: (k, v) => localStorage.setItem(k, v) });

function show(id) {
  for (const s of ['unlock', 'search', 'detail', 'cupboard', 'log']) $(s).hidden = s !== id;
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

const when = (date) => date.toLocaleString('en-GB',
  { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
// The value a datetime-local field expects, in the phone's own time.
const fieldValue = (date) => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const productFor = (key) => data.products.find((p) => productKey(p) === key);
const resultFor = (key) => {
  const p = productFor(key);
  return p ? productResult(data, p) : { status: 'ask', parts: [], waits: [], notes: [] };
};
function shortLabel(result) {
  const { status, notes = [] } = result;
  let label = LABEL[status];
  if (status === 'wait') {
    const times = [...new Set(result.waits.map((w) => w.wait))];
    label = times.length === 1 ? `Wait: ${times[0]}` : 'Wait, see details';
  }
  return notes.length ? `${label}, with conditions` : label;
}
const backButton = (label, go) => {
  const button = el('button', 'back', icon('back'), label);
  button.onclick = go;
  return button;
};
const textButton = (label, go, cls = 'link') => {
  const button = el('button', cls, label);
  button.type = 'button';
  button.onclick = go;
  return button;
};
const NOT_SAVED = 'This phone would not save it.';

// Dose time, earliest fly time (only when the result is "wait") and the log button.
function doseSection(key, result) {
  const { status, waits, parts } = result;
  const bases = status === 'wait' ? [...new Set(waits.map((w) => w.from).filter(Boolean))] : [];
  if (!bases.length) bases.push(null);
  const latest = store.log().find((e) => e.key === key);
  const said = el('p', 'dim');
  said.setAttribute('role', 'status');
  const fields = bases.map((from) => {
    const input = el('input');
    input.type = 'datetime-local';
    input.id = `dose-${from ?? 'log'}`;
    // Starting from now can only give a later time, never an earlier one.
    input.value = fieldValue(from !== 'first' && latest ? new Date(latest.at) : new Date());
    const out = el('div');
    const update = () => {
      const start = new Date(input.value);
      const relevant = waits.filter((w) => from && w.from === from);
      out.replaceChildren(...relevant.flatMap((w) => {
        const times = flyTimes(start, w.wait);
        if (!times) return [];
        return [el('div', 'fly',
          el('span', null, parts.length > 1 ? `Earliest to fly, ${w.name}` : 'Earliest to fly'),
          ...times.times.map((x) => el('b', null, `${x.label} ${when(x.date)}`)),
          el('span', null, `Stated wait: ${w.wait}`),
          times.proviso ? el('span', null, times.proviso) : null)];
      }));
    };
    input.oninput = update;
    update();
    const label = el('label', null, from === 'first' ? 'When did you start this course?'
      : from === 'last' ? 'When was your last dose?' : 'When did you take it?');
    label.htmlFor = input.id;
    return { input, nodes: [label, input, out] };
  });
  const add = textButton('Add to medication log', () => {
    const at = new Date(fields[0].input.value);
    if (Number.isNaN(at.getTime())) { said.textContent = 'Enter a date and time first.'; return; }
    said.textContent = store.addDose(key, at) ? `Logged for ${when(at)}.` : NOT_SAVED;
  }, 'secondary');
  return [el('h2', null, status === 'wait' ? 'Your dose' : 'Medication log'),
    el('div', 'group dose', ...fields.flatMap((f) => f.nodes), add, said)];
}

function cupboardButton(key, result) {
  const said = el('p', 'dim');
  said.setAttribute('role', 'status');
  const label = () => (store.inCupboard(key) ? 'Remove from my cupboard' : 'Save to my cupboard');
  const button = textButton(label(), () => {
    const done = store.inCupboard(key) ? store.remove(key) : store.save(key, signature(result), shortLabel(result));
    button.textContent = label();
    said.textContent = done ? '' : NOT_SAVED;
  }, 'secondary');
  return [button, said];
}

function alternativesSection(product) {
  if (!product) return [];
  return alternatives(data, product).flatMap(({ group, options }) => [
    el('h2', null, `Acceptable in the same group: ${group}`),
    el('ul', 'group', ...options.map((o) => {
      const button = el('button', 'item',
        el('span', 'text', el('b', null, o.name), o.conditional ? el('small', null, 'With conditions') : null), icon('next'));
      button.onclick = () => { $('q').value = o.name; origin = 'search'; renderList(); show('search'); };
      return el('li', null, button);
    })),
    el('p', 'dim aside', 'Not advice. They may not treat the same thing. Raise them with your DAME or pharmacist.'),
  ]);
}

function openDetail(name, form, result) {
  const { status, parts, waits, notes = [], strength } = result;
  const key = `${name}|${form}`;
  const back = backButton(origin === 'cupboard' ? 'My cupboard' : origin === 'log' ? 'Medication log' : 'Search',
    () => open_(origin));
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
  const known = parts.length > 0;
  $('detail').replaceChildren(back, heading, el('p', 'dim', form), strength ? el('p', 'dim', strength) : '', block,
    ...(known ? [...doseSection(key, result), ...cupboardButton(key, result), ...alternativesSection(productFor(key))] : []),
    ...(known
      ? [el('h2', null, 'Ingredients and source wording'), el('div', 'group', ...parts.map(ingredientBlock))]
      : [el('p', null, 'Not in this data.')]));
  show('detail');
  heading.focus({ preventScroll: true });
}

function item(name, form, result, showForm, from = 'search') {
  const { status } = result;
  const label = shortLabel(result);
  const button = el('button', 'item',
    el('span', `dot ${status}`, icon(status)),
    el('span', 'text', el('b', null, name), el('small', null, showForm ? `${label} · ${form}` : label)),
    icon('next'));
  button.onclick = () => {
    if (result.parts.length) remember(`${name}|${form}`);
    origin = from;
    openDetail(name, form, result);
  };
  return el('li', null, button);
}

const productItem = (p) => item(p.name, p.form ?? '', productResult(data, p),
  data.products.filter((other) => other.name === p.name).length > 1);
const missingItem = (name, form, title) => item(title ?? name, form, { status: 'ask', parts: [], waits: [] });

const changed = () => store.cupboard().filter((e) => signature(resultFor(e.key)) !== e.sig);

function renderLinks() {
  const count = changed().length;
  const link = (title, note, screen) => {
    const button = el('button', 'item', el('span', 'text', el('b', null, title), note ? el('small', null, note) : null), icon('next'));
    button.onclick = () => open_(screen);
    return el('li', null, button);
  };
  document.querySelector('.links').replaceChildren(el('ul', null,
    link('My cupboard', count ? `${count} changed since you saved ${count > 1 ? 'them' : 'it'}` : null, 'cupboard'),
    link('Medication log', null, 'log')));
}

function renderCupboard() {
  const rows = store.cupboard().sort((a, b) => a.key.localeCompare(b.key)).map((entry) => {
    const [name, form] = entry.key.split('|');
    const result = resultFor(entry.key);
    const row = item(name, form, result, false, 'cupboard');
    const isChanged = signature(result) !== entry.sig;
    row.append(el('div', 'row-actions',
      isChanged ? el('p', null, `Changed since you saved it. It was: ${entry.label}.`) : null,
      isChanged ? textButton('Mark as seen', () => { store.save(entry.key, signature(result), shortLabel(result)); renderCupboard(); }) : null,
      textButton('Remove', () => { store.remove(entry.key); renderCupboard(); })));
    return row;
  });
  $('cupboard').replaceChildren(backButton('Search', () => open_('search')), el('h1', null, 'My cupboard'),
    el('p', 'dim', 'Saved on this phone only.'),
    rows.length ? el('ul', 'group spaced', ...rows) : el('p', 'spaced', 'Nothing saved yet. Open a medicine and choose "Save to my cupboard".'));
}

function renderLog() {
  const rows = store.log().map((entry) => {
    const [name, form] = entry.key.split('|');
    const row = item(name, form, resultFor(entry.key), false, 'log');
    row.querySelector('small').textContent = when(new Date(entry.at));
    row.append(el('div', 'row-actions', textButton('Delete', () => { store.removeDose(entry.key, entry.at); renderLog(); })));
    return row;
  });
  $('log').replaceChildren(backButton('Search', () => open_('search')), el('h1', null, 'Medication log'),
    el('p', 'dim', 'Saved on this phone only. Clearing the browser data erases it.'),
    rows.length ? el('ul', 'group spaced', ...rows) : el('p', 'spaced', 'No doses logged. Open a medicine and choose "Add to medication log".'),
    rows.length ? textButton('Delete the whole log', () => {
      if (confirm('Delete every entry in the medication log?')) { store.clearLog(); renderLog(); }
    }, 'secondary') : '');
}

function open_(screen) {
  origin = screen;
  if (screen === 'cupboard') renderCupboard();
  else if (screen === 'log') renderLog();
  else renderList();
  show(screen);
}

function renderList() {
  renderLinks();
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
