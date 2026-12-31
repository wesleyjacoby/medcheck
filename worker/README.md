# Photo service

Reads a photo of a medicine box for the app, with the owner's API key. Limits are in `limits.js`.
No secrets are kept here. Run these from the project folder.

## First time

1. In the Claude Console, make a workspace for this with a spend limit of $5 a month, and an API key in it.
2. `npx wrangler login`
3. `npx wrangler deploy -c worker/wrangler.jsonc`
4. `npx wrangler secret put ANTHROPIC_API_KEY -c worker/wrangler.jsonc` and paste the key when asked.
5. `npx wrangler secret put TOKEN -c worker/wrangler.jsonc < private/photo-token`
6. Put the token into the data: `node scripts/build-data.mjs`, then `node scripts/encrypt.mjs private/meds.json`,
   then commit and push `data/meds.enc` together with the app.

## After a change to these files or to the prompt in `js/photo.js`

`npx wrangler deploy -c worker/wrangler.jsonc`

## Replacing the token

`openssl rand -hex 32 | tr -d '\n' > private/photo-token`, then steps 5 and 6.
