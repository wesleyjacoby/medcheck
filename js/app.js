import { LABEL, productResult, search } from './rules.js';
import { openSaved, unlock } from './vault.js';

const $ = (id) => document.getElementById(id);
const el = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (cls) node.className = cls;
  return node;
};
let data;

function show(id) {
  for (const s of ['unlock', 'search', 'detail']) $(s).hidden = s !== id;
}

function start(loaded) {
  data = loaded;
  $('banner').hidden = !data.meta.sample;
  $('meta').textContent = `Reference only; your DAME decides. ${data.meta.rules}. Data dated ${data.meta.date}.`;
  show('search');
}

function openDetail(name, status, parts) {
  const back = el('button', '← Search', 'back');
  back.onclick = () => show('search');
  const block = el('div', null, `status ${status}`);
  block.append(el('strong', LABEL[status]),
    el('span', status === 'ok' ? 'Check any conditions below' : status === 'no' ? 'Do not fly. Speak to your DAME' : "Don't fly until cleared"));
  const rows = parts.map((p) => {
    const row = el('div', null, 'row');
    row.append(el('div', `${p.name}: ${LABEL[p.status]}`),
      el('div', `Grounding: ${p.grounding ?? 'not stated'}`, 'dim'),
      el('div', p.source ?? 'No matching rule.', 'dim'));
    return row;
  });
  $('detail').replaceChildren(back, block, el('h2', name), ...rows);
  show('detail');
}

function item(name, status, parts) {
  const button = el('button');
  button.append(el('span', name), el('span', LABEL[status], `chip ${status}`));
  button.onclick = () => openDetail(name, status, parts);
  const li = el('li');
  li.append(button);
  return li;
}

$('q').addEventListener('input', () => {
  const query = $('q').value.trim();
  const items = search(data, query).map((p) => {
    const { status, parts } = productResult(data, p);
    return item(p.name, status, parts);
  });
  if (!items.length && query.length >= 2) items.push(item(`"${query}" not found`, 'ask', []));
  $('results').replaceChildren(...items);
});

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
