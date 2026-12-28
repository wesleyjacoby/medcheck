// Reads register entries into ingredient names, route and form. Anything not read completely or not
// matched exactly must end up as "Ask DAME", never as a guess.

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
export const norm = (s) => clean(s).toLowerCase().replace(/^[\s,;:+.&*-]+|[\s,;:+.&*-]+$/g, '').replace(/^and /, '');

// A strength such as "150,0 mg", "2 000 mg" or "0,1 % m/v".
const AMOUNT = /(?<![A-Za-z0-9,.-])\d+(?:[ ]\d{3})*(?:[.,]\d+)?\s*(?:micrograms?|mega units|million units|mcg|µg|μg|ug|mg|g|ml|mmol|i\.u\.|iu|units?|u|%)(?![A-Za-z])(?:\s*(?:m\/v|m\/m|v\/v|w\/v|w\/w))?(?:\s*\/\s*(?:\d+(?:[.,]\d+)?\s*)?(?:ml|g|dose|actuation))?/gi;

// Packet wording the register types in front of the ingredient, including its misspellings.
const HEADER = /^E(?:ACHE?|CAH)\b.*?\b(?:CONTAINS?|CONAINS?|CONTIANS?|CONTAINA|DELIVERS?)(?![A-Za-z])\s*[:;]?\s*/i;
const PACKET = /^(?:tablets?|capsules?|caplets?|syrup|powder|solution)\b\s*:?\s*(?!of\b)(?=[A-Za-z])/i;
// The letter O typed for a zero inside an amount, as in "1O MG".
const LETTER_O = /(?<=\d[Oo]*)[Oo](?=[Oo\d]*\s*(?:mg|mcg|g|ml)\b)/gi;

// Splits register free text into ingredient names. complete is false if any text was left over.
export function parseIngredients(text) {
  let body = clean(text);
  if (!body || /^(none|null)$/i.test(body)) return { names: [], complete: false, empty: true };
  body = body.replace(HEADER, '').replace(/^\d+(?:[.,]\d+)?\s*(?:ml|g)\b/i, '').trim().replace(PACKET, '')
    .replace(LETTER_O, '0').replace(/[()[\]]/g, ' ');
  const pieces = body.split(AMOUNT).map(norm);
  const tail = pieces.pop();
  const names = [];
  let complete = tail === '' && pieces.length > 0;
  for (const piece of pieces) {
    const base = piece.match(/^equivalent to (.+)$/);
    if (base && names.length) names[names.length - 1] += ` equivalent to ${base[1]}`;
    else if (piece) names.push(piece);
    else complete = false;
  }
  if (tail) names.push(tail);
  return { names: names.map(clean), complete, empty: false };
}

const SALTS = ['hydrochloride', 'dihydrochloride', 'hcl', 'hydrobromide', 'sodium', 'potassium', 'calcium', 'magnesium',
  'hydrogen maleate', 'maleate', 'mesylate', 'mesilate', 'dimesylate', 'dimesilate', 'besylate', 'besilate', 'hydrogen tartrate',
  'tartrate', 'fumarate', 'hemifumarate', 'succinate', 'citrate', 'phosphate', 'sulphate', 'sulfate', 'acetate', 'nitrate',
  'oxalate', 'tosylate', 'valerate', 'pamoate', 'embonate', 'propionate', 'dipropionate', 'furoate', 'xinafoate',
  'bromide', 'chloride', 'trihydrate', 'dihydrate', 'monohydrate', 'hemihydrate', 'anhydrous', 'micronised', 'arginine',
  'erbumine', 'tert-butylamine', 'medoxomil', 'cilexetil', 'axetil', 'proxetil', 'diethylammonium', 'epolamine',
  'trometamol', 'lysine', 'hemitartrate', 'base', 'free base', 'free acid'];
const SPELLINGS = {
  'amoxycillin': 'amoxicillin', 'cephalexin': 'cefalexin', 'cephadroxil': 'cefadroxil', 'acetylsalicylic acid': 'aspirin',
  'acetyl salicylic acid': 'aspirin', 'frusemide': 'furosemide', 'lignocaine': 'lidocaine', 'beclomethasone': 'beclometasone',
  'sodium cromoglycate': 'cromoglicic acid', 'sodium cromoglicate': 'cromoglicic acid', 'sulphasalazine': 'sulfasalazine',
  'sulphamethoxazole': 'sulfamethoxazole', 'chlorpheniramine': 'chlorphenamine', 
  'indomethacin': 'indometacin', 'acetaminophen': 'paracetamol', 'phenoxymethyl penicillin': 'phenoxymethylpenicillin',
  'vitamin b1': 'thiamine', 'vitamin b2': 'riboflavin', 'vitamin b6': 'pyridoxine', 'vitamin b12': 'cyanocobalamin',
  'vitamin c': 'ascorbic acid', 'vitamin d3': 'cholecalciferol', 'guaiphenesin': 'guaifenesin', 'amphetamine': 'amfetamine',
  'dexamphetamine': 'dexamfetamine', 'bendrofluazide': 'bendroflumethiazide', 'besylate': 'besilate', 'mesylate': 'mesilate',
  'dextrose': 'glucose', 'alendronic acid': 'alendronate',
};

