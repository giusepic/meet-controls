# 0011. Five test layers, cheapest first; real calls stay manual

**Status:** Accepted · **Date:** 2026-10-29

## Context

The product depends on two things nobody controls: Meet's page, which changes without notice, and
the Stream Deck app. Testing against a live call is slow, needs accounts and hardware, and would
send traffic to Google ([0006](0006-zero-network-egress.md)). Most failures can be caught far
earlier and far cheaper.

## Decision

Five automated layers, each cheaper than the next:

1. **Locators × fixtures.** Every control on every saved Meet fixture, against
   `chrome-extension/fixtures/expected.json`. Old fixtures are never deleted without a reason: they
   prove older layouts still work.
2. **Protocol contract.** Both sides parse every example in `protocol-examples.json`
   ([0008](0008-protocol-examples-copied-never-imported.md)).
3. **Extension background logic** against fake sockets and fake timers (reconnects, tab routing).
4. **The real plugin server** on an ephemeral port: origin rejection, the `127.0.0.1` bind,
   routing, timeouts.
5. **End to end in real Chromium** with the real unpacked extension and the real plugin server.
   Every `meet.google.com` request is fulfilled from a local fixture page and everything else is
   aborted, so nothing reaches Google.

Testing on a real call with real hardware stays manual, before a release.

## Consequences

- `npm run test` runs layers 1–4 in seconds; `npm run test:e2e` runs layer 5 and comes before
  every pack.
- A Meet DOM fix starts by adding a fixture and watching it fail (`docs/MAINTAINING.md`).
- The suite can't prove the current live Meet works; that is what the diagnostics and the manual
  check are for.

## Alternatives rejected

- **Automated tests against live Meet.** Flaky, needs accounts, and breaks zero egress.
