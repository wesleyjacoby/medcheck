# Refreshing the medicine data

Do this every few months, or when the app says the data is more than six months old.
Run the commands in a terminal, in the project folder. Nothing in `private/` is ever committed.

1. **Check the rules.** On the SACAA website, look for a SA-CATS 67 amendment newer than the ones
   listed in `rules/table-a1.json` (under `meta`). If Table A1 changed, stop and update the rules first.
2. **Download the SAHPRA register.** `node scripts/fetch-sahpra.mjs`
   Wait for `done:`. If it stops with an error, run it again within a week and it carries on.
3. **Download the medicine price file** (Excel) from https://www.health.gov.za/nhi-pee/ and save it as
   `private/mpr-YYYY-MM-DD.xlsx`, using the file's date.
4. **Convert it**, naming the new file exactly (not `mpr-*`):
   `python3 scripts/mpr-to-json.py private/mpr-YYYY-MM-DD.xlsx`
5. **Build.** `node scripts/build-data.mjs`
   Note the counts it prints. A big jump or drop from last time needs a look before you go on.
6. **Approve new name matches.** If `matchesWaiting` is not 0, read `rules/ALIASES.md`. For each match
   you agree with, set `"reviewed": true` in `rules/register-aliases.json`, then build again.
   Anything you leave shows Ask DAME.
7. **Test.** `node --test tests/*.test.mjs`
8. **Encrypt**, with the same passphrase. `node scripts/encrypt.mjs private/meds.json`
9. **Publish.**
   `git add data/meds.enc rules && git commit -m "Refresh medicine data" && git push`
10. **Check the app.** The footer shows the new date. Each device asks for the passphrase once.
