# 0007. Diagnostics and fixtures carry no participant content

**Status:** Accepted · **Date:** 2026-10-29

## Context

When Meet changes, the fix starts from evidence: the popup's **Copy diagnostics** button produces
a report and a page snapshot (a fixture) that end up in bug reports and in this repository. The
page they come from is a live call, full of participants' names, chat messages and the meeting
title.

## Decision

Diagnostics are structural only, built in `chrome-extension/meet-dom.js`:

- **No text, labels or ids.** An icon is reported only from an icon-ligature element whose text has
  the shape of an icon name (`/^[a-z0-9_]{2,40}$/`), never from an element's `textContent`, because
  an element without an icon could hold a participant's name.
- **Fixtures are sanitised by an attribute allowlist.** Any attribute not on the list is removed,
  so an attribute Meet adds later is dropped by default rather than leaked.
- **Fixtures are never hand-edited to add content.** They contain no names, chat or meeting
  content.

## Consequences

- A diagnostics paste is safe to share publicly, and fixtures are safe to commit.
- Some debugging is harder: a fix has to work from structure (`jsname`, roles, aria flags, class
  tokens), never from what a button says. That matches how controls are found anyway
  ([0004](0004-find-controls-by-jsname-never-by-label.md)).
- A denylist (strip known-sensitive attributes) would leak the next new one; keep the allowlist.

## Alternatives rejected

- **Full page HTML.** Contains everyone in the call.
- **A denylist sanitiser.** Fails open.
