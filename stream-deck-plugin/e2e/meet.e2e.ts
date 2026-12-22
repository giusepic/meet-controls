import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { WebSocket as RawWebSocket } from 'ws';
import type { BrowserContext, Page } from 'playwright';
import { startServer } from '../src/server.ts';
import { createRouter } from '../src/router.ts';
import type { Router } from '../src/router.ts';
import { buildCommand } from '../src/settings.ts';
import type { Command } from '../src/protocol.ts';

// The one allowed cross-folder link: the unpacked extension is loaded by file path.
const extensionDir = fileURLToPath(new URL('../../chrome-extension/', import.meta.url));
const fixturePage = readFileSync(fileURLToPath(new URL('./fixture-page.html', import.meta.url)), 'utf8');
const noMeeting = readFileSync(join(extensionDir, 'fixtures', 'no-meeting.html'), 'utf8');
const seedFixture = readFileSync(join(extensionDir, 'fixtures', 'in-call-all-off.html'), 'utf8');

// Leak guard, honestly scoped. context.route sees page requests only; it does not see
// service-worker traffic or WebSockets. The resolver rule below closes that gap at the
// network layer: every host except loopback fails to resolve, so nothing can leave even
// if it slipped past the route. Routed meet.google.com requests are fulfilled before DNS.
const HOST_RESOLVER_RULES = 'MAP * ~NOTFOUND, EXCLUDE 127.0.0.1';

type Running = { port: number; close(): Promise<void> };

let context: BrowserContext;
let profileDir: string;
let server: Running;
let router: Router;
let connections = 0;
let extensionId = '';
let page: Page;
const leaked: string[] = [];

async function waitFor(check: () => boolean | Promise<boolean>, what: string, timeoutMs = 8000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
        if (await check()) return;
        if (Date.now() > deadline) throw new Error('timed out waiting for ' + what);
        await new Promise((r) => setTimeout(r, 50));
    }
}

async function boot(port: number): Promise<void> {
    router = createRouter();
    server = await startServer({
        port,
        onConnection: (socket) => {
            connections += 1;
            router.attach(socket);
        },
    });
}

function micState(): string | undefined {
    const s = router.status();
    return s.kind === 'connected' ? (s.state?.mic ?? undefined) : undefined;
}

function handState(): string | undefined {
    const s = router.status();
    return s.kind === 'connected' ? (s.state?.hand ?? undefined) : undefined;
}

before(async () => {
    await boot(0);
    profileDir = mkdtempSync(join(tmpdir(), 'meet-e2e-'));
    context = await chromium.launchPersistentContext(profileDir, {
        channel: 'chromium',
        headless: true,
        args: [
            `--disable-extensions-except=${extensionDir}`,
            `--load-extension=${extensionDir}`,
            `--host-resolver-rules=${HOST_RESOLVER_RULES}`,
        ],
    });

    await context.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        if (url.hostname === 'meet.google.com') {
            const body = url.pathname.startsWith('/landing') ? noMeeting : fixturePage;
            await route.fulfill({ status: 200, contentType: 'text/html', body });
            return;
        }
        const loopback = url.hostname === '127.0.0.1' || url.hostname === 'localhost';
        const local = ['chrome-extension:', 'data:', 'about:', 'chrome:'].includes(url.protocol);
        if (loopback || local) {
            await route.continue();
            return;
        }
        leaked.push(route.request().url());
        await route.abort();
    });

    let worker = context.serviceWorkers()[0];
    if (!worker) worker = await context.waitForEvent('serviceworker');
    extensionId = new URL(worker.url()).host;

    // Point the extension at the ephemeral port through its own popup.
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    await popup.fill('#port', String(server.port));
    await popup.press('#port', 'Tab');
    await popup.getByText('Port saved.').waitFor();
    await waitFor(() => router.status().kind === 'connected', 'extension to connect');
    await popup.close();

    page = await context.newPage();
    await page.goto('https://meet.google.com/abc-defg-hij');
    await waitFor(() => micState() === 'off', 'initial state from the Meet tab');
});

after(async () => {
    await context?.close();
    await server?.close();
    if (profileDir) rmSync(profileDir, { recursive: true, force: true });
});

