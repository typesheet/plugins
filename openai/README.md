# Typesheet for the ChatGPT plugin directory

The package OpenAI's submission portal reads, in its portable format
(https://developers.openai.com/plugins/build/plugins): `plugin.json` (who
publishes it, what it's called and says, the links), `mcp.json` (the server,
https://typesheet.com/mcp/sheets, signed in with OAuth; CIMD preferred, with
dynamic registration as the fallback) and `assets/`.

Published by Joseph Cortez, as an individual. Privacy:
https://typesheet.com/privacy. Terms: https://typesheet.com/terms. Contact:
https://typesheet.com/contact.

## TODO before submitting

- `assets/icon.png` (the composer icon) and `assets/logo.png` (the listing
  logo): not made yet. Export both from the drawn logomark, never redrawn,
  at the sizes the portal asks for, then remove this line.
- Set `OPENAI_APPS_CHALLENGE` on the deployment to the token the portal gives,
  so https://typesheet.com/.well-known/openai-apps-challenge answers it.
- Give the reviewers a sign-in: add their address to `REVIEWER_EMAILS`, run
  `npm run reviewer:password -- <address>`, and send them
  https://typesheet.com/signin/reviewer with the password.
