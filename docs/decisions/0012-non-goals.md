# 0012. Non-goals

**Status:** Accepted · **Date:** 2026-10-29

## Context

Several features look like natural additions. Each was considered and left out, and without a
record each will be proposed again.

## Decision

Meet Controls does **not** do these:

- **Share screen.** Meet's Present button calls `getDisplayMedia`, which needs a real user gesture.
  A synthetic click never opens the screen picker, so the key could only fail. It is excluded
  rather than shipped broken.
- **Platforms other than Google Meet.** Every locator and fixture is Meet-specific.
- **Browsers other than Chrome / Chromium.** The extension is Manifest V3 and relies on Chrome's
  extension origin and APIs ([0001](0001-extension-service-worker-owns-the-websocket.md)).
- **Linux.** The Stream Deck app runs on macOS and Windows only.
- **Dials and the touch strip** (Stream Deck +). Keys only.
- **Auto-joining a meeting.** Start New Meeting opens a URL and nothing more; the user joins.

## Consequences

- A request for one of these is answered by this record. Reopening one means a new record that
  supersedes this one, with the blocking reason addressed (for share screen: a way to get a real
  user gesture).

## Alternatives rejected

- **Shipping share screen anyway** with an explanatory error. A key that never works is worse than
  no key.
