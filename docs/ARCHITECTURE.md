# Architecture

Meet Controls drives Google Meet's call controls from an Elgato Stream Deck. It is two programs on
one machine that talk over a loopback WebSocket: nothing else is connected to anything
([ADR 0006](decisions/0006-zero-network-egress.md)).

```
 Stream Deck app                              Chrome
┌──────────────────────┐   ws://127.0.0.1   ┌──────────────────────────────────────┐
│ stream-deck-plugin/  │◄──────2395─────────│ chrome-extension/                    │
│ keys, router, server │   commands ▼       │ service worker ◄─port─► content      │
└──────────────────────┘   state ▲          │ (socket, tabs)          script       │
                                            │                         + meet-dom.js│
                                            └──────────────────────────────┬───────┘
                                                                           ▼
                                                                    Meet page (DOM)
```

## Parts

| Part | Owns |
|---|---|
| Plugin (`stream-deck-plugin/src/`, entry `plugin.ts`) | The server, the key faces, key and port settings, choosing which browser gets a command |
| Service worker (`background.js`) | The one socket ([ADR 0001](decisions/0001-extension-service-worker-owns-the-websocket.md)), choosing which Meet tab gets a command, anything that acts on a tab or window |
| Content script (`content.js`) | The bridge: watches the page, posts state, runs commands |
| `meet-dom.js` | Every Meet selector and state rule, diagnostics and the fixture sanitiser. It takes a `Document` and touches nothing else |
| Popup (`popup.js`) | Connection status, port, **Copy diagnostics**; a view over the worker |

Neither side imports from the other. They share a contract, not code
([ADR 0008](decisions/0008-protocol-examples-copied-never-imported.md)).

## Vocabulary

- **Control:** something in Meet a key drives: `mic`, `camera`, `hand`, `chat`, `people`, `leave`,
  `react`, `fullscreen`. Start New Meeting is a key but not a control: the plugin opens the URL
  itself and needs no extension.
- **Toggle state:** `on`, `off` or `unknown`, for `mic`, `camera` and `hand` only.
- **Missing / fallback:** a control neither locator finds, or one only the second locator finds.
- **Target:** the Meet tab, or the browser, that receives the next command.

## How a press travels

1. The key builds a command from its settings and the router sends it to the target browser.
2. The worker forwards it to the target tab. `fullscreen` stops here: it is the browser window's
   full screen, because Meet's own needs a real user gesture.
3. For `chat`, the worker first brings the call tab and window forward, and tells the page whether
   the call was already in front. In front with chat open, the key closes chat; otherwise it opens
   it if needed and focuses the message box.
4. The content script runs the command in `meet-dom.js` and posts the result, then the new state.
5. A failed or unanswered command (2 s) shows the key's alert.

State flows the other way without being asked for: a `MutationObserver` re-reads the page, and only
changes are sent.

**Targets.** The worker picks the in-call tab focused most recently, else the most recently focused
Meet tab. The router picks, among connected browsers, the one that most recently reported being in
a call, else the last to say hello.

## Contracts

`chrome-extension/protocol-examples.json` holds valid and invalid examples of every message, and is
the exact contract. JSON, one message per frame:

| Direction | Message |
|---|---|
| extension → plugin | `hello` (protocol version, extension version), always first |
| extension → plugin | `state`: `inCall`, `mic`, `camera`, `hand`, `missing[]` |
| extension → plugin | `result`: `id`, `ok`, and `reason` when not ok |
| extension → plugin | `ping` (every 20 s), answered by `pong` |
| plugin → extension | `command`: `id`, `control`, `op` (`toggle`/`on`/`off`, required for toggle-state controls), `emoji` for `react` |

A browser whose protocol version differs is `outdated` and gets no commands.

The server accepts only `chrome-extension://` origins
([ADR 0002](decisions/0002-reject-any-origin-but-chrome-extension.md)). The port is a setting on
both sides ([ADR 0003](decisions/0003-default-port-2395.md)); while the plugin can't listen on it,
keys show `Port` and it retries. The property inspector pulls its status line
([ADR 0010](decisions/0010-inspector-asks-the-plugin-for-status.md)).

## Reading and driving Meet

Each control has a `jsname` locator and an icon-ligature fallback
([ADR 0004](decisions/0004-find-controls-by-jsname-never-by-label.md)). `on` and `off` read the
state before clicking ([ADR 0005](decisions/0005-read-state-before-a-set-command.md)). The page
counts as in a call when the leave button is found. The fix procedure when Meet changes is in
[MAINTAINING.md](MAINTAINING.md).

## Measured behaviour

Facts about Meet's page, measured on live calls in Chrome 156. Meet's names are obfuscated and can
change with any build. Measure again with the popup's **Copy diagnostics**, whose inventory lists
each button's `jsname`, attributes, icon, image count and (without a `jsname`) class tokens, up to
100 entries.

**Mic and camera** state is `data-is-muted` on the button.

**Raised hand is a class change, not ARIA.** `button[jsname="FpSaz"]` has no `aria-pressed` and
keeps the `back_hand` icon. Raised, its classes include `HlOR8e`; lowered, `aLTxue` (Meet's neutral
button style). With neither, and no `aria-pressed`, the state is `unknown`. A host lowering your
hand changes nothing but the class, so the observer watches `class`.

**People is the avatar-and-count pill** at the top right, outside the controls bar: a
`div[role="button"]` under `[jscontroller="YPfzL"]`, with no icon and no open or closed state. Its
siblings are the same kind of div (transcript indicator `speech_to_text`, raised-hands chip
`front_hand`, Gemini notes `pen_spark`), so it is told apart by containing an `<img>` and no icon.
Icons come in two font classes, `google-symbols` and `google-material-icons`.

**Chat.** The button is `[jsname="A5il2e"][data-panel-id="2"]` with `aria-expanded="true"` while the
panel is open. The message box is `textarea[jsname="YPqjbf"]` inside the panel container, which
also carries `data-panel-id="2"` and holds a `contenteditable` combobox that is not the message box.

**Reaction tray.** `button[jsname="G0pghc"]` has `aria-expanded="false"` while closed. Meet may
close the tray by itself after a reaction, and clicking then reopens it, so the attribute is read
again before the closing click.

## Known limits

- Keys can show stale state while the Meet tab is hidden behind another tab. Commands still work.
- Bringing Meet forward from another app is confirmed on macOS only.
- The hand rule depends on two build class names; when they change the key greys out, it never
  shows a wrong state.
- What Meet controls are deliberately left alone: [ADR 0012](decisions/0012-non-goals.md).
