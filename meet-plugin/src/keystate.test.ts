import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keyLook } from './keystate.ts';
import type { ActionName } from './keystate.ts';
import { GLYPHS } from './icons.ts';
import type { RouterStatus } from './router.ts';
import type { MeetState } from './protocol.ts';

const ALL: ActionName[] = ['mic', 'camera', 'hand', 'chat', 'people', 'leave', 'react', 'fullscreen', 'open'];

function meet(over: Partial<MeetState> = {}): MeetState {
    return { inCall: true, mic: 'on', camera: 'on', hand: 'off', missing: [], ...over };
}
const connected = (state: MeetState | null): RouterStatus => ({ kind: 'connected', clients: 1, state });

const PREFIX = 'data:image/svg+xml';

// The only http in an SVG data URL may be the standard SVG namespace; anything
// else would be a remote reference. The namespace is kept, not hidden.
function stripNamespace(image: string): string {
    const svg = decodeURIComponent(image.slice(image.indexOf(',') + 1));
    return svg.replaceAll('xmlns="http://www.w3.org/2000/svg"', '');
}

function assertImage(image: string) {
    assert.ok(image.startsWith(PREFIX), 'data URL prefix');
    assert.ok(!stripNamespace(image).includes('http'), 'no remote reference besides the SVG namespace');
}

test('every ActionName has a glyph', () => {
    for (const a of ALL) {
        assert.ok(GLYPHS[a], `glyph for ${a}`);
        assert.ok(GLYPHS[a].on.length > 0);
    }
});

test('no-extension is greyed with title No ext', () => {
    const look = keyLook({ kind: 'no-extension' }, 'mic', {});
    assert.equal(look.title, 'No ext');
    assertImage(look.image);
});

test('outdated is greyed with title Update', () => {
    const look = keyLook({ kind: 'outdated' }, 'chat', {});
    assert.equal(look.title, 'Update');
    assertImage(look.image);
});

test('connected with no state yet shows No call', () => {
    assert.equal(keyLook(connected(null), 'chat', {}).title, 'No call');
});

test('connected but not in a call shows No call', () => {
    const look = keyLook(connected(meet({ inCall: false })), 'mic', {});
    assert.equal(look.title, 'No call');
    assertImage(look.image);
});

test('a control in missing shows Fix', () => {
    const look = keyLook(connected(meet({ missing: ['chat'] })), 'chat', {});
    assert.equal(look.title, 'Fix');
    assertImage(look.image);
    assert.equal(keyLook(connected(meet({ missing: ['chat'] })), 'people', {}).title, undefined);
});

test('toggle with state unknown is greyed with no title', () => {
    const look = keyLook(connected(meet({ hand: 'unknown' })), 'hand', {});
    assert.equal(look.title, undefined);
    assertImage(look.image);
    assert.notEqual(look.image, keyLook(connected(meet({ hand: 'on' })), 'hand', {}).image);
});

test('toggle on and off have different looks, off is red', () => {
    const on = keyLook(connected(meet({ mic: 'on' })), 'mic', {});
    const off = keyLook(connected(meet({ mic: 'off' })), 'mic', {});
    assert.equal(on.title, undefined);
    assert.equal(off.title, undefined);
    assertImage(on.image);
    assertImage(off.image);
    assert.notEqual(on.image, off.image);
    assert.ok(stripNamespace(off.image).includes('#c5221f'));
    assert.ok(!stripNamespace(on.image).includes('#c5221f'));
});

test('hand off is the normal look (no red, no strike); hand on is Meet blue', () => {
    const off = stripNamespace(keyLook(connected(meet({ hand: 'off' })), 'hand', {}).image);
    const on = stripNamespace(keyLook(connected(meet({ hand: 'on' })), 'hand', {}).image);
    const normal = stripNamespace(keyLook(connected(meet()), 'chat', {}).image);
    assert.ok(!off.includes('#c5221f'));
    assert.ok(!off.includes('M30 30L114 114'), 'no strike line');
    assert.ok(off.includes('fill="#202124"'), 'dark key background');
    assert.ok(on.includes('#1a73e8'));
    assert.ok(!on.includes('#c5221f'));
    assert.ok(!on.includes('M30 30L114 114'), 'no strike line');
    assert.notEqual(off, on);
    assert.ok(normal.includes('fill="#202124"'));
});

test('stateless action in a call is the normal look with no title', () => {
    const look = keyLook(connected(meet()), 'chat', {});
    assert.equal(look.title, undefined);
    assertImage(look.image);
});

test('leave call in a call is red like Meet hang-up, never struck through', () => {
    const svg = decodeURIComponent(keyLook(connected(meet()), 'leave', {}).image.split(',')[1]);
    assert.ok(svg.includes('fill="#c5221f"'));
    assert.ok(!svg.includes('M30 30L114 114'));
    // Unavailable leave stays the faded dark key, so a red key always means "this will hang up".
    const off = decodeURIComponent(keyLook({ kind: 'no-extension' }, 'leave', {}).image.split(',')[1]);
    assert.ok(off.includes('fill="#202124"'));
    assert.ok(!off.includes('fill="#c5221f"'));
});

test('open is the normal look even with no extension', () => {
    const open = keyLook({ kind: 'no-extension' }, 'open', {});
    assert.equal(open.title, undefined);
    assertImage(open.image);
    assert.equal(open.image, keyLook(connected(meet()), 'open', {}).image);
    assert.equal(keyLook({ kind: 'outdated' }, 'open', {}).title, undefined);
});

const reactSvg = (emoji: string) => decodeURIComponent(keyLook(connected(meet()), 'react', { emoji }).image);

test('react escapes markup in the emoji setting', () => {
    const svg = reactSvg('<g on=x>');
    assert.ok(!svg.includes('<g on'));
    assert.ok(svg.includes('&lt;g on=x&gt;'));
    assert.ok(reactSvg('"&').includes('&quot;&amp;'));
});

test('react renders replacement patterns literally', () => {
    assert.ok(reactSvg('$$').includes('>$$<'));
    assert.ok(reactSvg('$&').includes('>$&amp;<'));
});

test('react never throws on a lone surrogate or control character, and falls back', () => {
    for (const bad of ['\ud800', '\u0000', 'a\u0001b']) {
        const svg = reactSvg(bad);
        assert.ok(svg.includes('👍'), JSON.stringify(bad));
    }
});

test('port-busy greys every key but open, titled Port', () => {
    for (const a of ALL) {
        const look = keyLook({ kind: 'port-busy', port: 2395 }, a, {});
        assertImage(look.image);
        assert.equal(look.title, a === 'open' ? undefined : 'Port', a);
    }
});

test('react shows the chosen emoji, defaulting to thumbs up', () => {
    const chosen = keyLook(connected(meet()), 'react', { emoji: '🎉' });
    assert.ok(decodeURIComponent(chosen.image).includes('🎉'));
    const dflt = keyLook(connected(meet()), 'react', {});
    assert.ok(decodeURIComponent(dflt.image).includes('👍'));
});
