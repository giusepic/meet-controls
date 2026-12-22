# Architecture decision records

Why Meet Controls is built the way it is. One file per decision that still constrains the code:
what was chosen, what was rejected, and what breaks if it is undone. Before changing an area, read
its records; before undoing one, write a new record that supersedes it.

## Conventions

- One decision per file: `NNNN-kebab-title.md`, numbered in order and never renumbered.
- Sections: **Status** (`Accepted`, `Superseded by NNNN` or `Deprecated`) and **Date**, then
  **Context**, **Decision**, **Consequences** (including what breaks if it is undone),
  **Alternatives rejected**.
- Records are kept true: when a decision changes, mark the old one superseded and write a new one;
  when a detail is wrong, fix it.
- Code and docs cite records by number, e.g. `(ADR 0002)`.

Records 0001–0012 describe decisions taken before the first release; they carry that date.

## Index

| # | Decision | Status |
|---|---|---|
| [0001](0001-extension-service-worker-owns-the-websocket.md) | The extension's service worker owns the WebSocket, not the content script | Accepted |
| [0002](0002-reject-any-origin-but-chrome-extension.md) | Loopback is not authority: reject any Origin that is not a Chrome extension | Accepted |
| [0003](0003-default-port-2395.md) | Default port 2395, configurable on both sides | Accepted |
| [0004](0004-find-controls-by-jsname-never-by-label.md) | Find Meet's controls by jsname, then icon ligature; never by label or position | Accepted |
| [0005](0005-read-state-before-a-set-command.md) | Set-state commands read the current state before clicking | Accepted |
| [0006](0006-zero-network-egress.md) | Zero network egress | Accepted |
| [0007](0007-diagnostics-carry-no-participant-content.md) | Diagnostics and fixtures carry no participant content | Accepted |
| [0008](0008-protocol-examples-copied-never-imported.md) | The wire protocol is pinned by one examples file, copied into both parts | Accepted |
| [0009](0009-no-nodejs-debug-key-in-the-manifest.md) | The plugin manifest never contains a `Nodejs.Debug` key | Accepted |
| [0010](0010-inspector-asks-the-plugin-for-status.md) | The property inspector asks the plugin for status instead of waiting for a push | Accepted |
| [0011](0011-five-test-layers-cheapest-first.md) | Five test layers, cheapest first; real calls stay manual | Accepted |
| [0012](0012-non-goals.md) | Non-goals | Accepted |
