import { MATCH_LIMIT, PhotoError, matchBox, readBox, shrink } from './photo.js';
import { LABEL, SEARCH_LIMIT, alternatives, askReasons, dataIsOld, productKey, productResult, search, signature } from './rules.js';
import { createStore } from './store.js';
import { INTRO, LIABILITY, POINTS, accept, hasAccepted } from './terms.js';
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
  cupboard: '<path d="M4 4h16v16H4zM12 4v16M4 11h8"/>',
  log: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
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
const VERSION = 19; // raise together with CACHE in sw.js; a test checks they match
const RECENT = 'medcheck-recent';
const API_KEY = 'medcheck-apikey'; // the owner's own key, typed into this phone only
let data;
let agreed = false; // no screen with medicines on it is shown until this is true
let origin = 'search'; // where the back button on a result returns to
// Reading localStorage itself can throw when storage is blocked.
const device = { getItem: (k) => localStorage.getItem(k), setItem: (k, v) => localStorage.setItem(k, v) };
const store = createStore(device);

function show(id) {
  for (const s of ['loading', 'unlock', 'search', 'detail', 'cupboard', 'log', 'photo', 'setup', 'terms']) $(s).hidden = s !== id;
  scrollTo(0, 0);
}

// Each screen opened adds a history entry, so the phone's back button returns to the one before.
let depth = 0;
const views = []; // views[n] redraws the screen n steps in from the search screen
function navigate(view) {
  depth += 1;
  views.length = depth;
  views[depth] = view;
  history.pushState(depth, '');
  view();
  arrive(false);
}
const goBack = () => history.back();
function home() {
  origin = 'search';
  renderList();
  show('search');
}
addEventListener('popstate', (e) => {
  if (!data || !agreed) return;
  $('clearLog').close(); // the phone's back button must not leave the question open
  depth = views[e.state] ? e.state : 0;
  if (depth) views[depth]();
  else home();
  arrive(true);
});

// Motion is light and never touches a status block: a result is readable at once.
const calm = matchMedia('(prefers-reduced-motion: reduce)');
function appear(node, rise = false, duration = 150) {
  const from = rise && !calm.matches ? { opacity: 0, transform: 'translateY(8px)' } : { opacity: 0 };
  node.animate?.([from, { opacity: 1, transform: 'none' }], { duration, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
}
// Going back only fades, so it doesn't fight the phone's own back gesture.
function arrive(back) {
  const screen = document.querySelector('main > section:not([hidden])');
  for (const node of screen?.children ?? []) {
    if (!node.classList.contains('status')) appear(node, !back, back ? 150 : 220);
  }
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
// No key clears the whole list.
function forget(key) {
  try { localStorage.setItem(RECENT, JSON.stringify(key ? recentKeys().filter((k) => k !== key) : [])); }
  catch { /* storage blocked: nothing was stored */ }
  renderList();
}
// A recent row swaps the arrow for a remove button.
function recentRow(row, key, name) {
  row.firstChild.lastChild.remove();
  const button = textButton('', () => forget(key), 'remove');
  button.append(icon('no'));
  button.setAttribute('aria-label', `Remove ${name} from recent searches`);
  row.classList.add('recent');
  row.append(button);
  return row;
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
  return notes.length || result.choices?.length ? `${label}, with conditions` : label;
}
const backButton = (label, go) => {
  const button = el('button', 'back', icon('back'));
  button.setAttribute('aria-label', `Back to ${label}`);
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

// Dose time, earliest fly time (only when the result is "wait") and the log button. The fly times are
// returned separately so they sit inside the status block, read together with the wait.
function doseSection(key, result) {
  const { status, waits, parts } = result;
  const bases = status === 'wait' ? [...new Set(waits.map((w) => w.from).filter(Boolean))] : [];
  if (!bases.length) bases.push(null);
  const latest = store.log().find((e) => e.key === key);
  const said = el('p', 'dim said');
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
          times.proviso ? el('span', null, times.proviso) : null)];
      }));
    };
    input.oninput = update; // no fade: it sits in the status block
    update();
    const label = el('label', null, from === 'first' ? 'When did you start this course?'
      : from === 'last' ? 'When was your last dose?' : 'When did you take it?');
    label.htmlFor = input.id;
    return { input, out, nodes: [label, input] };
  });
  const add = textButton('Add to medication log', () => {
    const at = new Date(fields[0].input.value);
    if (Number.isNaN(at.getTime())) { said.textContent = 'Enter a date and time first.'; return; }
    // Only a "wait" result has a fly time, so say so rather than leave the pilot expecting one.
    const after = status === 'ok' ? ' No waiting period is stated, so there is no fly time.'
      : status === 'wait' ? '' : ' Logging it does not clear you to fly.';
    said.textContent = store.addDose(key, at) ? `Logged for ${when(at)}.${after}` : NOT_SAVED;
    appear(said);
  }, 'primary');
  return {
    fly: el('div', 'flies', ...fields.map((f) => f.out)),
    field: el('div', 'card', ...fields.flatMap((f) => f.nodes)),
    log: [add, said],
  };
}

