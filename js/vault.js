// meds.enc layout: 16 bytes salt, 12 bytes IV, AES-GCM ciphertext.
const ITERATIONS = 600000;

function store(mode, run) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('medcheck', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('keys');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('keys', mode);
      const req = run(tx.objectStore('keys'));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
    };
  });
}

async function decrypt(key, bytes) {
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(16, 28) }, key, bytes.slice(28));
  return JSON.parse(new TextDecoder().decode(plain));
}

// Returns the data if this device already holds the right key, else null.
export async function openSaved(bytes) {
  const saved = await store('readonly', (s) => s.get('meds'));
  if (!saved || saved.salt !== bytes.slice(0, 16).join()) return null;
  return decrypt(saved.key, bytes).catch(() => null);
}

export async function unlock(bytes, passphrase) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: bytes.slice(0, 16), iterations: ITERATIONS },
    material, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  const data = await decrypt(key, bytes); // throws on a wrong passphrase
  await store('readwrite', (s) => s.put({ key, salt: bytes.slice(0, 16).join() }, 'meds'));
  return data;
}
