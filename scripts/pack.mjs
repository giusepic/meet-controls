// Packs the two Meet Controls deliverables into dist/:
//   MeetControls-<version>.streamDeckPlugin       (via the plugin's own @elgato/cli, which also validates the manifest)
//   MeetControls-extension-<version>.zip          (the unpacked Chrome extension, minus dev-only files)
//
// Rules: both manifests carry the same version (the plugin's is the same three
// parts plus a trailing .0); an existing artifact of that version is never
// overwritten — a version is never reused for different contents.
// Both artifacts are built in a scratch directory and moved into dist/ only
// once BOTH exist, so a failed run leaves dist/ exactly as it found it.
// macOS is the packing host (uses the system `zip`). No shell strings: every
// child process gets an argument array.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const extDir = join(root, 'chrome-extension');
const pluginDir = join(root, 'stream-deck-plugin');
const sdPlugin = join(pluginDir, 'com.giuseppedapolito.meetcontrols.sdPlugin');
const manifestPath = join(sdPlugin, 'manifest.json');
const outDir = join(root, 'dist');

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

function size(path) {
  const bytes = statSync(path).size;
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${(bytes / 1024).toFixed(1)} KB`;
}

// Throws on any problem; the single catch at the bottom prints it and exits
// AFTER every `finally` has run (process.exit would skip them).
function pack() {
  // 1. Versions agree, including the plugin's fourth part.
  const extVersion = readJson(join(extDir, 'manifest.json')).version;
  const pluginVersion = String(readJson(manifestPath).Version);
  if (!/^\d+\.\d+\.\d+$/.test(extVersion) || pluginVersion !== `${extVersion}.0`) {
    throw new Error(`version mismatch: extension manifest says "${extVersion}", plugin manifest says "${pluginVersion}" (expected "${extVersion}.0"). Bump both together.`);
  }

  const pluginOut = join(outDir, `MeetControls-${extVersion}.streamDeckPlugin`);
  const extOut = join(outDir, `MeetControls-extension-${extVersion}.zip`);

  // 2. Never overwrite an artifact of the same version.
  for (const target of [pluginOut, extOut]) {
    if (existsSync(target)) {
      throw new Error(
        `${target} already exists. A version is never reused for different contents.\n` +
          `  - If ${extVersion} was already handed out: bump the version in BOTH manifests, then pack again.\n` +
          `  - If it is a leftover from a failed or test run that nobody received: delete dist/ and pack again.`,
      );
    }
  }

  const cli = join(pluginDir, 'node_modules', '.bin', 'streamdeck');
  if (!existsSync(cli)) throw new Error('stream-deck-plugin/node_modules is missing. Run: npm install');

  // 3. Build the plugin.
  console.log('meet-pack: building the plugin');
  execFileSync('npm', ['--prefix', pluginDir, 'run', 'build'], { stdio: 'inherit' });

  // `streamdeck pack` reformats the manifest in place (whitespace only). Put the
  // tracked file back byte for byte so packing never dirties the working tree.
  const manifestBefore = readFileSync(manifestPath);
  const scratch = mkdtempSync(join(tmpdir(), 'meet-pack-'));
  try {
    execFileSync(cli, ['pack', sdPlugin, '-o', scratch, '--no-update-check'], { stdio: 'inherit' });
    const made = readdirSync(scratch).filter((name) => name.endsWith('.streamDeckPlugin'));
    if (made.length !== 1) throw new Error(`expected exactly one .streamDeckPlugin from the CLI, found ${made.length}`);
    const pluginTmp = join(scratch, `MeetControls-${extVersion}.streamDeckPlugin`);
    renameSync(join(scratch, made[0]), pluginTmp);

    // 4. Zip the extension without its dev-only files (into scratch too).
    const extTmp = join(scratch, `MeetControls-extension-${extVersion}.zip`);
    execFileSync(
      'zip',
      ['-q', '-r', '-X', extTmp, '.', '-x', 'package.json', '*.test.js', 'fixtures/*', 'MAINTAINING.md', '*.DS_Store', 'icons/icon.svg', 'icons/toolbar.svg'],
      { cwd: extDir, stdio: 'inherit' },
    );

    // 5. Both exist: only now touch dist/.
    mkdirSync(outDir, { recursive: true });
    renameSync(pluginTmp, pluginOut);
    renameSync(extTmp, extOut);
  } finally {
    writeFileSync(manifestPath, manifestBefore);
    rmSync(scratch, { recursive: true, force: true });
  }

  console.log('');
  console.log(`meet-pack: ${pluginOut} (${size(pluginOut)})`);
  console.log(`meet-pack: ${extOut} (${size(extOut)})`);
}

try {
  pack();
} catch (error) {
  console.error(`meet-pack: ${error.message}`);
  process.exit(1);
}
