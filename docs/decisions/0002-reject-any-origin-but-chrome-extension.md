# 0002. Loopback is not authority: reject any Origin that is not a Chrome extension

**Status:** Accepted · **Date:** 2026-10-29

## Context

The plugin's WebSocket server binds to `127.0.0.1`. That decides who can *reach* it, not who may
*use* it: any web page open in any browser on the machine can open `ws://127.0.0.1:<port>`.
Without a check, a page could mute, unmute or hang up the user's call.

## Decision

`stream-deck-plugin/src/server.ts` accepts a connection only when its `Origin` header starts with
`chrome-extension://`. Anything else gets `403` during the handshake, **including a missing
`Origin`**. The server binds to `127.0.0.1`, never `0.0.0.0`.

The check is on the scheme only, not a pinned extension id: an unpacked extension's id is derived
from its install path, so it differs on every machine.

## Consequences

- Web pages cannot drive the call. The extension can, because its service worker owns the socket
  ([0001](0001-extension-service-worker-owns-the-websocket.md)).
- Any other installed Chrome extension could still connect. That is accepted: an extension already
  runs with far more power over the browser than this socket grants.
- This is not authentication. A local native process that forges the header is still obeyed.
- `server.test.ts` pins the behaviour: page origins, foreign origins and a missing origin all get
  `403`, and the bind address is checked.

## Alternatives rejected

- **No check ("it's only loopback").** Any web page could control the call.
- **Pinning one extension id.** Breaks every unpacked install but the one it was pinned for.
