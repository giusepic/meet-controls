// Dev tool: rasterises icons-src/*.svg into the .sdPlugin's imgs/ with Electron.
//   npx --yes electron@43.2.0 icons-src/render.cjs      (cwd = stream-deck-plugin/; Electron is not a dependency)
// Each SVG is a white glyph on transparent, 24x24 viewBox. Per action it writes:
//   icon.png 20, icon@2x.png 40   white glyph on transparent (action list)
//   key.png 72, key@2x.png 144    glyph on a dark rounded square (default key image)
// Plus the category icon (28 / 56). The full-colour plugin icon (plugin.svg) is rendered by
// scripts/render-app-icons.mjs at the repo root, with the extension icons.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const imgs = path.join(root, 'com.giuseppedapolito.meetcontrols.sdPlugin', 'imgs');
const actions = ['mic', 'camera', 'hand', 'chat', 'people', 'leave', 'react', 'fullscreen', 'open'];

// [svg name, output path under imgs/ without extension, size, dark square?]
const jobs = [];
for (const n of actions) {
  jobs.push([n, `actions/${n}/icon`, 20, false], [n, `actions/${n}/icon@2x`, 40, false]);
  jobs.push([n, `actions/${n}/key`, 72, true], [n, `actions/${n}/key@2x`, 144, true]);
}
jobs.push(['category', 'plugin/category-icon', 28, false], ['category', 'plugin/category-icon@2x', 56, false]);
async function shot(win, html, size) {
  win.setContentSize(size, size);
  await win.loadURL('data:text/html;base64,' + Buffer.from(html).toString('base64'));
  await new Promise((r) => setTimeout(r, 150));
  const img = await win.webContents.capturePage({ x: 0, y: 0, width: size, height: size });
  return img.resize({ width: size, height: size }).toPNG();
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, transparent: true, frame: false, webPreferences: { offscreen: true } });
  for (const [name, rel, size, dark] of jobs) {
    const svg = fs.readFileSync(path.join(__dirname, name + '.svg'), 'utf8');
    const pad = dark ? Math.round(size * 0.22) : 0;
    const bg = dark ? `background:#202124;border-radius:${Math.round(size * 0.18)}px;` : '';
    const html = `<body style="margin:0;background:transparent"><div style="width:${size}px;height:${size}px;box-sizing:border-box;padding:${pad}px;${bg}">${svg.replace('<svg ', '<svg width="100%" height="100%" ')}</div></body>`;
    const out = path.join(imgs, rel + '.png');
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, await shot(win, html, size));
  }
  app.quit();
});
