// Usage: node scripts/encrypt.mjs private/meds.json
// Asks for the passphrase (hidden) and writes data/meds.enc.
import { readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';

const input = process.argv[2];
if (!input) { console.error('Usage: node scripts/encrypt.mjs private/meds.json'); process.exit(1); }
const plain = readFileSync(input);
JSON.parse(plain); // fail early on bad JSON

let muted = false;
const output = new Writable({ write(chunk, _, done) { if (!muted) process.stdout.write(chunk); done(); } });
const rl = createInterface({ input: process.stdin, output, terminal: true });
const ask = (q) => new Promise((resolve) => {
  muted = false;
  rl.question(q, (a) => { process.stdout.write('\n'); resolve(a); });
  muted = true;
});

const first = await ask('Passphrase: ');
const second = await ask('Again: ');
rl.close();
if (first !== second || first.length < 20) { console.error('Passphrases must match and be 20+ characters.'); process.exit(1); }

const salt = crypto.getRandomValues(new Uint8Array(16));
const iv = crypto.getRandomValues(new Uint8Array(12));
const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(first), 'PBKDF2', false, ['deriveKey']);
const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 },
  material, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain));
writeFileSync('data/meds.enc', Buffer.concat([salt, iv, cipher]));
console.log('Wrote data/meds.enc');