// The tests share one browser and run in file order; mic state carries over:
// off (initial) -> on (test 1) -> off (test 2) -> on (test 3). Tests 2, 3 and 5
// read the current state rather than assuming it, but the order is intentional.
test('command clicks the fixture and state comes back', async () => {
    assert.equal(micState(), 'off');
    const result = await router.command({ control: 'mic', op: 'toggle' });
    assert.deepEqual(result, { ok: true });
    await waitFor(() => micState() === 'on', 'mic to flip to on');
    assert.equal(await page.getAttribute('[jsname="hw0c9"]', 'data-is-muted'), 'false');
});

test('in-page change reaches the plugin', async () => {
    await page.click('[jsname="hw0c9"]');
    await waitFor(() => micState() === 'off', 'mic to flip back to off');
});

test('second Meet tab not in a call does not steal commands', async () => {
    const mic = () => page.getAttribute('[jsname="hw0c9"]', 'data-is-muted');
    const micBefore = await mic();
    const other = await context.newPage();
    await other.goto('https://meet.google.com/landing');
    // Make the other tab the most recently focused one, with positive evidence.
    // Headless Chromium may not deliver a focus event on bringToFront, so dispatch
    // one too: the content script listens on the same window and posts `focus`.
    await other.evaluate(() => {
        const w = window as unknown as { __focusSeen: number };
        w.__focusSeen = 0;
        window.addEventListener('focus', () => (w.__focusSeen += 1));
    });
    await other.bringToFront();
    await other.evaluate(() => window.dispatchEvent(new Event('focus')));
    await waitFor(
        async () => ((await other.evaluate(() => (window as unknown as { __focusSeen: number }).__focusSeen)) as number) > 0,
        'focus event in the second tab',
    );
    // A round trip to the worker (via the popup) after the focus was posted: the
    // worker handles messages in order, so the registry has seen the focus by now.
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    const status = await popup.evaluate(
        () => new Promise((resolve) => chrome.runtime.sendMessage({ type: 'status' }, resolve)),
    );
    assert.equal((status as { connection: string }).connection, 'open');
    await popup.close();

    const result = await router.command({ control: 'mic', op: 'toggle' });
    assert.deepEqual(result, { ok: true });
    const expected = micBefore === 'true' ? 'false' : 'true';
    await waitFor(async () => (await mic()) === expected, 'tab 1 to be clicked');
    const s = router.status();
    assert.ok(s.kind === 'connected' && s.state !== null && s.state.inCall, 'plugin state stays inCall');
    await other.close();
    await page.bringToFront();
    await waitFor(() => micState() === (expected === 'false' ? 'on' : 'off'), 'state to settle on tab 1');
});

test('popup shows connected status', async () => {
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    await waitFor(async () => ((await popup.getByTestId('status').textContent()) ?? '').includes('Connected to Stream Deck'), 'connected status');
    await popup.close();
});

test('plugin restart: extension reconnects within 6 s and re-sends state', async () => {
    const port = server.port;
    const connectionsBefore = connections;
    await server.close();
    await boot(port);
    const started = Date.now();
    await waitFor(() => router.status().kind === 'connected' && micState() !== undefined, 'reconnect and state', 6000);
    assert.ok(connections > connectionsBefore);
    assert.ok(Date.now() - started <= 6000);
    // The new router drives the same page, which was never reloaded.
    assert.equal(micState(), await page.getAttribute('[jsname="hw0c9"]', 'data-is-muted') === 'false' ? 'on' : 'off');
    assert.deepEqual(await router.command({ control: 'mic', op: 'toggle' }), { ok: true });
});

test('hand: the exact command the key builds is accepted and clicks the button', async () => {
    const hasClass = (c: string) => page.evaluate((k) => document.querySelector('[jsname="FpSaz"]')!.classList.contains(k), c);
    assert.equal(await hasClass('aLTxue'), true);
    assert.equal(handState(), 'off');
    assert.deepEqual(await router.command(buildCommand('hand', {}) as Command), { ok: true });
    await waitFor(() => hasClass('HlOR8e'), 'hand to be raised');
    await waitFor(() => handState() === 'on', 'raised hand to reach the plugin');
});

