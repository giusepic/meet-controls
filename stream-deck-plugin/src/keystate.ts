import { TOGGLE_STATES } from './protocol.ts';
import type { Control, ToggleState } from './protocol.ts';
import type { RouterStatus } from './router.ts';
import { GLYPHS } from './icons.ts';

export type ActionName = 'mic' | 'camera' | 'hand' | 'chat' | 'people' | 'leave' | 'react' | 'fullscreen' | 'open';

type Look = 'normal' | 'on' | 'off' | 'raised' | 'danger' | 'unavailable';

const BG = '#202124';
const RAISED_BLUE = '#1a73e8'; // Meet's raise-hand blue
const FG = '#e8eaed';
const RED = '#c5221f';
const PREFIX = 'data:image/svg+xml;charset=utf8,';

const TOGGLES: readonly string[] = TOGGLE_STATES;

const escapeXml = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

function draw(action: ActionName, look: Look, emoji: string): string {
    const glyph = (GLYPHS[action].off && look === 'off' ? GLYPHS[action].off : GLYPHS[action].on) as string;
    const escaped = escapeXml(Array.from(emoji).slice(0, 8).join(''));
    const body = glyph.replaceAll('{{emoji}}', () => escaped); // a function: no `$&` expansion
    // 'danger' is Leave Call: red like Meet's own hang-up button, but never struck through.
    const bg = look === 'off' || look === 'danger' ? RED : look === 'raised' ? RAISED_BLUE : BG;
    const color = look === 'off' || look === 'raised' || look === 'danger' ? '#ffffff' : FG;
    // Unavailable fades the whole glyph (an emoji ignores colour, opacity greys it too).
    const opacity = look === 'unavailable' ? ' opacity=".35"' : '';
    // The off look is struck through, with a gap in the glyph either side of the line.
    const strike =
        look === 'off'
            ? `<path d="M30 30L114 114" stroke="${RED}" stroke-width="20" stroke-linecap="round"/>` +
              '<path d="M30 30L114 114" stroke="#ffffff" stroke-width="8" stroke-linecap="round"/>'
            : '';
    // The xmlns is the standard SVG namespace, required for a data-URL image to render; it is not a fetch.
    return (
        `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">` +
        `<rect width="144" height="144" fill="${bg}"/>` +
        `<g color="${color}"${opacity}>${body}</g>${strike}</svg>`
    );
}

const encode = (svg: string) => PREFIX + encodeURIComponent(svg);

/** What a key shows. `title: undefined` means "leave the user's own title". */
export function keyLook(status: RouterStatus, action: ActionName, settings: { emoji?: string }): { image: string; title: string | undefined } {
    // A hand-edited setting may be ill-formed UTF-16 (encodeURIComponent would throw) or hold
    // control characters (invalid in XML); either falls back to the default.
    const raw = settings.emoji;
    const emoji = typeof raw === 'string' && raw !== '' && raw.isWellFormed() && !/\p{Cc}/u.test(raw) ? raw : '👍';
    const make = (look: Look, title: string | undefined) => ({ image: encode(draw(action, look, emoji)), title });

    if (action === 'open') return make('normal', undefined); // opening Meet needs no extension
    if (status.kind === 'port-busy') return make('unavailable', 'Port');
    if (status.kind === 'no-extension') return make('unavailable', 'No ext');
    if (status.kind === 'outdated') return make('unavailable', 'Update');

    const state = status.state;
    if (!state || !state.inCall) return make('unavailable', 'No call');
    if (state.missing.includes(action as Control)) return make('unavailable', 'Fix');

    if (TOGGLES.includes(action)) {
        const value: ToggleState = state[action as 'mic'];
        if (value === 'unknown') return make('unavailable', undefined);
        // Hand down is the normal state, not an alarm: red is for mic/camera muted only.
        if (action === 'hand') return make(value === 'on' ? 'raised' : 'normal', undefined);
        return make(value, undefined);
    }
    return make(action === 'leave' ? 'danger' : 'normal', undefined);
}
