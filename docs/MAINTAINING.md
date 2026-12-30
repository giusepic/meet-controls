# Keeping up with Meet

Meet's page changes without notice, and Google rolls changes out gradually, so two people can see different layouts on the same day. A Meet change touches one file, `chrome-extension/meet-dom.js`, plus a new fixture. The plugin never changes for a DOM fix.

## How controls are found

By `jsname` first, then by icon ligature, never by label or position: [ADR 0004](decisions/0004-find-controls-by-jsname-never-by-label.md) has the rule and the reasons.

- A control in `fallbacks` still works, but its primary locator has broken. Only `missing` means "not found": it shows `Fix` on the key and a warning in the popup.
- **Leave** clicks Meet's own leave button and nothing else. If Meet asks whether to leave or end the call for everyone, the user chooses on screen; the extension never clicks inside a dialog.

## When a key shows `Fix`, or the popup names a missing control

1. **Get the evidence from a live call.** Join a call, open the extension popup and click **Copy diagnostics** (or ask the person who reported it to). The clipboard holds the diagnostics report plus a sanitised fixture.
2. **Save the fixture.** Put the sanitised HTML in `chrome-extension/fixtures/YYYY-MM-DD-<state>.html` (for example `2026-11-03-in-call-chat-moved.html`), and add a matching entry to `chrome-extension/fixtures/expected.json` with the state you expect `readState` to return, including `missing` and `fallbacks`. The test that checks the folder and `expected.json` list the same files will fail until both exist.
3. **Watch the test fail.** From the repo root run `node --test chrome-extension/meet-dom.test.js`. The new fixture should fail for the reason the diagnostics report gave. If it passes, the expected entry is wrong or the problem is elsewhere.
4. **Fix `chrome-extension/meet-dom.js`.** Add or adjust the locator for the failing control. Keep two locators per control where you can. Every control must still pass on every older fixture: both sides of a staged rollout stay supported.
5. **Bump the patch version in both manifests.** `chrome-extension/manifest.json` (`x.y.z`) and the plugin manifest (`x.y.z.0`). A version is never reused for different contents, and the pack script refuses to overwrite.
6. **Run the checks.** `npm run verify:full`.
7. **Pack.** `npm run pack` writes both files to `dist/`. Upload the new extension zip to the Chrome Web Store; once Google approves it, Chrome updates users on its own.

## Copy diagnostics

The report carries an `inventory` of the page's buttons, up to 100 entries (`inventoryTotal` has the full count): tag, `jsname`, `jscontroller`, panel id, aria state flags, icon ligature, region and an image count. Buttons with no `jsname` also report their obfuscated class tokens and their nearest identifiable ancestor. Consecutive identical entries are collapsed with a `count`. Use it to find where a control moved before asking for more samples.

**Privacy rule:** diagnostics and fixtures never carry participant content. Before adding a field, read [ADR 0007](decisions/0007-diagnostics-carry-no-participant-content.md).

## Rules

- **A real export outranks a hand-built fixture.** Files with a date in the name are exports from live
  calls; the others are hand-built. If the two disagree, correct the hand-built one.
- **A controls-bar export has no chat or People button** (both can sit outside the bar), so its
  `expected.json` entry lists them in `missing`. That is expected, not a Meet change.
- **Never delete a fixture without a reason in the commit message.** An old fixture is the only proof that an older Meet layout still works. Retire one deliberately, and say why.
- **Never hand-edit a fixture to add content.** Fixtures contain no names, chat or meeting content.
