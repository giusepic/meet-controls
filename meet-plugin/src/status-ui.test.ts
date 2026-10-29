// Tests ui/status.js, the one script every inspector page loads. It is a classic script that
// publishes globalThis.MeetStatus and starts itself only inside a real inspector page.
import { test } from 'node:test';
import assert from 'node:assert';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

await import(pathToFileURL(join(import.meta.dirname, '..', 'com.giuseppedapolito.meetcontrols.sdPlugin', 'ui', 'status.js')).href);

type Deps = {
    client: { subscribe(fn: (ev: unknown) => void): void; send(payload: unknown): unknown };
    setText(text: string): void;
    setInterval(fn: () => void, ms: number): unknown;
    now(): number;
};
const MeetStatus = (globalThis as unknown as { MeetStatus: { start(d: Deps): void; FALLBACK: string } }).MeetStatus;

function harness() {
    let now = 0;
    let tick: (() => void) | null = null;
    let intervalMs = 0;
    let handler: ((ev: unknown) => void) | null = null;
    const sent: unknown[] = [];
    const texts: string[] = [];
    MeetStatus.start({
        client: {
            subscribe: (fn) => {
                handler = fn;
            },
            send: (p) => {
                sent.push(p);
                return Promise.resolve();
            },
        },
        setText: (t) => texts.push(t),
        setInterval: (fn, ms) => {
            tick = fn;
            intervalMs = ms;
            return 1;
        },
        now: () => now,
    });
    return {
        sent,
        texts,
        intervalMs: () => intervalMs,
        advance(ms: number) {
            now += ms;
            tick!();
        },
        receive: (payload: unknown) => handler!({ payload }),
    };
}

test('subscribes, then asks the plugin for the status straight away, and polls every 3 s', () => {
    const h = harness();
    assert.deepEqual(h.sent, [{ event: 'getStatus' }]);
    assert.equal(h.intervalMs(), 3000);
    h.advance(3000);
    assert.equal(h.sent.length, 2);
});

test('shows the status the plugin answers with', () => {
    const h = harness();
    h.receive({ event: 'status', text: 'Connected — 1 browser(s), in a call' });
    assert.equal(h.texts.at(-1), 'Connected — 1 browser(s), in a call');
});

test('ignores messages that are not a status', () => {
    const h = harness();
    const before = h.texts.length;
    h.receive({ event: 'other', text: 'x' });
    h.receive(null);
    h.receive({ event: 'status', text: 5 });
    assert.equal(h.texts.length, before);
});

test('with no answer, shows the fallback after 6 s and not before', () => {
    const h = harness();
    h.advance(3000);
    assert.notEqual(h.texts.at(-1), MeetStatus.FALLBACK);
    h.advance(3000);
    assert.equal(h.texts.at(-1), 'Plugin not responding — restart Stream Deck');
});

test('an answer after the fallback replaces it, and keeps the fallback away while answers keep coming', () => {
    const h = harness();
    h.advance(3000);
    h.advance(3000);
    h.receive({ event: 'status', text: 'Waiting for the Chrome extension' });
    assert.equal(h.texts.at(-1), 'Waiting for the Chrome extension');
    h.advance(3000);
    h.receive({ event: 'status', text: 'Waiting for the Chrome extension' });
    h.advance(3000);
    assert.equal(h.texts.at(-1), 'Waiting for the Chrome extension');
});

test('a send that throws or rejects does not break the poll', () => {
    let tick: (() => void) | null = null;
    MeetStatus.start({
        client: {
            subscribe: () => {},
            send: () => {
                throw new Error('socket closed');
            },
        },
        setText: () => {},
        setInterval: (fn) => {
            tick = fn;
            return 1;
        },
        now: () => 0,
    });
    tick!();
});
