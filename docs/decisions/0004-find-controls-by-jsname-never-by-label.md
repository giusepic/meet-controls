# 0004. Find Meet's controls by jsname, then icon ligature; never by label or position

**Status:** Accepted · **Date:** 2026-10-29

## Context

The extension has to find Meet's buttons (mic, camera, hand, chat…) in a page Google changes
without notice and rolls out gradually, so two users can see different layouts on the same day.
The obvious handles are fragile in different ways:

- `aria-label` and visible text change with the user's UI language.
- Position in the toolbar changes with layout, window width and feature rollouts.

## Decision

Every control in `chrome-extension/meet-dom.js` has two independent locators:

1. **Primary:** Meet's `jsname` attribute (sometimes with a role or panel id).
2. **Fallback:** the Material Symbols icon ligature inside the button (`mic`, `videocam`,
   `call_end`…), which Meet renders in English in every UI language, searched only inside the
   call-controls bar. **Leave** is the exception: the bar is located from the leave button, so its
   fallback searches the whole page, skipping dialogs.

Labels, text and positions are never used. A control found only by its fallback is reported in
`fallbacks` (it still works, but its primary broke); a control found by neither is `missing` and
its key shows `Fix`.

## Consequences

- One Meet redesign usually breaks one locator, not both, so keys keep working while a fix is made.
- Not finding a button is a visible, recoverable state. Clicking the wrong button (say, Leave
  instead of Mute) is not recoverable, which is why no guess-by-position exists.
- Every locator change is proven against every saved fixture; the fix procedure is in
  `docs/MAINTAINING.md`.

## Alternatives rejected

- **`aria-label` matching.** Breaks for every non-English user.
- **Toolbar position.** Silently clicks the wrong control after a layout change.
