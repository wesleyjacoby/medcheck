// Status logic. Anything unknown, unreviewed or uncheckable is "ask", never "ok".
export const LABEL = { no: 'Not acceptable', ask: 'Ask DAME', ok: 'Acceptable' };
const RANK = { ok: 0, ask: 1, no: 2 };
export const SEARCH_LIMIT = 30;

const worst = (statuses) => statuses.reduce((a, b) => (RANK[b] > RANK[a] ? b : a), 'ok');

// What one rule is allowed to say.
function ruleStatus(rule) {
  if (rule.reviewed !== true || !Object.hasOwn(RANK, rule.status)) return 'ask';
  if (rule.maxDose) return 'ask'; // the app cannot know how much is taken
  // noteOnly: the owner decided this condition is shown with the result instead of blocking it.
  if (rule.status === 'ok' && (rule.wait || (rule.condition && !rule.noteOnly) || !rule.source)) return 'ask';
  return rule.status;
}

export function ingredientResult(data, id, route) {
  const ing = data.ingredients[id];
  const all = ing?.rules ?? [];
  const rules = all.filter((r) => r.routes?.includes('any') || (route && r.routes?.includes(route)));
  const reviewed = rules.filter((r) => r.reviewed === true);
  const list = (field) => [...new Set(reviewed.map((r) => r[field]).filter(Boolean))];
  return {
    name: ing?.name ?? id,
    status: rules.length ? worst(rules.map(ruleStatus)) : 'ask',
    waits: list('wait'),
    conditions: list('condition'),
    notes: [...new Set(reviewed.filter((r) => r.noteOnly && r.condition).map((r) => r.condition))],
    maxDoses: list('maxDose'),
    sources: list('source'),
    note: rules.length ? (reviewed.length < rules.length ? 'Not yet checked against the rules.' : null)
      : all.length ? 'No rule for this route.' : 'No matching rule.',
  };
}

export function productResult(data, product) {
  const parts = (product.ingredients ?? []).map((id) => ingredientResult(data, id, product.route));
  const status = parts.length ? worst(parts.map((p) => p.status)) : 'ask';
  // A wait is only shown under "ask". Beside "not acceptable" it would suggest waiting is enough.
  const waits = status === 'ask'
    ? parts.flatMap((p) => p.waits.map((wait) => ({ name: p.name, wait })))
    : [];
  // Conditions that must be read together with an acceptable result.
  const notes = status === 'ok' ? [...new Set(parts.flatMap((p) => p.notes))] : [];
  return { status, parts, waits, notes };
}

export const productKey = (p) => `${p.name}|${p.form ?? ''}`;

export function search(data, query) {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const has = (text) => text.toLowerCase().includes(q);
  return data.products.filter((p) => has(p.name) || (p.ingredients ?? []).some((id) => {
    const ing = data.ingredients[id];
    return ing && [ing.name, ...(ing.aliases ?? [])].some(has);
  }));
}
