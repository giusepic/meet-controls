// Pure and undecorated: everything a key press needs from its settings.
import type { Command } from './protocol.ts';
import type { ActionName } from './keystate.ts';
import type { RouterStatus } from './router.ts';

export const DEFAULT_EMOJI = '👍';
export const DEFAULT_OPEN_URL = 'https://meet.google.com/new';

const MIC_MODES: Record<string, 'toggle' | 'on' | 'off'> = { toggle: 'toggle', mute: 'off', unmute: 'on' };
const CAMERA_MODES: Record<string, 'toggle' | 'on' | 'off'> = { toggle: 'toggle', off: 'off', on: 'on' };

const modeOp = (table: Record<string, 'toggle' | 'on' | 'off'>, mode: unknown): 'toggle' | 'on' | 'off' =>
    typeof mode === 'string' && Object.hasOwn(table, mode) ? table[mode] : 'toggle';

/** The command a key sends, or null for a key that sends none (open). */
export function buildCommand(action: ActionName, settings: Record<string, unknown>): Command | null {
    switch (action) {
        case 'mic':
            return { control: 'mic', op: modeOp(MIC_MODES, settings.mode) };
        case 'camera':
            return { control: 'camera', op: modeOp(CAMERA_MODES, settings.mode) };
        case 'react': {
            const e = settings.emoji;
            return { control: 'react', emoji: typeof e === 'string' && e !== '' ? e : DEFAULT_EMOJI };
        }
        case 'open':
            return null;
        case 'hand':
            // The extension rejects a toggle-state control without an op.
            return { control: action, op: 'toggle' };
        default:
            return { control: action };
    }
}

/** The URL the open key opens: a Meet link, or a new meeting. Anything else falls back. */
export function openUrl(settings: Record<string, unknown>): string {
    const raw = settings.url;
    if (typeof raw !== 'string') return DEFAULT_OPEN_URL;
    const url = raw.trim();
    if (!url.startsWith('https://meet.google.com/') || /[\s\\]/.test(url)) return DEFAULT_OPEN_URL;
    try {
        const u = new URL(url);
        if (u.protocol !== 'https:' || u.hostname !== 'meet.google.com' || u.username || u.password || u.port) return DEFAULT_OPEN_URL;
    } catch {
        return DEFAULT_OPEN_URL;
    }
    return url;
}

/** The line the property inspector shows. */
export function statusLine(status: RouterStatus): string {
    switch (status.kind) {
        case 'no-extension':
            return 'Waiting for the Chrome extension';
        case 'port-busy':
            return `Port ${status.port} is in use — close the other app using it or change the port`;
        case 'outdated':
            return 'Extension is outdated — update it';
        case 'connected':
            return `Connected — ${status.clients} browser(s), ${status.state?.inCall ? 'in a call' : 'no call'}`;
    }
}