function cupboardButton(key, result) {
  const said = el('p', 'dim said');
  said.setAttribute('role', 'status');
  const label = () => (store.inCupboard(key) ? 'Remove from my cupboard' : 'Save to my cupboard');
  const button = textButton(label(), () => {
    const done = store.inCupboard(key) ? store.remove(key) : store.save(key, signature(result), shortLabel(result));
    button.textContent = label();
    said.textContent = !done ? NOT_SAVED : store.inCupboard(key) ? 'Saved.' : 'Removed.';
    appear(said);
  }, 'link action');
  return [button, said];
}

function alternativesSection(product) {
  if (!product) return [];
  return alternatives(data, product).flatMap(({ group, options }) => [
    el('h2', null, `Acceptable in the same group: ${group}`),
    el('ul', 'group', ...options.map((o) => {
      const button = el('button', 'item',
        el('span', 'text', el('b', null, o.name), o.conditional ? el('small', null, 'With conditions') : null), icon('next'));
      button.onclick = () => { $('q').value = o.name; history.go(-depth); };
      return el('li', null, button);
    })),
    el('p', 'dim aside', 'Not advice. They may not treat the same thing. Raise them with your DAME or pharmacist.'),
  ]);
}

// "missing" lists ingredients read from a box that this entry does not have. It can only make a
// result stricter, never more acceptable.
function openDetail(name, form, result, missing = []) {
  if (missing.length && result.status !== 'no') result = { ...result, status: 'ask', waits: [], notes: [], choices: [], excluded: [] };
  const { status, parts, waits, notes = [], choices = [], excluded = [], strength } = result;
  const conditional = notes.length > 0 || choices.length > 0;
  const key = `${name}|${form}`;
  const back = backButton({ cupboard: 'My cupboard', log: 'Medication log', photo: 'Photo matches' }[origin] ?? 'Search', goBack);
  const heading = el('h1', null, name);
  heading.tabIndex = -1;
  const known = parts.length > 0;
  // Nothing can be saved or logged under an entry that may not be the medicine in hand.
  const actions = known && !missing.length;
  const dose = actions ? doseSection(key, result) : null;
  const block = el('div', `status ${status}`,
    icon(status), el('strong', null, LABEL[status]),
    el('p', null, status === 'ok' && conditional ? 'Acceptable only if you meet the conditions below.' : LINE[status]),
    waits.length ? el('div', 'panel', ...waits.flatMap((w) => [
      el('span', null, parts.length > 1 ? `Stated wait, ${w.name}` : 'Stated wait'),
      el('b', null, w.wait)])) : null,
    dose?.fly,
    // A photo mismatch has its own warning above the block.
    ...(status === 'ask' && !missing.length ? askReasons(data, productFor(key)).map((r) => el('p', 'why', r)) : []),
    notes.length ? el('div', 'panel cond',
      el('span', null, notes.length > 1 ? 'Conditions' : 'Condition'),
      ...notes.map((n) => el('b', null, n))) : null,
    ...choices.map((c) => el('div', 'panel cond',
      el('span', null, parts.length > 1 ? `${c.name}: meet one of these uses` : 'Meet one of these uses'),
      ...c.uses.flatMap((use, i) => [i ? el('span', null, 'or') : null, el('b', null, use)]))),
    ...excluded.map((line) => el('p', 'why', line)));
  const fromPhoto = origin !== 'photo' ? null : el('p', 'warn', missing.length
    ? `The box lists ${missing.join(', ')}, which is not in this entry. It may be a different medicine.`
    : 'Found from a photo. Check the name, strength and ingredients against your box.');
  $('detail').replaceChildren(back, heading, el('p', 'dim', form), strength ? el('p', 'dim', strength) : '', fromPhoto ?? '', block,
    ...(dose ? [dose.field] : []),
    ...(known ? [el('h2', null, 'Ingredients and source wording'), el('div', 'group', ...parts.map(ingredientBlock))] : []),
    ...(dose ? [...dose.log, ...cupboardButton(key, result), ...alternativesSection(productFor(key))] : []));
  show('detail');
  heading.focus({ preventScroll: true });
}

function item(name, form, result, showForm, from = 'search') {
  const { status } = result;
  const label = shortLabel(result);
  const button = el('button', 'item',
    el('span', `dot ${status}`),
    el('span', 'text', el('b', null, name), el('small', null, showForm ? `${label} · ${form}` : label)),
    icon('next'));
  button.onclick = () => {
    if (result.parts.length) remember(`${name}|${form}`);
    navigate(() => { origin = from; openDetail(name, form, result); });
  };
  return el('li', null, button);
}

