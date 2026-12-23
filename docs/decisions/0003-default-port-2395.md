# 0003. Default port 2395, configurable on both sides

**Status:** Accepted · **Date:** 2026-10-29

## Context

Another Google Meet Stream Deck plugin listens on `2394`. Users may have both installed, and two
servers cannot share a port.

## Decision

The default port is **2395**. It is defined once per side, as `DEFAULT_PORT` in
`chrome-extension/protocol.js` and `stream-deck-plugin/src/protocol.ts`, and both values are
pinned by `protocol-examples.json` ([0008](0008-protocol-examples-copied-never-imported.md)). The
user can change it: in the plugin's property inspector (a global setting) and in the extension's
popup. The inspector pages in the plugin's `ui/` also show the number as placeholder text, so a new
default changes them too. No other code hardcodes it.

## Consequences

- Both plugins can run side by side.
- Changing the port on one side only breaks the connection until the other side matches; the
  keys show `No ext` meanwhile rather than failing silently.
- Moving the default back to 2394 reintroduces the clash.

## Alternatives rejected

- **2394.** Clashes with the other plugin.
