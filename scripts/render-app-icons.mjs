// Dev tool: rasterises the full-colour app icons with the Chromium the e2e tests already use.
//   node scripts/render-app-icons.mjs      (from the repo root, after npm install)
// Sources and outputs:
//   chrome-extension/icons/icon.svg     -> icon-16/48/128.png  (manifest "icons": Chrome Web Store,
//                                           chrome://extensions, README header)
//   chrome-extension/icons/toolbar.svg  -> toolbar-16/32.png   (manifest "action": the toolbar button)
//   stream-deck-plugin/icons-src/plugin.svg -> imgs/plugin/marketplace.png 256, @2x 512 (Stream Deck app)
// The action and category glyphs stay with stream-deck-plugin/icons-src/render.cjs.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(root, 'stream-deck-plugin', 'package.json'));
const { chromium } = require('playwright');

const ext = path.join(root, 'chrome-extension', 'icons');
const plugin = path.join(root, 'stream-deck-plugin');
const imgs = path.join(plugin, 'com.giuseppedapolito.meetcontrols.sdPlugin', 'imgs', 'plugin');

// [source svg, output png, size]
const jobs = [
    [path.join(ext, 'icon.svg'), path.join(ext, 'icon-16.png'), 16],
    [path.join(ext, 'icon.svg'), path.join(ext, 'icon-48.png'), 48],
    [path.join(ext, 'icon.svg'), path.join(ext, 'icon-128.png'), 128],
    [path.join(ext, 'toolbar.svg'), path.join(ext, 'toolbar-16.png'), 16],
    [path.join(ext, 'toolbar.svg'), path.join(ext, 'toolbar-32.png'), 32],
    [path.join(plugin, 'icons-src', 'plugin.svg'), path.join(imgs, 'marketplace.png'), 256],
    [path.join(plugin, 'icons-src', 'plugin.svg'), path.join(imgs, 'marketplace@2x.png'), 512],
];

const browser = await chromium.launch({ channel: 'chromium' });
const page = await browser.newPage();
for (const [src, out, size] of jobs) {
    const svg = fs.readFileSync(src, 'utf8').replace('<svg ', `<svg width="${size}" height="${size}" `);
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<body style="margin:0;background:transparent">${svg}</body>`);
    fs.writeFileSync(out, await page.locator('svg').screenshot({ omitBackground: true }));
    console.log(`${path.relative(root, out)}  ${size}px`);
}
await browser.close();
