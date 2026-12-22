# Meet Controls Stream Deck plugin

Nine keys (mic, camera, raise hand, chat, people, leave, reaction, fullscreen, start new meeting) that drive a Google Meet call through the Meet Controls browser extension. Fullscreen puts the call's whole Chrome window in full screen (and back), not Meet's own full-screen button, which only a real click can trigger. The plugin runs a WebSocket server on loopback (default port 2395) that the extension connects to. Nothing is imported from `chrome-extension/`.

## Install (your own deck)

Developer mode must be on in the Stream Deck app. Run these from `stream-deck-plugin/`. From the repo root, `npm --prefix stream-deck-plugin install` and `npm --prefix stream-deck-plugin run build` work too, but the `link` command must be run from `stream-deck-plugin/`.

```
npm install
npm run build
npx @elgato/cli@1.10.3 link com.giuseppedapolito.meetcontrols.sdPlugin
```

Then restart the Stream Deck app. The "Google Meet" category appears in the action list. Link the `.sdPlugin` directory, not `stream-deck-plugin/`.

## Tests

`npm test` runs the unit tests; `npm run test:e2e` runs the Playwright end-to-end tests (needs `npx playwright install` once).

The repo's root `npm run test` ends with `npm --prefix stream-deck-plugin test`, so a fresh clone must run `npm install` at the repo root once before `npm run test` works.

## Vendored sdpi-components

`com.giuseppedapolito.meetcontrols.sdPlugin/ui/sdpi-components.js`
- Version: 4.0.1
- sha256: `f6c0dfd2ed68e18084b9952842b86e3850cf837d674704700c2a0718e0a24f6b`

Re-vendoring: compare the new file's `shasum -a 256` with this to see whether anything changed, and update this record.

## Protocol mirror

`src/protocol-examples.json` must stay byte-identical to `chrome-extension/protocol-examples.json`. Update both together.
