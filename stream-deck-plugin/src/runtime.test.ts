import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRuntime } from './runtime.ts';
import { createRouter } from './router.ts';
import type { Router } from './router.ts';
import { keyLook } from './keystate.ts';
import type { SocketLike } from './server.ts';

type FakeServer = { port: number; closed: boolean; close(): Promise<void> };

function harness(opts: { failPorts?: number[]; startDelay?: boolean } = {}) {
    const servers: FakeServer[] = [];
    const logs: string[] = [];
    const attached: SocketLike[] = [];
    const gates: Array<() => void> = [];
    const onConnections: Array<(s: SocketLike) => void> = [];
    const router: Router = {
        attach: (s) => void attached.push(s),
        command: () => Promise.resolve({ ok: false, reason: 'no-extension' }),
        status: () => ({ kind: 'no-extension' }),
        onChange: () => () => {},
    };
    const runtime = createRuntime({
        createRouter: () => router,
        log: (m) => void logs.push(m),
        startServer: async ({ port, onConnection }) => {
            if (opts.startDelay) await new Promise<void>((r) => gates.push(r));
            if (opts.failPorts?.includes(port)) throw Object.assign(new Error('listen EADDRINUSE'), { code: 'EADDRINUSE' });
            const s: FakeServer = {
                port,
                closed: false,
                close: async () => {
                    s.closed = true;
                },
            };
            servers.push(s);
            onConnections.push(onConnection);
            return { port, address: '127.0.0.1', close: s.close };
        },
    });
    const open = () => servers.filter((s) => !s.closed);
    return { runtime, servers, logs, attached, gates, onConnections, open, router };
}

test('runtime restarts server on port change and closes the old one', async () => {
    const h = harness();
    await h.runtime.start(2395);
    assert.deepEqual(h.open().map((s) => s.port), [2395]);
    await h.runtime.setPort(3000);
    assert.deepEqual(h.open().map((s) => s.port), [3000]);
    assert.equal(h.servers[0].closed, true);
});

// Real router + fake socket: a port change must take an attached extension to No ext.
// The fake server's close() drops its sockets, as ws's terminate() does.
function realRouterHarness(dropOnClose: boolean) {
    const events: string[] = [];
    const closeHandlers: Array<() => void> = [];
    const socket: SocketLike = {
        send: () => {},
        close: () => {},
        on: ((ev: string, cb: () => void) => {
            if (ev === 'close') closeHandlers.push(cb);
        }) as SocketLike['on'],
    };
    let messageHandler: (d: string) => void = () => {};
    const sock: SocketLike = {
        ...socket,
        on: ((ev: string, cb: (d: string) => void) => {
            if (ev === 'message') messageHandler = cb;
            if (ev === 'close') closeHandlers.push(cb as () => void);
        }) as SocketLike['on'],
    };
    const runtime = createRuntime({
        createRouter: () => createRouter(),
        log: () => {},
        startServer: async ({ port, onConnection }) => {
            events.push(`start:${port}`);
            if (port === 2395) onConnection(sock);
            return {
                close: async () => {
                    events.push(`close:${port}`);
                    if (dropOnClose) for (const cb of closeHandlers.splice(0)) cb();
                },
            };
        },
    });
    return { runtime, events, hello: () => messageHandler(JSON.stringify({ type: 'hello', protocol: 1, extensionVersion: '1' })) };
}

test('a port change takes an attached extension from connected to No ext', async () => {
    const h = realRouterHarness(true);
    await h.runtime.start(2395);
    h.hello();
    assert.equal(h.runtime.router.status().kind, 'connected');
    await h.runtime.setPort(3000);
    assert.equal(h.runtime.router.status().kind, 'no-extension');
    assert.deepEqual(h.events, ['start:2395', 'close:2395', 'start:3000']);
});

test('RED check: the status stays connected if the old server does not drop its sockets', async () => {
    const h = realRouterHarness(false);
    await h.runtime.start(2395);
    h.hello();
    await h.runtime.setPort(3000);
    assert.equal(h.runtime.router.status().kind, 'connected');
});

test('server connections are attached to the router', async () => {
    const h = harness();
    await h.runtime.start(2395);
    const sock = {} as SocketLike;
    h.onConnections[0](sock);
    assert.deepEqual(h.attached, [sock]);
});

test('setPort to the current port is a no-op', async () => {
    const h = harness();
    await h.runtime.start(2395);
    await h.runtime.setPort(2395);
    assert.equal(h.servers.length, 1);
    assert.equal(h.servers[0].closed, false);
});

test('EADDRINUSE leaves runtime alive', async () => {
    const h = harness({ failPorts: [4000] });
    await h.runtime.start(2395);
    await assert.doesNotReject(h.runtime.setPort(4000));
    assert.equal(h.open().length, 0);
    assert.equal(h.servers[0].closed, true);
    assert.equal(h.router.status().kind, 'no-extension');
    assert.ok(h.logs.some((l) => l.includes('EADDRINUSE')));
    // and it can recover on another port
    await h.runtime.setPort(4001);
    assert.deepEqual(h.open().map((s) => s.port), [4001]);
});

test('setPort retries the same port after a failed start', async () => {
    const h = harness({ failPorts: [4000] });
    await h.runtime.setPort(4000);
    assert.equal(h.open().length, 0);
    await h.runtime.setPort(4000);
    assert.equal(h.logs.filter((l) => l.includes('EADDRINUSE')).length, 2);
});