// Candidate spellings of a name with no judgement needed: marker letters and "equivalent to" bases.
function candidates(name) {
  const base = name.split(/\bequivalent to\b/).pop().trim();
  return [name, base].flatMap((n) => [n, n.replace(/ (?:free )?(?:base|acid)$/, ''), n.replace(/ [abc]$/, '')]);
}

export function exactMatch(name, known) {
  for (const c of candidates(name)) if (known.has(c)) return known.get(c);
  return null;
}

// Only for telling whether the two sources name the same thing. Never used to decide a result:
// every name from both sources is still matched on its own.
export function compareKey(name) {
  let key = name.split(/\bequivalent to\b/).pop().trim().replace(/ [abc]$/, '');
  for (let salt; (salt = SALTS.find((s) => key.endsWith(` ${s}`)));) {
    const rest = key.slice(0, -salt.length - 1);
    if (/^(?:sodium|potassium|calcium|magnesium|zinc|ferrous)$/.test(rest)) break;
    key = rest;
  }
  return SPELLINGS[key] ?? key;
}

// A guess for the owner to confirm. Never used for a result until approved.
export function proposeMatch(name, known) {
  for (let c of candidates(name)) {
    for (let step = 0; step < 5; step++) {
      const hit = known.get(c) ?? known.get(SPELLINGS[c]);
      if (hit) return hit;
      const salt = SALTS.find((s) => c.endsWith(` ${s}`));
      if (!salt) break;
      c = c.slice(0, -salt.length - 1).replace(/ [abc]$/, '');
    }
  }
  return null;
}

const CODE_ROUTE = {
  oral: ['TAB', 'TABS', 'FCT', 'CAP', 'CPS', 'SYR', 'SRT', 'SRC', 'EFT', 'CHU', 'ODT', 'ECT', 'FCR', 'ERT', 'EEN', 'LOZ'],
  injection: ['INJ', 'PFS', 'PFP', 'INF', 'POI'],
  eye: ['OPD', 'EYO', 'OPG'],
  inhaled: ['INH'],
  topical: ['CRE', 'CRM', 'OIN', 'LOT'],
};
const codeRoute = (code) => Object.keys(CODE_ROUTE).find((r) => CODE_ROUTE[r].includes(code)) ?? null;
const FORM = { TAB: 'Tablet', TABS: 'Tablet', FCT: 'Tablet', SRT: 'Slow release tablet', EFT: 'Effervescent tablet', CHU: 'Chewable tablet',
  ODT: 'Melting tablet', CAP: 'Capsule', CPS: 'Capsule', SYR: 'Syrup', LOZ: 'Lozenge', INJ: 'Injection', PFS: 'Injection',
  PFP: 'Injection', INF: 'Infusion', POI: 'Injection', OPD: 'Eye drops', EYO: 'Eye ointment', INH: 'Inhaler', CRE: 'Cream',
  CRM: 'Cream', OIN: 'Ointment', LOT: 'Lotion' };
const HOW = { oral: 'swallowed', injection: 'injected', eye: 'in the eye', inhaled: 'breathed in', topical: 'on the skin' };

export function routeAndForm(productName, text, codes = []) {
  const header = clean(text).match(/^E(?:ACH|CAH)\b(.*?)\bCONTAINS?\b/i)?.[1] ?? '';
  const all = `${productName} ${header}`.toLowerCase();
  const word = header.match(/tablet|caplet|capsule|lozenge|syrup|vial|ampoule|syringe/i)?.[0].toLowerCase();
  const fromWord = { tablet: 'oral', caplet: 'oral', capsule: 'oral', lozenge: 'oral', syrup: 'oral', vial: 'injection', ampoule: 'injection', syringe: 'injection' }[word] ?? null;
  const fromName = /eye drop|ophthalmic|eye oint/.test(all) ? 'eye' : /inhaler|inhalation|turbuhaler|accuhaler/.test(all) ? 'inhaled'
    : /\bcream\b|ointment/.test(all) ? 'topical' : /injection|infusion|\biv\b/.test(all) ? 'injection' : null;
  // Forms that are never swallowed, whatever "tablet" or a code says.
  const blocked = /vagin|pessar|rectal|supposit|implant|patch|nasal|\bear\b|shampoo/.test(all);

  const coded = [...new Set(codes.map(codeRoute))];
  let route = codes.length ? (coded.length === 1 ? coded[0] : null) : (fromName ?? fromWord);
  if (route && fromName && route !== fromName) route = null;
  if (route && codes.length && fromWord && route !== fromWord) route = null;
  if (blocked) route = null;

  const label = FORM[codes[0]] ?? (word ? word[0].toUpperCase() + word.slice(1) : null);
  return { route, form: route ? `${label ?? 'Medicine'}, ${HOW[route]}` : 'Form not confirmed' };
}

// The strength shown and checked. The price file is used unless it leaves an amount out; then the
// register's own wording is used instead, if it has any.
export function strengthText(priced, registerText) {
  const register = String(registerText ?? '').replace(/\s+/g, ' ').trim();
  const list = priced ?? [];
  if (!list.length || (register && list.some(([, amount]) => !/\d/.test(amount ?? '')))) return register;
  return list.map(([name, amount]) => `${name.trim()} ${amount ?? ''}`.trim()).join(', ');
}
