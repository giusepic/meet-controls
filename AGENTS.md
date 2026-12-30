# Meet Controls: working rules

Google Meet's call controls on an Elgato Stream Deck, on macOS and Windows. Two parts in one repo:
`stream-deck-plugin/` (the Stream Deck plugin, TypeScript, runs a WebSocket server on loopback) and
`chrome-extension/` (an MV3 Chrome extension that connects to it, reads the Meet page and clicks its
buttons). The extension is on the
[Chrome Web Store](https://chromewebstore.google.com/detail/lcpbimbeaanoabnhdbjjildmnfkbighg); the
`.streamDeckPlugin` ships through GitHub Releases and is not on the Elgato Marketplace.

Tracked files are written for an open-source audience: no history, no measurement trail, no internal
planning.

## Setup and checks

```bash
nvm use                      # Node pinned in .nvmrc
npm install                  # root jsdom (extension tests) + plugin deps via postinstall
npm run verify               # fast layers: runner tests, extension, plugin, type-check (seconds)
npm run verify:full          # fast + real extension in Chromium (e2e) + plugin build
npm run pack                 # dist/MeetControls-<v>.streamDeckPlugin + dist/MeetControls-extension-<v>.zip
```

- `npm run test` and `npm run test:e2e` still work on their own. `verify` and `verify:full` are the
  commands that prove a change: each fails on a failing layer, a missing layer or a layer that ran
  zero tests. `verify:full` builds but never packs.
- Run `npm run verify:full` before every `npm run pack`.
- **Never pipe a test or verify run through `tail` or `head`.** It can hang for minutes and look like
  a wedged suite. Run it bare, or filter it with `grep` after `set -o pipefail`, so that a failing
  run can't look like a pass:
  `set -o pipefail; npm run verify:full | grep -E "^(✓|✗|verify )"`.
- `scripts/verify.mjs` is byte-identical in every sibling repo. Change it in all of them together.
- If every e2e test fails with "Executable doesn't exist … ms-playwright", the browser cache was
  cleared: `cd stream-deck-plugin && npx playwright install chromium`, then re-run.

## Versions

- Both manifests carry the same version: `chrome-extension/manifest.json` `x.y.z`,
  `stream-deck-plugin/com.giuseppedapolito.meetcontrols.sdPlugin/manifest.json` `x.y.z.0`.
  `npm run pack` refuses a mismatch.
- **A version is never reused for different contents**, and `npm run pack` refuses to overwrite an
  existing artifact. Minor for a user-visible feature, patch for a fix (a Meet DOM fix is a patch).
- Docs-only, test-only and tooling changes get no bump and no pack.
- The plugin UUID in the manifest never changes: Stream Deck treats a new UUID as a different
  plugin, and everyone who installed it would have to set their keys up again.

## Plugin

- **Layout:** sources in `stream-deck-plugin/src/` (entry `src/plugin.ts`), e2e tests in
  `e2e/*.e2e.ts`; the `.sdPlugin` dir holds the manifest, `ui/` and `imgs/`. Its `bin/` and `logs/`
  are build output.
- **Import nothing from `chrome-extension/`.** Copy, never import (see `protocol-examples.json`).
- **Type-strippable TypeScript only.** Tests run on Node 24 type stripping: no enums, namespaces,
  parameter properties or `import x = require`; use `import type` and write `.ts` extensions in
  relative imports.
- **The type-check layer covers `src/` only** (`stream-deck-plugin/tsconfig.check.json`): the e2e
  files contain browser callbacks that Node's lib can't describe, and are exercised by running them.
- **Never import a decorated file from a test.** Type stripping can't load `@action` decorators.
  Keep logic in pure, undecorated modules and test those; `src/wiring.test.ts` checks that names
  agree across files by reading the decorated ones as text.
- **The manifest has no `Nodejs.Debug` key** (ADR 0009, enforced by the wiring test). Add `"enabled"`
  locally only for a debugging session and never commit it.
- **sdpi-components:** the text input is `sdpi-textfield` and its event is `valuechange`. `default=`
  on a select is display-only and writes nothing to settings, so builders must default a missing
  setting themselves. Inspector status is pulled, never relied on as a push (ADR 0010); message
  shapes live in `src/inspector.ts`.
- **Multi Actions don't await press handlers**; users need explicit Delay entries. Never block the
  plugin to simulate awaiting.

## Rules

- **Zero egress** (ADR 0006). If a change would add any outbound connection beyond extension ↔
  plugin on `127.0.0.1`, stop and flag it.
- **The server answers only `chrome-extension://` origins and binds only `127.0.0.1`** (ADR 0002,
  `server.test.ts`). Loopback alone lets any web page drive the call.
- **Find Meet's controls by `jsname`, then icon ligature, never by label or position** (ADR 0004).
  Nothing inside a dialog is ever clicked, and `on` / `off` reads the state first (ADR 0005).
- **Diagnostics never carry participant content** (ADR 0007). Never hand-edit a fixture to add
  content.
- **Meet changes touch `chrome-extension/meet-dom.js` plus a new fixture, never the plugin.** Follow
  `docs/MAINTAINING.md` step by step, including watching the new fixture fail first.
- **`protocol-examples.json` exists twice, byte-identical** (ADR 0008). Update both together;
  `protocol.test.ts` fails on drift.

## Decisions

Never undo a record in `docs/decisions/` without writing one that supersedes it, and cite records in
code as `(ADR NNNN)`. A choice a contributor could undo without knowing why gets the next ADR in
the same branch, added to the index. ADRs are public: no names, no employer, no internal references.

## Where to look

| Before you change… | Read |
|---|---|
| How the parts talk, a message, tab or browser routing, chat or reactions | `docs/ARCHITECTURE.md` |
| A Meet selector, state rule or fixture, or a key shows `Fix` | `docs/MAINTAINING.md`, then "Measured behaviour" in `docs/ARCHITECTURE.md` |
| Anything a decision covers | `docs/decisions/README.md`, then that record |
