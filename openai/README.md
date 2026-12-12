# Typesheet for the ChatGPT plugin directory

The package OpenAI's submission portal reads, in its portable format
(https://developers.openai.com/plugins/build/plugins): `plugin.json` (who
publishes it, what it's called and says, the links), `mcp.json` (the server,
https://typesheet.com/mcp/tables, signed in with OAuth; CIMD preferred, with
dynamic registration as the fallback) and `assets/`.

Published by Joseph Cortez, as an individual. Privacy:
https://typesheet.com/privacy. Terms: https://typesheet.com/terms. Contact:
https://typesheet.com/contact.

The listing icon and composer icon (`assets/logo.png`, `assets/icon.png`) are
the Typesheet logomark (the same drawing as `plugin/assets/typesheet.png`),
square, 180×180 PNG, which meets the portal's size rules (square, at least
48×48).

## Packaging

Zip the contents of this folder (not the folder itself), so `plugin.json`,
`mcp.json` and `assets/` sit at the root of the archive:

```sh
cd openai && zip -r -X ../typesheet-openai-plugin.zip plugin.json mcp.json assets/icon.png assets/logo.png
```

## TODO before submitting

- The portal's domain token is served from `public/.well-known/openai-apps-challenge`
  in the main repo at https://typesheet.com/.well-known/openai-apps-challenge.
- Add `review.demo_recording_url` (a reviewer-accessible video) to `plugin.json`.
- Give the reviewers a sign-in: add their address to `REVIEWER_EMAILS`, run
  `npm run reviewer:password -- <address>`, and send them
  https://typesheet.com/signin/reviewer with the password.
- Complete OpenAI ID verification; it currently blocks the ChatGPT listing.
