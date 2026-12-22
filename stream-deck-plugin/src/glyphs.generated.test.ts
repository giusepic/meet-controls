import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { GLYPHS } from './icons.ts';
import { GLYPH_SVG } from './glyphs.generated.ts';

const ACTIONS = ['mic', 'camera', 'hand', 'chat', 'people', 'leave', 'react', 'fullscreen', 'open'] as const;

test('glyphs.generated.ts is current with icons-src/*.svg', () => {
    const fresh = execFileSync(process.execPath, ['icons-src/gen-glyphs.mjs', '--stdout'], { encoding: 'utf8' });
    const committed = fs.readFileSync(new URL('./glyphs.generated.ts', import.meta.url), 'utf8');
    assert.equal(committed, fresh, 'run: node icons-src/gen-glyphs.mjs');
});

test('every action has generated artwork and a key glyph', () => {
    for (const a of ACTIONS) {
        assert.ok(GLYPH_SVG[a]?.includes('stroke="currentColor"'), `generated ${a}`);
        assert.ok(GLYPHS[a].on.length > 0, `glyph ${a}`);
    }
});

test('key glyphs add no stroke or fill of their own', () => {
    for (const a of ACTIONS) {
        if (a === 'react') continue;
        const on = GLYPHS[a].on;
        assert.ok(on.includes(GLYPH_SVG[a] as string), a);
        assert.ok(!/stroke-width="(?!2")/.test(on), a);
        assert.ok(!/\bfill="(?!none"|currentColor")/.test(on), `${a} fill`);
    }
});
