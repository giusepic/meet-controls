# 0010. The property inspector asks the plugin for status instead of waiting for a push

**Status:** Accepted · **Date:** 2026-10-29

## Context

Each key's property inspector shows a connection status line ("Connected", "No extension"…). The
natural way is for the plugin to push it with `streamDeck.ui.sendToPropertyInspector`. But the
plugin cannot know when the inspector page has loaded and subscribed: a push sent before that is
silently lost, and there is no reliable event to wait for. In practice the status stayed on
"Checking..." forever.

## Decision

The inspector pulls. `ui/status.js` sends `getStatus` as soon as it has subscribed and again every
3 seconds; the plugin answers through `ui.onSendToPlugin` with the current status. The plugin still
pushes on every change, but only as a faster path: nothing depends on a push arriving. If no
message arrives for 6 seconds, the page shows "Plugin not responding — restart Stream Deck". The
message shapes live in one pure module, `stream-deck-plugin/src/inspector.ts`, which is
unit-tested.

## Consequences

- The status line is never stuck: it is either current or honestly says the plugin is silent.
- A dead or hung plugin is visible to the user, which a push-only model could never show.
- The cost is a small message every 3 seconds while an inspector is open, and only then.

## Alternatives rejected

- **Push only.** Lost whenever the inspector isn't ready yet.
