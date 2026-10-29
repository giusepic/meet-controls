# Meet Controls: install guide

Meet Controls puts your Google Meet buttons (mic, camera, raise hand, chat and more) on your Stream Deck. It has two parts: a Stream Deck plugin and a small Chrome extension. You need both.

Works on macOS and Windows, in Chrome. Other Chromium-based browsers that load unpacked extensions are not tested.

## Install

1. **Plugin.** Double-click `MeetControls-<version>.streamDeckPlugin`. The Stream Deck app installs it. A "Google Meet" group appears in its action list.
2. **Extension.** Unzip `MeetControls-extension-<version>.zip` into a folder you will keep, for example in your Documents. **Do not put it in Downloads or move it later**: Chrome reads the extension from that folder, so moving or deleting it breaks it.
3. Open `chrome://extensions` in Chrome. Switch on **Developer mode** (top right). Click **Load unpacked** and pick the folder you just unzipped.
4. **Reload any Meet tab that was already open.** A tab opened before you installed the extension has no extension in it until it is reloaded, and its keys show `No call`.
5. Join a Meet call. Drag a key from the "Google Meet" group onto your Stream Deck. It lights up with the live state of the call.

## What the key titles mean

| Title | Meaning | What to do |
|---|---|---|
| `No ext` | The Stream Deck plugin cannot reach the extension. | Check the extension is switched on in `chrome://extensions`. Make sure Chrome is open. If you changed the port, it must be the same in the key's settings and in the extension popup. |
| `Port` | Every key says this: the plugin cannot listen on its port. | Another program is using the port, or an old copy of the plugin is still running. Restart the Stream Deck app, or change the port in the key's settings and in the extension popup. The plugin retries on its own every few seconds. |
| `No call` | The extension is connected, but no Meet tab is in a call. | Join a call. The keys wake up on their own. |
| `Update` | The plugin and the extension are different versions. | Install the newest plugin and extension from the same release, then restart the Stream Deck app. |
| `Fix` | You are in a call, but this key's button was not found. Meet may have changed, or your Meet layout is one the extension has not seen yet (Google rolls changes out gradually). | Send a bug report (see below). The key will work again after an update. |

Leave Call presses Meet's leave button. If Meet asks whether to leave or end the call for everyone, choose on screen.

People is experimental and may show `Fix` on some Meet layouts - send Copy diagnostics if it does.

## Update

1. Unzip the new extension zip.
2. Copy its contents into your existing extension folder, replacing the old files.
3. Open `chrome://extensions` and click the **Reload** (circular arrow) button on the Meet Controls card.
4. Reload any Meet tab that was already open; until then its keys show `No call`.
5. For a new plugin, double-click the new `.streamDeckPlugin` file.

## Something wrong? Send a bug report

1. Join a Meet call so the problem is visible.
2. Click the Meet Controls icon in the Chrome toolbar (use the puzzle-piece menu if it is hidden).
3. Click **Copy diagnostics**.
4. Paste the result into your message. It holds the extension version, your browser version and a cleaned copy of the Meet page layout. It contains no names and no chat or meeting content.
