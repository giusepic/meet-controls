// Reads the decorated files as text: a decorated file can never be imported under type stripping.
import { test } from 'node:test';
import assert from 'node:assert';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const SD = join(ROOT, 'com.giuseppedapolito.meetcontrols.sdPlugin');
const PREFIX = 'com.giuseppedapolito.meetcontrols.';
const NAMES = ['mic', 'camera', 'hand', 'chat', 'people', 'leave', 'react', 'fullscreen', 'open'];

type ManifestAction = { UUID: string; Icon: string; PropertyInspectorPath: string; States: { Image: string }[] };
const manifest = JSON.parse(readFileSync(join(SD, 'manifest.json'), 'utf8'));
const read = (...p: string[]) => readFileSync(join(...p), 'utf8');
const actions: ManifestAction[] = manifest.Actions;

test('the manifest declares exactly these actions', () => {
    assert.deepEqual(actions.map((a) => a.UUID).sort(), NAMES.map((n) => PREFIX + n).sort());
});

test('every @action UUID matches the manifest', () => {
    for (const name of NAMES) {
        const src = read(ROOT, 'src', 'actions', `${name}.ts`);
        const m = src.match(/@action\(\{\s*UUID:\s*["']([^"']+)["']/);
        assert.ok(m, `${name}.ts has no @action UUID`);
        assert.equal(m[1], PREFIX + name);
        assert.ok(actions.some((a) => a.UUID === m[1]));
    }
});

test('every action is registered in plugin.ts', () => {
    const src = read(ROOT, 'src', 'plugin.ts');
    for (const name of NAMES) {
        const cls = read(ROOT, 'src', 'actions', `${name}.ts`).match(/export class (\w+)/);
        assert.ok(cls, `${name}.ts exports no class`);
        assert.match(src, new RegExp(`registerAction\\(new ${cls[1]}\\(\\)\\)`), `${cls[1]} not registered`);
    }
});

test('the shipped manifest has no Nodejs.Debug key at all', () => {
    // "enabled"/"break" open a Node inspector on loopback in every user's plugin process. Any OTHER
    // string is passed to node as raw command-line arguments, so "disabled" makes node look for a script
    // called `disabled` and the plugin dies on launch (measured 2026-10-29). The only safe value is absence.
    // ADR 0009.
    assert.equal(manifest.Nodejs.Debug, undefined);
});

test('no action offers the user a title field', () => {
    // The plugin owns the title: it writes transient "No ext"/"No call" labels and resets them with setTitle().
    for (const a of manifest.Actions) assert.equal(a.UserTitleEnabled, false, a.UUID);
});

test('the open action is labelled Start New Meeting', () => {
    assert.equal(manifest.Actions.find((a: ManifestAction) => a.UUID === PREFIX + 'open').Name, 'Start New Meeting');
});

test('every PropertyInspectorPath exists', () => {
    for (const a of actions) assert.ok(existsSync(join(SD, a.PropertyInspectorPath)), a.PropertyInspectorPath);
});

test('every inspector loads sdpi-components.js locally, has the port field and no http(s) URL', () => {
    const paths = [...new Set(actions.map((a) => a.PropertyInspectorPath))];
    assert.ok(paths.length >= 5);
    for (const p of paths) {
        const html = read(SD, p);
        assert.match(html, /<script src="\.\.\/ui\/sdpi-components\.js"><\/script>/, p);
        assert.doesNotMatch(html, /https?:\/\//i, p);
        assert.match(html, /setting="port"\s+global/, `${p} lacks the global port field`);
        assert.match(html, /id="status"/, `${p} lacks the status line`);
        assert.match(html, /<script src="\.\.\/ui\/status\.js"><\/script>/, `${p} does not load the shared status.js`);
        assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/i, `${p} has an inline script; status wiring lives in ui/status.js`);
    }
});

test('ui/status.js is local, speaks the same events as inspector.ts, and has no URL', () => {
    const js = read(SD, 'ui', 'status.js');
    assert.doesNotMatch(js, /https?:\/\//i);
    const ts = read(ROOT, 'src', 'inspector.ts');
    for (const name of ['STATUS_EVENT', 'REQUEST_EVENT']) {
        const value = ts.match(new RegExp(`${name} = '([^']+)'`));
        assert.ok(value, name);
        assert.ok(js.includes(`'${value[1]}'`), `status.js does not use '${value[1]}'`);
    }
    assert.match(js, /send\('sendToPlugin'/);
    assert.match(read(ROOT, 'src', 'plugin.ts'), /ui\.onSendToPlugin/);
});

test('every manifest image exists as .png and @2x.png', () => {
    const refs = new Set<string>([manifest.Icon, manifest.CategoryIcon]);
    for (const a of actions) {
        refs.add(a.Icon);
        for (const s of a.States) refs.add(s.Image);
    }
    for (const ref of refs) {
        assert.ok(existsSync(join(SD, `${ref}.png`)), `${ref}.png`);
        assert.ok(existsSync(join(SD, `${ref}@2x.png`)), `${ref}@2x.png`);
    }
});
