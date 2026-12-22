# 0005. Set-state commands read the current state before clicking

**Status:** Accepted · **Date:** 2026-10-29

## Context

Meet's buttons are toggles. A command can be a plain toggle, or an explicit `on` / `off`: a key
whose mode is set to Mute or Unmute instead of Toggle, often used in a Multi Action that must leave
the mic muted whatever it was before. If an explicit
command just clicked, pressing "Mute" twice, or pressing it while the user had already muted in
Meet, would unmute.

## Decision

In `runCommand` (`chrome-extension/meet-dom.js`), an `on` / `off` command first reads the control's
current state:

- already in the requested state → success, **no click**;
- state `unknown` (the state attribute can't be read) → fail, **no click**;
- otherwise → one click.

A plain `toggle` clicks once. Leave clicks Meet's own leave button once and never anything inside
a dialog.

## Consequences

- "Mute" means muted, every time. Repeated presses and Multi Actions are safe.
- When Meet changes how it exposes state, set-commands fail visibly instead of flipping the wrong
  way. Reading state falls back through measured attributes and ends at `unknown`, never a guess.

## Alternatives rejected

- **Always click.** Pressing Mute on a muted mic unmutes it.
- **Track state in the plugin.** The user also clicks in Meet directly; only the page knows the
  truth.
