// Status logic. "ask" means the app cannot make the call: not found, not reviewed, a form it cannot
// match, or the table leaves the decision to someone else. Never "ok" in those cases.
export const LABEL = { no: 'Not acceptable', ask: 'Ask DAME', wait: 'Wait', ok: 'Acceptable' };
const RANK = { ok: 0, wait: 1, ask: 2, no: 3 };
const RULE_STATUS = ['ok', 'ask', 'no'];
export const SEARCH_LIMIT = 30;

const worst = (statuses) => statuses.reduce((a, b) => (RANK[b] > RANK[a] ? b : a), 'ok');
const unique = (values) => [...new Set(values.filter(Boolean))];

// What one rule is allowed to say.
function ruleStatus(rule) {
  if (rule.reviewed !== true || !RULE_STATUS.includes(rule.status)) return 'ask';
  if (rule.status !== 'ok') return rule.status;
  if (!rule.source) return 'ask';
  return rule.wait ? 'wait' : 'ok';
}

// Conditions and dose limits the pilot has to meet. "use" says which use they belong to.
function conditionText(rule) {
  const text = [rule.condition, rule.maxDose && `Dose limit: ${rule.maxDose}`].filter(Boolean).join('. ');
  return text && rule.use ? `${rule.use}. ${text}` : text;
}

export function ingredientResult(data, id, route) {
  const ing = data.ingredients[id];
  const all = ing?.rules ?? [];
  const rules = all.filter((r) => r.routes?.includes('any') || (route && r.routes?.includes(route)));
  const reviewed = rules.filter((r) => r.reviewed === true);
  return {
    name: ing?.name ?? id,
    status: rules.length ? worst(rules.map(ruleStatus)) : 'ask',
    waits: unique(reviewed.map((r) => r.wait)),
    conditions: unique(reviewed.map(conditionText)),
    notes: unique(reviewed.filter((r) => r.status === 'ok').map(conditionText)),
    sources: unique(reviewed.map((r) => r.source)),
    note: rules.length ? (reviewed.length < rules.length ? 'Not yet checked against the rules.' : null)
      : all.length ? 'No rule for this route.' : 'No matching rule.',
  };
}

export function productResult(data, product) {
  const parts = (product.ingredients ?? []).map((id) => ingredientResult(data, id, product.route));
  const status = parts.length ? worst(parts.map((p) => p.status)) : 'ask';
  // A wait is never shown beside "not acceptable": it would suggest waiting is enough.
  const waits = status === 'wait' || status === 'ask'
    ? parts.flatMap((p) => p.waits.map((wait) => ({ name: p.name, wait })))
    : [];
  // Conditions that must be read together with an acceptable or waiting result.
  const notes = status === 'ok' || status === 'wait'
    ? unique(parts.flatMap((p) => p.notes.map((n) => (parts.length > 1 ? `${p.name}: ${n}` : n))))
    : [];
  return { status, parts, waits, notes, strength: product.strength };
}

export const productKey = (p) => `${p.name}|${p.form ?? ''}`;

export function search(data, query) {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const has = (text) => text.toLowerCase().includes(q);
  const found = data.products.filter((p) => has(p.name) || (p.ingredients ?? []).some((id) => {
    const ing = data.ingredients[id];
    return ing && [ing.name, ...(ing.aliases ?? [])].some(has);
  }));
  // Names that start with what was typed come first, then other name matches, then ingredient matches.
  const rank = (p) => (p.name.toLowerCase().startsWith(q) ? 0 : has(p.name) ? 1 : 2);
  return found.sort((a, b) => rank(a) - rank(b));
}
