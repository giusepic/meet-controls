import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { buildCommand, openUrl, statusLine } from './settings.ts';
import type { ActionName } from './keystate.ts';

test('mic: toggle by default, mute is off, unmute is on', () => {
    assert.deepEqual(buildCommand('mic', {}), { control: 'mic', op: 'toggle' });
    assert.deepEqual(buildCommand('mic', { mode: 'toggle' }), { control: 'mic', op: 'toggle' });
    assert.deepEqual(buildCommand('mic', { mode: 'mute' }), { control: 'mic', op: 'off' });
    assert.deepEqual(buildCommand('mic', { mode: 'unmute' }), { control: 'mic', op: 'on' });
    assert.deepEqual(buildCommand('mic', { mode: 'bogus' }), { control: 'mic', op: 'toggle' });
    assert.deepEqual(buildCommand('mic', { mode: 5 }), { control: 'mic', op: 'toggle' });
});

test('camera: toggle by default, off and on map directly', () => {
    assert.deepEqual(buildCommand('camera', {}), { control: 'camera', op: 'toggle' });
    assert.deepEqual(buildCommand('camera', { mode: 'off' }), { control: 'camera', op: 'off' });
    assert.deepEqual(buildCommand('camera', { mode: 'on' }), { control: 'camera', op: 'on' });
    assert.deepEqual(buildCommand('camera', { mode: 'toggle' }), { control: 'camera', op: 'toggle' });
    assert.deepEqual(buildCommand('camera', { mode: 'mute' }), { control: 'camera', op: 'toggle' });
});

test('react: emoji defaults to thumbs up', () => {
    assert.deepEqual(buildCommand('react', {}), { control: 'react', emoji: '👍' });
    assert.deepEqual(buildCommand('react', { emoji: '🎉' }), { control: 'react', emoji: '🎉' });
    assert.deepEqual(buildCommand('react', { emoji: '' }), { control: 'react', emoji: '👍' });
    assert.deepEqual(buildCommand('react', { emoji: 7 }), { control: 'react', emoji: '👍' });
});

test('hand is a toggle: the extension rejects it without an op', () => {
    for (const name of ['hand'] as const) {
        assert.deepEqual(buildCommand(name, {}), { control: name, op: 'toggle' });
    }
});

test('the plain controls send just the control', () => {
    for (const name of ['chat', 'people', 'leave', 'fullscreen'] as const) {
        assert.deepEqual(buildCommand(name, {}), { control: name });
    }
});

// Every command a key can build must be a valid example in the byte-identical examples file,
// which the extension's own test validates with its real validator.
test('every command a key builds is a valid plugin-to-extension example', () => {
    const examples = JSON.parse(readFileSync(new URL('./protocol-examples.json', import.meta.url), 'utf8'));
    const valid: unknown[] = examples.valid.pluginToExtension;
    const names: ActionName[] = ['mic', 'camera', 'hand', 'chat', 'people', 'leave', 'react', 'fullscreen', 'open'];
    const variants: Record<string, unknown>[] = [
        {},
        { mode: 'toggle' },
        { mode: 'mute' },
        { mode: 'unmute' },
        { mode: 'on' },
        { mode: 'off' },
        { emoji: '🎉' },
        { emoji: '' },
    ];
    let built = 0;
    for (const name of names) {
        for (const settings of variants) {
            const cmd = buildCommand(name, settings);
            if (cmd === null) {
                assert.equal(name, 'open');
                continue;
            }
            built += 1;
            const frame = { type: 'command', id: 1, ...cmd };
            assert.ok(
                valid.some((v) => isDeepStrictEqual(v, frame)),
                `no valid example for ${JSON.stringify(frame)}`,
            );
        }
    }
    assert.ok(built > 40);
});

test('open is not a command', () => {
    assert.equal(buildCommand('open', {}), null);
});

test('openUrl defaults to a new meeting', () => {
    assert.equal(openUrl({}), 'https://meet.google.com/new');
    assert.equal(openUrl({ url: '' }), 'https://meet.google.com/new');
    assert.equal(openUrl({ url: 42 }), 'https://meet.google.com/new');
});

test('openUrl accepts Meet links', () => {
    assert.equal(openUrl({ url: 'https://meet.google.com/abc-defg-hij' }), 'https://meet.google.com/abc-defg-hij');
    assert.equal(openUrl({ url: '  https://meet.google.com/abc-defg-hij  ' }), 'https://meet.google.com/abc-defg-hij');
});

test('openUrl rejects everything that is not a Meet link', () => {
    const fallback = 'https://meet.google.com/new';
    for (const url of [
        'https://evil.example',
        'https://evil.example/https://meet.google.com/',
        'javascript:alert(1)',
        'http://meet.google.com/abc',
        'https://meet.google.com.evil.example/',
        'https://meet.google.com@evil.example/',
        'https://meet.google.com:8443@evil.example/',
        'https://user@meet.google.com/abc',
        'https://meet.google.com\\@evil.example/',
        'https://meet.google.com',
        'file:///etc/passwd',
        'meet.google.com/abc',
        'https://meet.google.com/a b',
    ]) {
        assert.equal(openUrl({ url }), fallback, url);
    }
});

test('statusLine words every router state', () => {
    assert.equal(statusLine({ kind: 'no-extension' }), 'Waiting for the Chrome extension');
    assert.equal(statusLine({ kind: 'port-busy', port: 2395 }), 'Port 2395 is in use — close the other app using it or change the port');
    assert.equal(statusLine({ kind: 'outdated' }), 'Extension is outdated — update it');
    assert.equal(statusLine({ kind: 'connected', clients: 2, state: null }), 'Connected — 2 browser(s), no call');
    const state = { inCall: true, mic: 'on', camera: 'on', hand: 'off', missing: [] } as const;
    assert.equal(statusLine({ kind: 'connected', clients: 1, state: { ...state, missing: [] } }), 'Connected — 1 browser(s), in a call');
    assert.equal(statusLine({ kind: 'connected', clients: 1, state: { ...state, inCall: false, missing: [] } }), 'Connected — 1 browser(s), no call');
});
