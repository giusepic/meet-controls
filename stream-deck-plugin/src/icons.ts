import type { ActionName } from './keystate.ts';
import { GLYPH_SVG } from './glyphs.generated.ts';

// Key glyphs ARE the action-list icons: icons-src/<name>.svg, 24x24, thin outline, via the
// generated module. Drawn here, not fetched: no external references, no <image>, no fonts
// (the react glyph is emoji text and sets none). Colour comes from the wrapper's `color`
// (see keystate.ts), via currentColor. `{{emoji}}` in the react glyph is replaced, escaped,
// by keystate.ts.

// 24 units -> 96px (67% of the 144 canvas, stroke 2 -> 8px), centred, nudged up so the
// title line Stream Deck draws at the bottom stays clear.
const place = (inner: string) => `<g transform="translate(24 20) scale(4)">${inner}</g>`;

const emojiText = '<text x="72" y="102" font-size="82" text-anchor="middle" fill="currentColor">{{emoji}}</text>';

export const GLYPHS: Record<ActionName, { on: string; off?: string }> = {
    mic: { on: place(GLYPH_SVG.mic as string) },
    camera: { on: place(GLYPH_SVG.camera as string) },
    hand: { on: place(GLYPH_SVG.hand as string) },
    chat: { on: place(GLYPH_SVG.chat as string) },
    people: { on: place(GLYPH_SVG.people as string) },
    leave: { on: place(GLYPH_SVG.leave as string) },
    react: { on: emojiText }, // the chosen emoji is the point; react.svg stays the list icon
    fullscreen: { on: place(GLYPH_SVG.fullscreen as string) },
    open: { on: place(GLYPH_SVG.open as string) },
};
