// Daily photo limits. A day is a South African day.
export const PER_DEVICE = 20; // easy to reset, so it only stops casual overuse
export const TOTAL = 100; // the real protection

export const dayOf = (now = Date.now()) => new Date(now + 2 * 3600_000).toISOString().slice(0, 10);

// storage is a Durable Object's storage: get, put and deleteAll.
export async function takeOne(storage, device, day = dayOf()) {
  if ((await storage.get('day')) !== day) {
    await storage.deleteAll();
    await storage.put('day', day);
  }
  const total = (await storage.get('total')) ?? 0;
  const mine = (await storage.get(`device:${device}`)) ?? 0;
  if (mine >= PER_DEVICE) return 'device';
  if (total >= TOTAL) return 'total';
  await storage.put('total', total + 1);
  await storage.put(`device:${device}`, mine + 1);
  return 'ok';
}
