# Medcheck: handover

Personal web app that checks whether a medicine is acceptable for flying duties under SACAA rules. Inspired by skyscript.co.za, simpler, never to be
sold or marketed. Build our own design and code; copy nothing from that site.

## How to work
- Propose a plan and agree it before writing code. Ask when a decision is open.
- Give complete files, not fragments. Flag uncertainty instead of guessing.
- Be direct and honest. Disagree when something is a bad idea.
- UI copy: plain language, no em dashes.

## Safety rules (do not relax these)
1. Not found, unmapped or uncertain ALWAYS shows "Ask DAME". Never default to acceptable.
2. A combination product takes the most restrictive status of its ingredients.
3. Show a grounding period only where Table A1 states one clearly. Never invent or infer a number.
4. Every result shows the source wording, the rule version and the date of the medicine data.
5. It is a reference, not clearance to fly. The DAME decides.
6. Sample data uses invented medicines and is labelled on screen.
7. A rule can depend on dose and route (a tablet and an eye drop of the same ingredient can differ).
   A route we can't check shows "Ask DAME". A dose limit is shown with the result for the pilot to meet.
8. Red, amber and green only ever mean medicine status.

## Sources
- Rules: SA-CATS 67, technical standard 67.00.9, Table A1 (Medication List Guidelines), columns
  acceptable / unacceptable / comments, grouped by body system or class.
  Latest replacement found: SA-CATS 2 of 2025, effective 20 June 2025 (verify nothing newer):
  https://caasanwebsitestorage.blob.core.windows.net/legal-documents/Document%20SA-CATS%202%20of%202025.pdf
  The owner keeps a copy in private/.
  The source has typos (e.g. "Phenlybutazone", and "Grinesatron" for granisetron), so ingredients
  need aliases. Aliases are an explicit list that the owner reviews, never fuzzy matching.
- Medicines: SAHPRA register (about 21,000 entries, brand and ingredients):
  https://medapps.sahpra.org.za:6006/Pro
  Herbal and supplement coverage is not assumed.

## What exists
- index.html, styles.css, js/app.js: search and result screens on data/sample.json.
- js/vault.js: unlocks data/meds.enc with a passphrase (PBKDF2 + AES-GCM).
- scripts/encrypt.mjs: builds data/meds.enc from a JSON file.
- js/photo.js: photo of the box (see Extras).
- sw.js, manifest.webmanifest: offline support.
- docs/design/modern.html: current design (black, white and grey; colour only for medicine status).
  Plain JS, no build step.
