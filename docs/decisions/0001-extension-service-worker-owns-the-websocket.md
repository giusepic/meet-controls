# 0001. The extension's service worker owns the WebSocket, not the content script

**Status:** Accepted · **Date:** 2026-10-29

## Context

The extension has to talk to the plugin's WebSocket server on `127.0.0.1`. The content script runs
inside the Meet page, so it is the obvious place to open the socket, but a content script's
connections carry the page's origin (`https://meet.google.com`). Two things follow:

- The plugin could not tell the extension apart from any website, so it could not refuse other
  pages ([0002](0002-reject-any-origin-but-chrome-extension.md)).
- Chrome's Local Network Access rules block public pages from reaching loopback. A socket opened
  from the page context is exposed to that blocking; the extension's own origin is exempt.

## Decision

The background service worker (`chrome-extension/background.js`, via `connection.js`) opens and
owns the single WebSocket. Its connections carry the `chrome-extension://<id>` origin. Each Meet
tab's content script connects to the worker over a `chrome.runtime` port (`meet-tab`) and never
touches the network.

## Consequences

- The plugin can reject every origin except `chrome-extension://`, which is what keeps web pages
  from driving the call.
- One socket serves all Meet tabs; the worker routes commands to the right tab.
- MV3 service workers can be suspended. The keepalive ping and backoff reconnect live in
  `connection.js` and are tested against fake sockets and timers.
- Moving the socket into the content script reopens both problems above.

## Alternatives rejected

- **Socket in the content script.** Page origin, Local Network Access blocking.