// Fake timers: a timer fires only when the test says so; nothing real is scheduled.
function fakeTimers() {
    const live = new Map<number, () => void>();
    let next = 1;
    let scheduled = 0;
    return {
        timers: {
            setTimeout: (cb: () => void) => {
                const id = next++;
                scheduled += 1;
                live.set(id, cb);
                return id as unknown as ReturnType<typeof setTimeout>;
            },
            clearTimeout: (h: ReturnType<typeof setTimeout>) => void live.delete(h as unknown as number),
        },
        live,
        fire: async () => {
            const [id, cb] = [...live][0] ?? [];
            if (id === undefined || !cb) throw new Error('no live timer');
            live.delete(id);
            cb();
            for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
        },
        scheduled: () => scheduled,
    };
}

function busyHarness() {
    const ft = fakeTimers();
    let busy = true;
    const starts: number[] = [];
    let changes = 0;
    const router = createRouter();
    const runtime = createRuntime({
        timers: ft.timers,
        createRouter: () => router,
        log: () => {},
        startServer: async ({ port }) => {
            starts.push(port);
            if (busy) throw Object.assign(new Error('listen EADDRINUSE'), { code: 'EADDRINUSE' });
            return { close: async () => {} };
        },
    });
    runtime.onChange(() => void (changes += 1));
    return { ft, runtime, starts, free: () => void (busy = false), changes: () => changes };
}

test('a failed start reports port-busy, which words and titles the keys', async () => {
    const h = busyHarness();
    await h.runtime.start(2395);
    assert.deepEqual(h.runtime.status(), { kind: 'port-busy', port: 2395 });
    assert.ok(h.changes() >= 1, 'onChange fired');
    assert.equal(keyLook(h.runtime.status(), 'mic', {}).title, 'Port');
});

test('the retry succeeds once the port is freed, and the status returns to normal', async () => {
    const h = busyHarness();
    await h.runtime.start(2395);
    const before = h.changes();
    await h.ft.fire(); // still busy: fails again, schedules another
    assert.equal(h.runtime.status().kind, 'port-busy');
    assert.equal(h.ft.live.size, 1);
    h.free();
    await h.ft.fire();
    assert.deepEqual(h.runtime.status(), { kind: 'no-extension' });
    assert.ok(h.changes() > before, 'onChange fired on recovery');
    assert.equal(h.ft.live.size, 0, 'no further retry once listening');
    assert.deepEqual(h.starts, [2395, 2395, 2395]);
});

test('no retry storm: one timer at a time, one start per tick', async () => {
    const h = busyHarness();
    await h.runtime.start(2395);
    for (let i = 0; i < 3; i++) {
        assert.equal(h.ft.live.size, 1);
        await h.ft.fire();
    }
    assert.equal(h.starts.length, 4);
});

test('setPort and stop cancel the pending retry', async () => {
    const h = busyHarness();
    await h.runtime.start(2395);
    assert.equal(h.ft.live.size, 1);
    h.free();
    await h.runtime.setPort(3000);
    assert.equal(h.ft.live.size, 0);
    assert.equal(h.runtime.status().kind, 'no-extension');

    const g = busyHarness();
    await g.runtime.start(2395);
    await g.runtime.stop();
    assert.equal(g.ft.live.size, 0);
    assert.equal(g.runtime.status().kind, 'no-extension');
    assert.equal(g.starts.length, 1);
});

test('a setPort to another busy port retries that port, not the old one', async () => {
    const h = busyHarness();
    await h.runtime.start(2395);
    await h.runtime.setPort(3000);
    assert.equal(h.ft.live.size, 1);
    h.free();
    await h.ft.fire();
    assert.deepEqual(h.starts, [2395, 3000, 3000]);
    assert.equal(h.runtime.status().kind, 'no-extension');
});

test('invalid port falls back to 2395', async () => {
    for (const bad of [0, 80, 1023, 65536, 1.5, NaN, -1]) {
        const h = harness();
        await h.runtime.start(bad);
        assert.deepEqual(h.open().map((s) => s.port), [2395], `port ${bad}`);
    }
    const h = harness();
    await h.runtime.start(1024);
    await h.runtime.setPort(65535);
    assert.deepEqual(h.open().map((s) => s.port), [65535]);
});

test('concurrent setPort calls never leave two servers listening', async () => {
    const h = harness({ startDelay: true });
    const first = h.runtime.start(2395);
    const a = h.runtime.setPort(3001);
    const b = h.runtime.setPort(3002);
    // release each pending start in turn until all settle
    const all = Promise.all([first, a, b]);
    let settled = false;
    void all.then(() => (settled = true));
    while (!settled) {
        h.gates.shift()?.();
        await new Promise((r) => setImmediate(r));
    }
    assert.deepEqual(h.open().map((s) => s.port), [3002]);
});

test('stop during a pending start does not leak a server', async () => {
    const h = harness({ startDelay: true });
    const started = h.runtime.start(2395);
    const stopped = h.runtime.stop();
    let settled = false;
    void Promise.all([started, stopped]).then(() => (settled = true));
    while (!settled) {
        h.gates.shift()?.();
        await new Promise((r) => setImmediate(r));
    }
    assert.equal(h.open().length, 0);
});
