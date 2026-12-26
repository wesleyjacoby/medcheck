// The cupboard and the medication log. Both stay on this device only.
const CUPBOARD = 'medcheck-cupboard';
const LOG = 'medcheck-log';

export function createStore(storage) {
  const read = (key) => {
    try {
      const list = JSON.parse(storage.getItem(key));
      return Array.isArray(list) ? list.filter((e) => typeof e?.key === 'string') : [];
    } catch { return []; }
  };
  // Returns false when the device refuses to save, so the screen can say so.
  const write = (key, list) => {
    try { storage.setItem(key, JSON.stringify(list)); return true; }
    catch { return false; }
  };
  return {
    cupboard: () => read(CUPBOARD),
    inCupboard: (key) => read(CUPBOARD).some((e) => e.key === key),
    // Also used to mark a change as seen: it replaces the saved result.
    save: (key, sig, label) => {
      const list = read(CUPBOARD);
      const i = list.findIndex((e) => e.key === key);
      if (i < 0) list.push({ key, sig, label });
      else list[i] = { key, sig, label };
      return write(CUPBOARD, list);
    },
    remove: (key) => write(CUPBOARD, read(CUPBOARD).filter((e) => e.key !== key)),
    // Newest first.
    log: () => read(LOG).filter((e) => !Number.isNaN(Date.parse(e.at))).sort((a, b) => Date.parse(b.at) - Date.parse(a.at)),
    addDose: (key, at) => write(LOG, [...read(LOG), { key, at: at.toISOString() }]),
    removeDose: (key, at) => {
      const list = read(LOG);
      const i = list.findIndex((e) => e.key === key && e.at === at);
      if (i >= 0) list.splice(i, 1);
      return write(LOG, list);
    },
    clearLog: () => write(LOG, []),
  };
}
