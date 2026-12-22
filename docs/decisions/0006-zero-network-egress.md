# 0006. Zero network egress

**Status:** Accepted · **Date:** 2026-10-29

## Context

The extension runs inside the user's meetings and can see the call page. The plugin runs on the
user's machine with their Stream Deck. Users, and anyone who reviews the tool before allowing it,
need to be able to verify that nothing about their calls leaves the computer.

## Decision

The only connection either part makes is extension ↔ plugin on `127.0.0.1` (default port 2395,
[0003](0003-default-port-2395.md)). There is no remote URL, CDN, web font, remote script,
telemetry, crash reporting or auto-updater anywhere, property inspectors included: inspector
assets such as `sdpi-components.js` are vendored. The extension's only host permission is
`https://meet.google.com/*`.

The **Start New Meeting** key asks the browser to open a Meet URL (`https://meet.google.com/new`
by default). That is the user's own navigation, the same as typing it.

## Consequences

- The privacy claim is checkable by reading the manifest and grepping for URLs.
- Updates are manual: users install new versions from GitHub Releases.
- The e2e suite routes every `meet.google.com` request to a local fixture and aborts anything
  else, so the tests themselves never reach Google
  ([0011](0011-five-test-layers-cheapest-first.md)).
- Any change that adds an outbound connection breaks this record and needs a new one that
  supersedes it.

## Alternatives rejected

- **An update check or telemetry.** Convenient, but it ends the "nothing leaves the machine"
  guarantee.
- **Loading inspector components from a CDN.** Same reason; vendoring costs a few kilobytes.