test('hand: a class change made outside the extension (host lowers the hand) reaches the plugin', async () => {
    assert.equal(handState(), 'on');
    await page.evaluate(() => {
        const b = document.querySelector('[jsname="FpSaz"]')!;
        b.classList.remove('HlOR8e');
        b.classList.add('aLTxue');
    });
    await waitFor(() => handState() === 'off', 'externally lowered hand to reach the plugin');
});

test('chat: the key opens the panel and puts the cursor in the message box', async () => {
    const focused = () => page.evaluate(() => document.activeElement?.getAttribute('jsname') ?? null);
    const expanded = () => page.evaluate(() => document.querySelector('[jsname="A5il2e"]')!.getAttribute('aria-expanded'));
    assert.equal(await expanded(), 'false');
    assert.deepEqual(await router.command(buildCommand('chat', {}) as Command), { ok: true });
    assert.equal(await expanded(), 'true');
    await waitFor(async () => (await focused()) === 'YPqjbf', 'message box to take focus');
    // Leave the page as found: close the panel by hand (the key's close path depends on OS focus).
    await page.click('[jsname="A5il2e"]');
    assert.equal(await expanded(), 'false');
});

test('fullscreen: the key puts the call window in full screen and back, without touching the page', async () => {
    const worker = context.serviceWorkers()[0]!;
    const windowState = () =>
        worker.evaluate(async () => {
            const [tab] = await chrome.tabs.query({ url: 'https://meet.google.com/abc-defg-hij' });
            return (await chrome.windows.get(tab!.windowId)).state;
        });
    const before = await windowState();
    assert.notEqual(before, 'fullscreen');
    assert.deepEqual(await router.command(buildCommand('fullscreen', {}) as Command), { ok: true });
    await waitFor(async () => (await windowState()) === 'fullscreen', 'window to go full screen');
    assert.deepEqual(await router.command(buildCommand('fullscreen', {}) as Command), { ok: true });
    await waitFor(async () => (await windowState()) === before, 'window to come back');
    assert.equal(router.status().kind, 'connected');
});

test('a web page cannot open a socket to the server (origin guard)', async () => {
    // Positive control: the extension's own connection to this same port is live.
    assert.equal(router.status().kind, 'connected');

    // Server-side proof: a raw client presenting a web origin gets an HTTP 403 from
    // verifyClient. (We cannot observe the browser's own attempt reaching the server
    // without changing product code, and Chrome could also block it itself; the raw
    // client is the proof that the server refuses that origin.)
    const status = await new Promise<number>((resolve, reject) => {
        const ws = new RawWebSocket(`ws://127.0.0.1:${server.port}`, { origin: 'https://meet.google.com' });
        ws.on('unexpected-response', (_req, res) => {
            resolve(res.statusCode ?? 0);
            res.resume();
        });
        ws.on('open', () => {
            ws.close();
            reject(new Error('web origin was accepted'));
        });
        ws.on('error', () => {});
    });
    assert.equal(status, 403);

    const connectionsBefore = connections;
    const outcome = await page.evaluate(
        (p) =>
            new Promise<string>((resolve) => {
                const ws = new WebSocket(`ws://127.0.0.1:${p}`);
                ws.onopen = () => resolve('open');
                ws.onerror = () => resolve('refused');
                ws.onclose = () => resolve('refused');
            }),
        server.port,
    );
    assert.equal(outcome, 'refused');
    assert.equal(connections, connectionsBefore);
    assert.equal(router.status().kind, 'connected');
});

test('no page request left loopback', async () => {
    // Positive control: the record-and-abort branch fires for a non-loopback request.
    const probe = 'https://example.invalid/';
    await page.evaluate((u) => fetch(u).catch(() => 'blocked'), probe);
    assert.ok(leaked.includes(probe), 'the guard recorded the probe request');
    leaked.splice(leaked.indexOf(probe), 1);
    assert.deepEqual(leaked, []);
});

test('fixture-page.html still carries every attribute of the seed fixture', () => {
    const tokens = seedFixture.match(/(?:jsname|data-[a-z-]+|aria-pressed)="[^"]*"/g) ?? [];
    assert.ok(tokens.length > 0);
    for (const t of tokens) assert.ok(fixturePage.includes(t), `missing in fixture-page.html: ${t}`);
});
