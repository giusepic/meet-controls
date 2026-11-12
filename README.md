<h1 align="center">
  <img src="meet-extension/icons/icon-128.png" width="64" height="64" alt="">
  <br>
  Meet Controls
</h1>

---

<p align="center">Control Google Meet from your Stream Deck.</p>

<p align="center">
  <img src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows-38587a" alt="Platform: macOS and Windows">
  <img src="https://img.shields.io/badge/browser-Chrome-135f9c" alt="Browser: Chrome">
  <a href="https://www.savethechildren.net/"><img src="https://img.shields.io/badge/donate-Save%20the%20Children-c8202f" alt="Donate: Save the Children"></a>
</p>

<p align="center">
  <a href="#key-features">Key Features</a> ·
  <a href="#install--first-use">Install &amp; First Use</a> ·
  <a href="#how-it-works">How It Works</a> ·
  <a href="#roadmap">Roadmap</a> ·
  <a href="#license">License</a>
</p>

<p align="center">
  <img src="docs/readme/meet-controls-demo.gif" width="720" alt="On a Stream Deck, the red microphone key turns dark as the mic unmutes, the raise-hand key turns blue, and a press on the thumbs-up key sends a reaction to the call.">
</p>

## Key Features

<table cellpadding="8" cellspacing="0">
  <tbody>
    <tr valign="top">
      <td align="center" width="112" nowrap>
        <img src="docs/readme/mic-on.svg" width="30" height="33" alt="Mic on" title="Mic on">
        <img src="docs/readme/camera-on.svg" width="30" height="33" alt="Camera on" title="Camera on">
        <img src="docs/readme/hand-lowered.svg" width="30" height="33" alt="Hand lowered" title="Hand lowered">
        <br>
        <img src="docs/readme/mic-muted.svg" width="30" height="30" alt="Mic muted" title="Mic muted">
        <img src="docs/readme/camera-off.svg" width="30" height="30" alt="Camera off" title="Camera off">
        <img src="docs/readme/hand-raised.svg" width="30" height="30" alt="Hand raised" title="Hand raised">
      </td>
      <td>
        <strong>See your call state at a glance</strong><br>
        Mute, switch off your camera, or raise your hand without switching to Meet. The keys update to show the live state.
      </td>
    </tr>
    <tr valign="top">
      <td align="center" nowrap>
        <img src="meet-plugin/com.giuseppedapolito.meetcontrols.sdPlugin/imgs/actions/chat/key@2x.png" width="30" height="30" alt="Chat">
        <img src="meet-plugin/com.giuseppedapolito.meetcontrols.sdPlugin/imgs/actions/react/key@2x.png" width="30" height="30" alt="Reaction">
        <img src="meet-plugin/com.giuseppedapolito.meetcontrols.sdPlugin/imgs/actions/people/key@2x.png" width="30" height="30" alt="People">
      </td>
      <td>
        <strong>Go straight to the conversation</strong><br>
        Press Chat to bring Meet forward and put the cursor in the message box. Send an emoji reaction you choose or open the participant list.
      </td>
    </tr>
    <tr valign="top">
      <td align="center" nowrap>
        <img src="meet-plugin/com.giuseppedapolito.meetcontrols.sdPlugin/imgs/actions/open/key@2x.png" width="30" height="30" alt="Start new meeting">
        <img src="meet-plugin/com.giuseppedapolito.meetcontrols.sdPlugin/imgs/actions/fullscreen/key@2x.png" width="30" height="30" alt="Full screen">
        <img src="meet-plugin/com.giuseppedapolito.meetcontrols.sdPlugin/imgs/actions/leave/key@2x.png" width="30" height="30" alt="Leave call">
      </td>
      <td>
        <strong>Manage the call from your deck</strong><br>
        Start a new meeting, toggle full screen for the Meet window, or leave the call. All controls work even when Meet is in the background.
      </td>
    </tr>
  </tbody>
</table>

## Install & First Use

### Install from the marketplaces (recommended)

You need both parts. Install the [Stream Deck plugin from Elgato Marketplace](https://example.com/stream-deck-marketplace) and the [Chrome extension from the Chrome Web Store](https://example.com/chrome-web-store).

### Install manually

- **Download the packages.** Get `MeetControls-<version>.streamDeckPlugin` and `MeetControls-extension-<version>.zip` from the same [GitHub release](https://github.com/giusepic/meet-controls/releases), when available.
- **Build from source.** Clone the repo. With Node.js 24 and `zip` installed, run `npm install` and `npm run pack` from the repo root. Both packages go in `dist/`.

1. Double-click the `.streamDeckPlugin` file to install it in Stream Deck.
2. Unzip the extension into a folder you’ll keep. In Chrome, open `chrome://extensions`, turn on **Developer mode**, then click **Load unpacked** and select that folder.

### First use

Reload any Meet tabs you already had open, then join a call. In the Stream Deck app, drag **Mic** from the **Google Meet** action group onto a key. Press it to toggle mute and watch the key update. See the [installation and troubleshooting guide](meet-extension/INSTALL.md) if you get stuck.

## How It Works

<p align="center">
  <img src="docs/readme/meet-controls-flow.svg" width="640" alt="Call commands go from the Stream Deck plugin through the Chrome extension to the Google Meet tab. Call state flows back the other way.">
</p>

1. **Press a key.** When you press Mic, the Stream Deck plugin sends a command to the Chrome extension. The extension toggles mute in your Meet tab while you keep working in another window.
2. **See the result on your deck.** The extension watches the Meet tab and sends state changes back to the plugin. The mic, camera, and raise-hand keys update even when you change those controls directly in Meet.

The plugin and extension connect directly over a local WebSocket on `127.0.0.1` (port `2395` by default). The commands and control state they exchange stay on your computer.

## Roadmap

Here’s what’s planned for Meet Controls.

- **Push-to-talk.** Hold the key to unmute your mic. Release it to mute again.
- **Live counts on keys.** See how many unread chat messages, participants, and raised hands there are at a glance.
- **Call timer key.** See how long you’ve been in the current call.

## License

Meet Controls is released under the [MIT License](LICENSE). You can use, modify, and redistribute the software, including for commercial purposes. Include the original copyright and permission notices in all copies or substantial portions of the software.

Copyright © 2026 Giuseppe d'Apolito. The software is provided as is, without warranty.
