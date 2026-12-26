// Usage: node scripts/fetch-sahpra.mjs
// Downloads the SAHPRA register list into private/sahpra/, one request at a time, 10 seconds apart.
// Run it again to resume: pages already saved are skipped. The output must never be committed.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';

const URL_ = 'https://medapps.sahpra.org.za:6006/Home/getData';
const OUT = 'private/sahpra';
const SIZE = 1000;
const COLUMNS = ['applicantName', 'productName', 'api', 'licence_no', 'application_no', 'reg_date', 'status', 'secureId'];

function body(start) {
  const p = new URLSearchParams({ draw: 1, start, length: SIZE, 'search[value]': '', 'search[regex]': false,
    'order[0][column]': COLUMNS.indexOf('application_no'), 'order[0][dir]': 'asc' });
  COLUMNS.forEach((c, i) => { p.set(`columns[${i}][data]`, c); p.set(`columns[${i}][name]`, c); });
  return p;
}

mkdirSync(OUT, { recursive: true });
let total = Infinity;
for (let start = 0; start < total; start += SIZE) {
  const file = `${OUT}/page-${String(start).padStart(5, '0')}.json`;
  if (!existsSync(file)) {
    const res = await fetch(URL_, { method: 'POST', body: body(start), signal: AbortSignal.timeout(180000),
      headers: { 'User-Agent': 'personal-reference-check/1.0', 'X-Requested-With': 'XMLHttpRequest' } });
    if (!res.ok) throw new Error(`Stopped at row ${start}: HTTP ${res.status}`);
    const json = await res.json();
    if (!json.data?.length) throw new Error(`Stopped at row ${start}: no rows returned`);
    writeFileSync(`${file}.tmp`, JSON.stringify(json));
    renameSync(`${file}.tmp`, file);
    console.log(`saved rows ${start} to ${start + json.data.length - 1} of ${json.recordsTotal}`);
    await new Promise((r) => setTimeout(r, 10000));
  }
  const saved = JSON.parse(readFileSync(file));
  if (saved.data.length !== Math.min(SIZE, saved.recordsTotal - start)) throw new Error(`${file} is short`);
  total = saved.recordsTotal;
}
console.log(`done: ${total} rows`);
