# Meet Controls

Google Meet's call controls on a Stream Deck: microphone, camera, raise hand, chat, people,
leave, reactions, full screen and start new meeting, with keys that show the live state of the
call.

Two parts, both needed:

- **`meet-plugin/`** — the Stream Deck plugin. Runs a WebSocket server on loopback (default port
  2395).
- **`meet-extension/`** — an unpacked Chrome extension that connects to the plugin, reads the Meet
  page and clicks its buttons.

Nothing leaves the machine: the only connection is extension ↔ plugin on `127.0.0.1`.

## Install

End users: see [`meet-extension/INSTALL.md`](meet-extension/INSTALL.md), which also ships inside
the extension zip. Developers linking the plugin to their own deck: see
[`meet-plugin/README.md`](meet-plugin/README.md).

## Develop

Node version is pinned in `.nvmrc` (`nvm use`).

```bash
npm install        # root test dependency (jsdom) + the plugin's dependencies
npm run test       # extension + plugin unit tests
npm run test:e2e   # the real extension in Chromium against the plugin (needs `npx playwright install chromium` once)
npm run pack       # write the .streamDeckPlugin and the extension zip to dist/
```

`npm run pack` refuses to overwrite an existing version. Both manifests carry the same version
(`x.y.z` in the extension, `x.y.z.0` in the plugin); bump both together.

When Google changes the Meet page, follow
[`meet-extension/MAINTAINING.md`](meet-extension/MAINTAINING.md).

## License

MIT, see [`LICENSE`](LICENSE).
