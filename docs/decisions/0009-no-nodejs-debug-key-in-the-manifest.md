# 0009. The plugin manifest never contains a `Nodejs.Debug` key

**Status:** Accepted · **Date:** 2026-10-29

## Context

Stream Deck's plugin manifest accepts `Nodejs.Debug`. The scaffold suggests it for development,
and its values are easy to misread:

- `"enabled"` or `"break"` open a Node inspector on loopback in **every user's** plugin process.
- **Any other string** is passed to node as raw command-line arguments. `"disabled"`, which looks
  like the safe choice, made node look for a script named `disabled`, and the plugin crash-looped
  within milliseconds of launch. That shipped once. `streamdeck validate` does not catch it.

## Decision

The shipped manifest has no `Nodejs.Debug` key at all; absence is the only safe value.
`stream-deck-plugin/src/wiring.test.ts` asserts it. For a debugging session, add `"enabled"`
locally and never commit it; the `watch` workflow doesn't need it.

## Consequences

- No user ever gets an open inspector port or a crash-looping plugin from this key.
- A debugging edit that is accidentally staged fails the unit tests before it can ship.

## Alternatives rejected

- **`"disabled"`.** Crashes the plugin, as above.
- **Relying on review or `streamdeck validate`.** Neither caught it the first time.