Run locally: python3 -m http.server 8000, then http://localhost:8000
Tests: node --test tests/*.test.mjs
Refreshing the medicine data: docs/REFRESH.md.
When app files change, raise VERSION in js/app.js and CACHE in sw.js together (shown in the footer).

## Data shape
See data/sample.json; the logic is in js/rules.js, tests in tests/.
- Ingredient: name, aliases, rules. Product: name, form (shown), route (matched), ingredient ids.
- Rule: routes (e.g. "oral", "eye", or "any"), status "ok" | "ask" | "no", reviewed, source, and
  optionally wait, condition, maxDose, use (which use the condition belongs to).
- Results (owner's decision, 2026-12-26). "Ask DAME" means the app can't make the call:
  - ok: "Acceptable", with any condition or dose limit shown inside the green block and
    "with conditions" in lists. The pilot is responsible for meeting them.
  - ok with a wait: "Wait" (amber, clock icon). A wait is never shown green.
  - ask: not reviewed, no rule for the route, unknown route, missing source, or the table leaves the
    decision to someone else (case by case, specialist report, Authority evaluates).
  - no: "Not acceptable".
  - Most restrictive wins: no, then ask, then wait, then ok.

## Hosting and privacy
- GitHub Pages, public repo. Only the encrypted data is committed.
- NEVER commit private/, raw scraped data, the unencrypted medicine file, the passphrase or an API key.
  Git keeps history.
- The unlocked key is kept on the device (IndexedDB, non-extractable). The unlock form uses
  username + current-password fields so phone password managers can save it.

## SAHPRA register (looked at 2026-12-26)
- Table data: POST https://medapps.sahpra.org.za:6006/Home/getData (DataTables server-side), JSON.
  About 21,500 rows. Has productName, ingredient (free text with strength), status, reg and licence
  numbers. Some rows (e.g. newer ones) have ingredient "None": those stay "ask".
- Dosage form is only on each product's Details page (/Home/Details/?id=secureId).
- No robots.txt. No ban on automated access seen on the SAHPRA disclaimer page.

## Data on hand (2026-12-26)
- private/sahpra/: full register list (21,533 rows, 11 repeated) from scripts/fetch-sahpra.mjs.
  Status includes the typo "Registrered". 1,791 registered products have no ingredient.
- private/mpr-2026-12-11.xlsx: Health Department Database of Medicine Prices
  (https://www.health.gov.za/nhi-pee/). Ingredients, strength, dosage form code. Join on registration
  number. Covers about half the registered products and fills 763 of the missing ingredients.
  Combination ingredients are on continuation rows.
- If the two sources disagree on ingredients, treat as "ask" until reviewed.

## Next, in order
The app is restyled to docs/design/modern.html and the data shape handles wait, route, dose and aliases.
1. Done: register list downloaded. Fetch Details pages (for dosage form) only where the price file
   has none and the form changes the answer.
2. In progress. rules/table-a1.json holds the rules (all entries and brand rules approved by the owner
   on 2026-12-26; new or changed rules start as reviewed: false); rules/REVIEW.md is
   generated by scripts/review-list.mjs for the owner. Basis "group" means the ingredient list is a
   proposal, not printed in the table. Still to do: map register ingredient text
   to these names.
   SA-CATS 1 to 5 of 2026 checked on 2026-12-26: none changes Table A1. 1 of 2026 adds protocols
   (Schedules 66 to 91) to technical standard 67.00.2. An erratum to 1 of 2026 has not been seen,
   and later issues may exist.
   Original task: Turn Table A1 into rules and map ingredients to them. Exact matches only; list every uncertain
   mapping for the owner to review. Unreviewed = "ask".
3. In progress. Build: python3 scripts/mpr-to-json.py private/mpr-*.xlsx, then node scripts/build-data.mjs
   (writes private/meds.json), then node scripts/encrypt.mjs private/meds.json (owner types the passphrase).
   - rules/ALIASES.md lists register names that look like a rule ingredient (salts, spellings). Owner
     approves; approval is reviewed: true in rules/register-aliases.json, then rebuild.
   - Brand, inhaler combination and "only on its own" rules are applied by build-data.mjs.
   - Fail closed: unread text, sources that disagree, or an unconfirmed form show Ask DAME.
   - All 317 matches approved by the owner 2026-12-26. Still to do: encrypt, publish, test offline on
     the phone.

Decided:
- Dose limits show Acceptable and quote the limit (changed 2026-12-26).
- Except when one tablet (unit) is over the limit, or the strength can't be read: "Ask DAME"
  (2026-12-28). The limit is read from maxDose, the strength from the product (js/rules.js). Limits
  with no number (recommended daily allowance) are not checked.
- Rules with a "use" (aspirin) are alternatives: a use the strength doesn't fit is dropped with a line
  saying so, and the result stays green while another use fits.
- Hydrochlorothiazide: 25 mg and under is acceptable (owner, 2026-12-28), although the quoted wording
  says "< 25 mg/day". Over 25 mg is what the table calls unacceptable.
- The data date is the file time of private/sahpra/page-*.json, so copying those files can change it.
- Whole-group rules ("all agents in this group"): draft the ingredient list per group for the owner
  to review. Unreviewed = "ask".
- Ranges such as "24-48 hours" are shown exactly as written, never reduced to one number.

## Extras
Built 2026-12-26: earliest fly time, My cupboard, medication log, same-group alternatives.
- Wait rules carry from: "last" (count from the last dose) or "first" (from starting a course), a
  reading of the table wording. A wait with a new wording gets no time until js/waits.js reads it.
- Fly times show only when the result is "Wait". Ranges show both ends.
- Cupboard and log are in localStorage on the device only. No sync.
- Alternatives skip "Others" groups and "Coughs and cold".

Photo of the box (built 2026-12-26; owner tested it, it reads well):
- Claude Haiku 5.5 reads the name, ingredients, strength and form. Needs signal; the rest works offline.
- Free for pilots (changed 2026-12-31): goes through the owner's Cloudflare Worker (worker/README.md),
  limited to 20 a day per phone and 100 a day in total. The API key is only in the Worker. The token
  for the Worker is private/photo-token, put into the encrypted data by build-data.mjs. No pay option.
- It only suggests entries, shown without status. The pilot taps one before seeing a result.
- If the box lists an ingredient the tapped entry lacks, the result is "Ask DAME" (or stays "Not
  acceptable"), and it cannot be saved or logged.
- Name matching is on whole words. No fuzzy matching.

Motion (built 2026-12-26, after Emil Kowalski's skills, github.com/emilkowalski/skills): press feedback,
short screen fade and rise, fade on confirmations. Status blocks never animate, nothing animates while
typing, reduced motion keeps fades only.
- An "Ask DAME" result says why (askReasons in js/rules.js). It explains and never changes a status.

Dropped: barcode scan.

## Terms of use (built 2026-12-31)
- js/terms.js holds the accept screen wording, terms.html the full terms (both owner approved). Accepted
  once per device, before search. Raise TERMS_VERSION when either wording changes.
- It says no DAME or pharmacist has checked the app. Change that line if one does.
- Not yet checked by an attorney. Passphrase sharing: see private/disclaimer-notes.md (not in git).
