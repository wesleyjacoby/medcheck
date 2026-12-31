// What a pilot accepts before using the app. Acceptance is kept on this device only.
// The full terms are in terms.html. Raise TERMS_VERSION when either wording changes, so that everyone
// is asked again.
export const TERMS_VERSION = 2;
const KEY = 'medcheck-terms';

export const INTRO = 'This is a free reference tool made by Wesley Jacoby. It is not connected to or approved by the SACAA or SAHPRA.';
export const POINTS = [
  'It is not medical advice and not clearance to fly. Your DAME decides.',
  'It can be wrong, incomplete or out of date.',
  'A DAME or pharmacist has not checked how it reads the rules or matches medicines.',
  'Check the name, ingredients and strength against your own medicine.',
  'You are responsible for your own fitness to fly.',
];
export const LIABILITY = 'As far as the law allows, I accept no liability for any loss that comes from using it.';

// Storage that can't be read counts as not accepted.
export function hasAccepted(storage) {
  try { return storage.getItem(KEY) === String(TERMS_VERSION); }
  catch { return false; }
}

export function accept(storage) {
  try { storage.setItem(KEY, String(TERMS_VERSION)); }
  catch { /* storage blocked: asked again next time */ }
}
