# 0008. The wire protocol is pinned by one examples file, copied into both parts

**Status:** Accepted · **Date:** 2026-10-29

## Context

The extension (plain JavaScript, loaded unpacked by Chrome) and the plugin (TypeScript, bundled by
Rollup for Stream Deck) exchange JSON messages. Each ships on its own: the extension zip cannot
reach into the plugin's folder, and the plugin bundle cannot import from the extension's. They
still have to agree on every message.

## Decision

`protocol-examples.json` is the contract: valid and invalid examples of every message in both
directions, plus the default port and protocol version. It exists twice, **byte-identical**:
`chrome-extension/protocol-examples.json` and `stream-deck-plugin/src/protocol-examples.json`.
Each side validates every example with its own parser (`protocol.js` / `protocol.ts`), and
`stream-deck-plugin/src/protocol.test.ts` fails if the two copies differ.

Neither part imports anything from the other's folder. The one exception is the e2e suite, which
loads the unpacked extension by file path.

## Consequences

- Each folder builds and ships on its own.
- A protocol change edits both copies in the same commit; the drift test catches a forgotten one.
- The parsers are written twice, on purpose, and both are held to the same examples.

## Alternatives rejected

- **A shared module imported by both.** Couples two independently packaged artifacts and needs a
  build step for the extension, which today ships as plain files.
- **No contract file.** The two parsers would drift silently.