const productItem = (p) => item(p.name, p.form ?? '', productResult(data, p),
  data.products.filter((other) => other.name === p.name).length > 1);
const missingItem = (name, form, title, from) => item(title ?? name, form, { status: 'ask', parts: [], waits: [] }, false, from);

const photoKey = () => {
  try { return localStorage.getItem(API_KEY) ?? ''; }
  catch { return ''; }
};

function renderSetup(message = '') {
  const input = el('input');
  input.id = 'apikey';
  input.type = 'password';
  input.autocomplete = 'off';
  const label = el('label', null, photoKey() ? 'Replace the key' : 'Anthropic API key');
  label.htmlFor = input.id;
  const said = el('p', 'warn', message);
  said.setAttribute('role', 'status');
  const form = el('form', 'card spaced', label, input, el('button', 'primary', 'Save on this phone'), said);
  form.onsubmit = (e) => {
    e.preventDefault();
    const value = input.value.trim();
    if (!value) { said.textContent = 'Paste or type the key first.'; return; }
    try { localStorage.setItem(API_KEY, value); }
    catch { said.textContent = NOT_SAVED; return; }
    goBack();
  };
  $('setup').replaceChildren(backButton('Search', goBack), el('h1', null, 'Photo key'),
    el('p', 'spaced', 'Reading a box uses your own Anthropic API key. It is kept on this phone only and costs a fraction of a US cent per photo. Set a monthly spend limit on the account.'),
    el('p', 'spaced', 'The photo is sent to Anthropic to be read. Photograph the box, not a pharmacy label with your name on it.'),
    form,
    photoKey() ? textButton('Remove the key from this phone', () => {
      localStorage.removeItem(API_KEY);
      renderSetup('Key removed.');
    }, 'secondary') : '');
}

// Suggestions carry no status: the pilot picks the entry that matches the box first.
function suggestion({ product, missing }) {
  const names = (product.ingredients ?? []).map((id) => data.ingredients[id]?.name ?? id).join(', ');
  const form = product.form ?? '';
  const button = el('button', 'item',
    el('span', 'text', el('b', null, product.name),
      el('small', null, [form, names].filter(Boolean).join(' · ')),
      product.strength ? el('small', 'plain', product.strength) : null),
    icon('next'));
  button.onclick = () => {
    const result = productResult(data, product);
    if (result.parts.length && !missing.length) remember(productKey(product));
    navigate(() => { origin = 'photo'; openDetail(product.name, form, result, missing); });
  };
  return el('li', null, button);
}

function photoScreen(...content) {
  $('photo').replaceChildren(backButton('Search', goBack), el('h1', null, 'Photo of the box'),
    ...content,
    textButton('Take another photo', () => $('camera').click(), 'secondary'));
}

let reading = 0; // only the latest photo may write to the screen
async function readPhoto(file) {
  const mine = ++reading;
  const said = el('p', 'spaced', 'Reading the photo...');
  said.setAttribute('role', 'status');
  photoScreen(said);
  if ($('photo').hidden) navigate(() => show('photo'));
  try {
    const box = await readBox(photoKey(), await shrink(file));
    if (mine !== reading) return;
    const { matches, total } = matchBox(data, box);
    const read = el('div', 'card read',
      el('p', 'dim', 'Read from your box'), el('p', null, el('b', null, box.name)),
      el('p', null, box.ingredients.join(', ') || 'No ingredients could be read.'),
      box.strength ? el('p', 'dim', box.strength) : null);
    photoScreen(read, ...(matches.length
      ? [el('h2', null, 'Tap the one that matches your box'), el('ul', 'group', ...matches.map(suggestion)),
        total > MATCH_LIMIT ? el('p', 'dim aside', 'More matches than shown. Search by name if yours is missing.') : null,
        el('p', 'dim aside', 'None of them? Treat it as Ask DAME, or search by name.')]
      : [el('h2', null, 'No match'), el('ul', 'group', missingItem(box.name, box.form, `"${box.name}" not found`, 'photo'))]
    ).filter(Boolean));
  } catch (error) {
    if (mine !== reading) return;
    photoScreen(el('p', 'warn', error instanceof PhotoError ? error.message : 'Something went wrong. Type the name instead.'));
  }
}

const changed = () => store.cupboard().filter((e) => signature(resultFor(e.key)) !== e.sig);

