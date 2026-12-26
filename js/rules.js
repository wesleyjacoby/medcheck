// Status logic. Anything unknown is "ask", never "ok".
export const LABEL = { no: 'NO', ask: 'ASK DAME', ok: 'OK' };
const RANK = { ok: 0, ask: 1, no: 2 };

export function ingredientRule(data, id) {
  const ing = data.ingredients[id];
  const status = ing && Object.hasOwn(RANK, ing.status) ? ing.status : 'ask';
  return { name: ing?.name ?? id, status, grounding: ing?.grounding ?? null, source: ing?.source ?? null };
}

export function productResult(data, product) {
  const parts = product.ingredients.map((id) => ingredientRule(data, id));
  const status = parts.length
    ? parts.reduce((worst, p) => (RANK[p.status] > RANK[worst] ? p.status : worst), 'ok')
    : 'ask';
  return { status, parts };
}

export function search(data, query) {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  return data.products.filter((p) =>
    p.name.toLowerCase().includes(q) ||
    p.ingredients.some((id) => ingredientRule(data, id).name.toLowerCase().includes(q))
  ).slice(0, 30);
}
