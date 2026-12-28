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

const AMOUNT = String.raw`(\d+(?:[.,]\d+)?)\s*(mg|mcg|µg|g)\b`;
const MG = { g: 1000, mg: 1, mcg: 0.001, 'µg': 0.001 };
const inMg = ([, number, unit]) => Number(number.replace(',', '.')) * MG[unit.toLowerCase()];
const shownMg = (mg) => `${Number(mg.toFixed(3))} mg`;

// The number in a dose limit. A limit such as "the recommended daily allowance" has none to check.
function limitMg(rule) {
  const match = rule.maxDose?.match(new RegExp(AMOUNT, 'i'));
  return match ? inMg(match) : null;
}

// The largest amount of one ingredient in a single tablet (or other unit), or null if it can't be read.
// An amount per ml is not a unit, so it counts as unread.
function unitMg(strength, ing) {
  const names = [ing.name, ...(ing.aliases ?? [])].map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const pattern = new RegExp(String.raw`\b(?:${names})(?: a)?\s*:?\s*${AMOUNT}(?!\s*\/)`, 'gi');
  const found = [...strength.matchAll(pattern)].map(inMg);
  return found.length ? Math.max(...found) : null;
}

// Rules whose dose limit one tablet already breaks, or can't be checked against. With no strength
// argument (a list of ingredients rather than a product) nothing is checked.
function brokenLimits(rules, ing, strength) {
  if (strength === undefined) return [];
  return rules.filter((r) => limitMg(r) !== null).map((rule) => ({ rule, max: limitMg(rule), mg: unitMg(strength, ing) }))
    .filter(({ max, mg }) => mg === null || mg > max);
}

function limitReason(name, { rule, max, mg }) {
  return mg === null
    ? `The app can't read the strength of ${name}, so it can't check the limit of ${rule.maxDose}.`
    : `The strength of ${name} here, ${shownMg(mg)}, is more than the limit of ${shownMg(max)} a day.`;
}

export function ingredientResult(data, id, route, strength) {
  const ing = data.ingredients[id];
  const all = ing?.rules ?? [];
  const rules = all.filter((r) => r.routes?.includes('any') || (route && r.routes?.includes(route)));
  const reviewed = rules.filter((r) => r.reviewed === true);
  const name = ing?.name ?? id;
  let status = rules.length ? worst(rules.map(ruleStatus)) : 'ask';
  const okRules = reviewed.filter((r) => r.status === 'ok');
  const broken = ing ? brokenLimits(okRules, ing, strength) : [];
  const fits = okRules.filter((r) => !broken.some((b) => b.rule === r));
  // Rules with a "use" are alternatives: one that still fits is enough. Any other limit must be met.
  const tooStrong = broken.find((b) => !b.rule.use || !fits.some((r) => r.use));
  if (tooStrong && (status === 'ok' || status === 'wait')) status = 'ask';
  const excluded = tooStrong ? [] : broken.map((b) => (b.mg === null
    ? `The app can't read the strength, so it can't check the limit for this use: ${b.rule.use}, ${b.rule.maxDose}.`
    : `The strength here, ${shownMg(b.mg)}, is more than the limit of ${shownMg(b.max)} a day for this use: ${b.rule.use}. That use does not apply.`));
  const open = tooStrong ? okRules : fits;
  const uses = unique(open.filter((r) => r.use).map(conditionText));
  return {
    name,
    status,
    limit: tooStrong ? limitReason(name, tooStrong) : null,
    // Two or more uses the pilot chooses between. A single one is an ordinary condition.
    uses: uses.length > 1 ? uses : [],
    excluded,
    waits: unique(reviewed.map((r) => r.wait)),
    // "from" says what a wait is counted from: the last dose, or the first dose of a course.
    timed: reviewed.filter((r) => r.wait).map((r) => ({ wait: r.wait, ...(r.from && { from: r.from }) })),
    conditions: unique(reviewed.map(conditionText)),
    notes: unique(open.map(conditionText)).filter((n) => uses.length < 2 || !uses.includes(n)),
    sources: unique(reviewed.map((r) => r.source)),
    note: rules.length ? (reviewed.length < rules.length ? 'Not yet checked against the rules.' : null)
      : all.length ? 'No rule for this route.' : 'No matching rule.',
  };
}

export function productResult(data, product) {
  const parts = (product.ingredients ?? []).map((id) => ingredientResult(data, id, product.route, product.strength ?? ''));
  const status = parts.length ? worst(parts.map((p) => p.status)) : 'ask';
  // A wait is never shown beside "not acceptable": it would suggest waiting is enough.
  const waits = status === 'wait' || status === 'ask'
    ? parts.flatMap((p) => p.timed.map((t) => ({ name: p.name, ...t })))
    : [];
  // Conditions that must be read together with an acceptable or waiting result.
  const usable = status === 'ok' || status === 'wait';
  const named = (p, text) => (parts.length > 1 ? `${p.name}: ${text}` : text);
  const notes = usable ? unique(parts.flatMap((p) => p.notes.map((n) => named(p, n)))) : [];
  const choices = usable ? parts.filter((p) => p.uses.length).map((p) => ({ name: p.name, uses: p.uses })) : [];
  const excluded = usable ? unique(parts.flatMap((p) => p.excluded.map((n) => named(p, n)))) : [];
  return { status, parts, waits, notes, choices, excluded, strength: product.strength };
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
    const { name, limit } = parts[i];
    if (limit) return limit;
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
// Uses are added only when there are some, so earlier saved medicines still compare as unchanged.
export const signature = ({ status, waits = [], notes = [], choices = [] }) =>
  JSON.stringify([status, waits.map((w) => w.wait), notes, ...(choices.length ? [choices] : [])]);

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
      .map((r) => ({ name: r.name, conditional: r.notes.length + r.uses.length > 0 }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  })).filter((g) => g.options.length);
}