function renderLinks() {
  const count = changed().length;
  const tile = (name, title, note, screen) => {
    const button = el('button', 'tile', icon(name), title, note ? el('small', null, note) : null);
    button.onclick = () => navigate(() => open_(screen));
    return el('li', null, button);
  };
  document.querySelector('.links').replaceChildren(el('ul', 'tiles',
    tile('cupboard', 'My cupboard', count ? `${count} changed since you saved ${count > 1 ? 'them' : 'it'}` : null, 'cupboard'),
    tile('log', 'Medication log', null, 'log')),
    textButton(photoKey() ? 'Photo key' : 'Photo key, needed to use a photo', () => navigate(() => open_('setup'))),
    termsLink('Terms of use'));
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
  $('cupboard').replaceChildren(backButton('Search', goBack), el('h1', null, 'My cupboard'),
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
  $('log').replaceChildren(backButton('Search', goBack), el('h1', null, 'Medication log'),
    el('p', 'dim', 'Saved on this phone only. Clearing the browser data erases it.'),
    rows.length ? el('ul', 'group spaced', ...rows) : el('p', 'spaced', 'No doses logged. Open a medicine and choose "Add to medication log".'),
    rows.length ? textButton('Delete the whole log', () => {
      $('clearLog').returnValue = ''; // or Esc would repeat the last choice
      $('clearLog').showModal();
    }, 'secondary') : '');
}

const termsLink = (label) => {
  const link = el('a', 'link page', label);
  link.href = 'terms.html';
  return link;
};

// Shown before first use. The full terms are in terms.html.
function renderTerms() {
  $('terms').replaceChildren(
    el('h1', null, 'Before you use this'),
    el('p', 'spaced', INTRO),
    el('ul', 'points', ...POINTS.map((point) => el('li', null, point))),
    el('p', 'spaced', LIABILITY),
    el('p', 'spaced', 'By accepting, you agree to the full terms of use.'),
    termsLink('Read the full terms'),
    textButton('I understand and accept', () => {
      accept(device);
      agreed = true;
      home();
    }, 'primary'));
}

function open_(screen) {
  origin = screen;
  if (screen === 'cupboard') renderCupboard();
  else if (screen === 'log') renderLog();
  else if (screen === 'setup') renderSetup();
  show(screen);
}

function renderList() {
  renderLinks();
  const query = $('q').value.trim();
  let items = [];
  let heading = '';
  let more = false;
  let recent = false;
  if (query.length >= 2) {
    const found = search(data, query);
    more = found.length > SEARCH_LIMIT;
    items = found.slice(0, SEARCH_LIMIT).map(productItem);
    heading = 'Results';
    if (!found.length) items = [missingItem(query, '', `"${query}" not found`)];
  } else {
    items = recentKeys().map((key) => {
      const p = data.products.find((x) => productKey(x) === key);
      return recentRow(p ? productItem(p) : missingItem(...key.split('|')), key, key.split('|')[0]);
    });
    recent = items.length > 0;
    heading = 'Recent searches';
  }
  $('listTitle').textContent = heading;
  $('listTitle').hidden = $('results').hidden = !items.length;
  $('more').hidden = !more;
  $('clear').hidden = !recent;
  document.querySelector('.links').hidden = query.length >= 2; // only results while searching
  $('results').replaceChildren(...items);
}

function start(loaded) {
  data = loaded;
  history.replaceState(0, ''); // a reload starts again at the search screen
  $('banner').hidden = !data.meta.sample;
  $('stale').hidden = !dataIsOld(data.meta.date);
  $('meta').textContent = `${data.meta.rules}. Medicine data dated ${data.meta.date}.`;
  agreed = hasAccepted(device);
  if (agreed) home();
  else {
    renderTerms();
    show('terms');
  }
}

$('version').textContent = `Version ${VERSION}.`;
$('shoot').prepend(icon('camera'));
document.addEventListener('touchstart', () => {}, { passive: true }); // lets iOS show the pressed state
$('q').addEventListener('input', renderList);
$('clear').onclick = () => forget();
$('clearLog').onclose = () => {
  if ($('clearLog').returnValue === 'delete') { store.clearLog(); renderLog(); }
};
// The form fills the card, so a tap that lands on the dialog itself is outside it.
$('clearLog').onclick = (e) => { if (e.target === $('clearLog')) $('clearLog').close(); };
$('shoot').onclick = () => (photoKey() ? $('camera').click() : navigate(() => open_('setup')));
$('camera').onchange = () => {
  const [file] = $('camera').files;
  $('camera').value = ''; // so the same photo can be chosen again
  if (file) readPhoto(file);
};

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
    const button = $('unlock').querySelector('button');
    button.disabled = true;
    button.textContent = 'Unlocking...'; // deriving the key takes a moment
    try { start(await unlock(bytes, $('pass').value)); }
    catch { $('error').textContent = 'That passphrase did not work.'; }
    button.disabled = false;
    button.textContent = 'Unlock';
  };
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
boot().catch(() => { $('loading').hidden = true; $('meta').textContent = 'Could not load the data. Treat as Ask DAME.'; });
