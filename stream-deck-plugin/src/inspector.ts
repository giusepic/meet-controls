// Pure and undecorated: the message shapes between the plugin and its property inspectors.
// ui/status.js (a plain browser script) reads these same two event names.
import type { RouterStatus } from './router.ts';
import { statusLine } from './settings.ts';

/** Plugin to inspector: the status line to show. */
export const STATUS_EVENT = 'status';
/** Inspector to plugin: "send me the current status". */
export const REQUEST_EVENT = 'getStatus';

export type StatusMessage = { event: typeof STATUS_EVENT; text: string };

export function statusMessage(status: RouterStatus): StatusMessage {
    return { event: STATUS_EVENT, text: statusLine(status) };
}

/** True for the inspector's status request, whatever else the payload carries. */
export function isStatusRequest(payload: unknown): boolean {
    return typeof payload === 'object' && payload !== null && !Array.isArray(payload) && (payload as { event?: unknown }).event === REQUEST_EVENT;
}
