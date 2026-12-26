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
    // "from" says what a wait is counted from: the last dose, or the first dose of a course.
    timed: reviewed.filter((r) => r.wait).map((r) => ({ wait: r.wait, ...(r.from && { from: r.from }) })),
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
    ? parts.flatMap((p) => p.timed.map((t) => ({ name: p.name, ...t })))
    : [];
  // Conditions that must be read together with an acceptable or waiting result.
  const notes = status === 'ok' || status === 'wait'
    ? unique(parts.flatMap((p) => p.notes.map((n) => (parts.length > 1 ? `${p.name}: ${n}` : n))))
    : [];
  return { status, parts, waits, notes, strength: product.strength };
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
// True when a date such as "26 December 2026" is more than six months before "now".
export function dataIsOld(date, now = new Date()) {
  const [, day, month, year] = String(date).match(/^(\d{1,2}) (\w+) (\d{4})$/) ?? [];
  const m = MONTHS.indexOf(month);
  return m >= 0 && now > new Date(Number(year), m + 6, Number(day));
}

const MARKERS = {
  'check:sources': 'The two medicine lists disagree about the ingredients.',
  'check:unread': 'The app could not read the full ingredient list.',
};

// Plain words for why a result is "ask". Explains only: the status is worked out above.
export function askReasons(data, product) {
  if (!product) return ['This name is not in the medicine data.'];
  const { status, parts } = productResult(data, product);
  if (status !== 'ask') return [];
  const reasons = (product.ingredients ?? []).map((id, i) => {
    if (parts[i].status !== 'ask') return null;
    if (MARKERS[id]) return MARKERS[id];
    const { name } = parts[i];
    if (id.startsWith('check:')) return `${name}.`;
    const rules = data.ingredients[id]?.rules ?? [];
    if (!rules.length) return `The app has no Table A1 rule for ${name}.`;
    if (!rules.some((r) => r.routes?.includes('any') || r.routes?.includes(product.route))) {
      return product.route ? `Table A1 has no rule for ${name} in this form.`
        : 'The app can\'t confirm how this medicine is taken.';
    }
    return `Table A1 gives no clear yes or no for ${name}. See the wording below.`;
  });
  return unique(reasons.length ? reasons : ['No ingredients are listed for this medicine.']);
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

// What must match for a saved medicine to count as unchanged.
export const signature = ({ status, waits = [], notes = [] }) => JSON.stringify([status, waits.map((w) => w.wait), notes]);

const SAME_GROUP = { 'Antihistamines, sedating oral': 'Antihistamines', 'Non-selective beta blockers': 'Beta-receptor blockers' };
const groupOf = (rule) => SAME_GROUP[rule.group] ?? rule.group;

// Other ingredients in the same Table A1 group that are acceptable by the same route. "Others" groups
// and "Coughs and cold" hold unrelated medicines, so they are left out. Offered for a conversation, not as advice.
export function alternatives(data, product) {
  const { status, parts } = productResult(data, product);
  if (status === 'ok' || !product.route) return [];
  const own = new Set(product.ingredients);
  const groups = new Set((product.ingredients ?? []).filter((_, i) => parts[i].status !== 'ok')
    .flatMap((id) => (data.ingredients[id]?.rules ?? []).filter((r) => r.reviewed === true && r.group).map(groupOf))
    .filter((g) => !/^others?\b|^coughs and cold$/i.test(g)));
  return [...groups].map((group) => ({
    group,
    options: Object.keys(data.ingredients)
      .filter((id) => !own.has(id) && data.ingredients[id].rules.some((r) => r.reviewed === true && r.group && groupOf(r) === group))
      .map((id) => ingredientResult(data, id, product.route))
      .filter((r) => r.status === 'ok')
      .map((r) => ({ name: r.name, conditional: r.notes.length > 0 }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  })).filter((g) => g.options.length);
}
