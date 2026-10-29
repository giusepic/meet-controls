import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRouter } from './router.ts';
import type { SocketLike } from './server.ts';

type FakeSocket = SocketLike & {
    sent: string[];
    receive(msg: unknown): void;
    receiveRaw(raw: Buffer | string): void;
    drop(): void;
};

function fakeSocket(): FakeSocket {
    let onMessage: (d: Buffer | string) => void = () => {};
    let onClose: () => void = () => {};
    const sent: string[] = [];
    return {
        sent,
        send: (d: string) => {
            sent.push(d);
        },
        close: () => {},
        on(ev: 'message' | 'close', cb: any) {
            if (ev === 'message') onMessage = cb;
            else onClose = cb;
        },
        receive: (msg) => onMessage(JSON.stringify(msg)),
        receiveRaw: (raw) => onMessage(raw),
        drop: () => onClose(),
    };
}

function fakeTimers() {
    let next = 1;
    const pending = new Map<number, { cb: () => void; ms: number }>();
    return {
        timers: {
            setTimeout: (cb: () => void, ms: number) => {
                const id = next++;
                pending.set(id, { cb, ms });
                return id as unknown as ReturnType<typeof setTimeout>;
            },
            clearTimeout: (id: ReturnType<typeof setTimeout>) => {
                pending.delete(id as unknown as number);
            },
        },
        pending,
        fireAll() {
            for (const [id, t] of [...pending]) {
                pending.delete(id);
                t.cb();
            }
        },
    };
}

const hello = (protocol = 1) => ({ type: 'hello', protocol, extensionVersion: '1.0.0' });
const state = (inCall: boolean, extra: Record<string, unknown> = {}) => ({
    type: 'state',
    inCall,
    mic: 'on',
    camera: 'off',
    hand: 'off',
    missing: [],
    ...extra,
});
const cmd = { control: 'mic', op: 'toggle' } as const;
const lastCommand = (s: FakeSocket) => JSON.parse(s.sent[s.sent.length - 1]);

function setup() {
    const ft = fakeTimers();
    const router = createRouter({ timers: ft.timers });
    return { ft, router };
}

function client(router: ReturnType<typeof createRouter>, h: unknown = hello()) {
    const s = fakeSocket();
    router.attach(s);
    if (h) s.receive(h);
    return s;
}

test('no client -> no-extension, immediately', async () => {
    const { router, ft } = setup();
    assert.deepEqual(router.status(), { kind: 'no-extension' });
    assert.deepEqual(await router.command(cmd), { ok: false, reason: 'no-extension' });
    assert.equal(ft.pending.size, 0);
});

test('a client before hello is not counted', async () => {
    const { router } = setup();
    const s = client(router, null);
    assert.deepEqual(router.status(), { kind: 'no-extension' });
    s.receive(state(true));
    assert.deepEqual(router.status(), { kind: 'no-extension' });
    assert.deepEqual(await router.command(cmd), { ok: false, reason: 'no-extension' });
    assert.equal(s.sent.length, 0);
});

test('protocol 2 hello -> outdated status and outdated result, nothing sent', async () => {
    const { router } = setup();
    const s = client(router, hello(2));
    assert.deepEqual(router.status(), { kind: 'outdated' });
    assert.deepEqual(await router.command(cmd), { ok: false, reason: 'outdated' });
    assert.equal(s.sent.length, 0);
});

test('an outdated client never receives commands while a current one is connected', async () => {
    const { router } = setup();
    const old = client(router, hello(2));
    const cur = client(router);
    const p = router.command(cmd);
    assert.equal(old.sent.length, 0);
    cur.receive({ type: 'result', id: lastCommand(cur).id, ok: true });
    assert.deepEqual(await p, { ok: true });
});

test('command reaches the in-call client of two', async () => {
    const { router } = setup();
    const a = client(router);
    a.receive(state(true));
    const b = client(router);
    b.receive(state(false));
    const p = router.command(cmd);
    assert.equal(b.sent.length, 0);
    assert.equal(a.sent.length, 1);
    const sent = lastCommand(a);
    assert.equal(sent.type, 'command');
    assert.equal(sent.control, 'mic');
    assert.equal(sent.op, 'toggle');
    a.receive({ type: 'result', id: sent.id, ok: true });
    assert.deepEqual(await p, { ok: true });
    const { type: _t, ...expected } = state(true);
    assert.deepEqual(router.status(), { kind: 'connected', clients: 2, state: expected });
});

test('falls back to the most recent hello when none is in call', async () => {
    const { router } = setup();
    const a = client(router);
    a.receive(state(false));
    const b = client(router);
    void router.command(cmd);
    assert.equal(a.sent.length, 0);
    assert.equal(b.sent.length, 1);
});

test('the most recently in-call client wins; leaving the call releases it', () => {
    const { router } = setup();
    const a = client(router);
    const b = client(router);
    a.receive(state(true));
    b.receive(state(true));
    void router.command(cmd);
    assert.equal(a.sent.length, 0);
    assert.equal(b.sent.length, 1);
    b.receive(state(false));
    void router.command(cmd);
    assert.equal(a.sent.length, 1);
});

test('a result resolves the matching id only, and only from the client it was sent to', async () => {
    const { router, ft } = setup();
    const a = client(router);
    a.receive(state(true));
    const other = client(router);
    const p1 = router.command({ control: 'mic' });
    const p2 = router.command({ control: 'camera' });
    const id1 = JSON.parse(a.sent[0]).id;
    const id2 = JSON.parse(a.sent[1]).id;
    assert.ok(id2 > id1);
    let settled1 = false;
    p1.then(() => (settled1 = true));
    other.receive({ type: 'result', id: id1, ok: true }); // wrong client
    a.receive({ type: 'result', id: 999, ok: true }); // unknown id
    a.receive({ type: 'result', id: id2, ok: false, reason: 'not-found' });
    assert.deepEqual(await p2, { ok: false, reason: 'not-found' });
    await Promise.resolve();
    assert.equal(settled1, false);
    a.receive({ type: 'result', id: id1, ok: true });
    assert.deepEqual(await p1, { ok: true });
    assert.equal(ft.pending.size, 0);
});

test('no result within 2000 ms -> timeout', async () => {
    const { router, ft } = setup();
    const a = client(router);
    const p = router.command(cmd);
    assert.equal(ft.pending.size, 1);
    assert.equal([...ft.pending.values()][0].ms, 2000);
    ft.fireAll();
    assert.deepEqual(await p, { ok: false, reason: 'timeout' });
});

test('client close -> status updates and its pending commands resolve timeout, timers cleared', async () => {
    const { router, ft } = setup();
    const a = client(router);
    a.receive(state(true));
    const p = router.command(cmd);
    assert.equal(ft.pending.size, 1);
    a.drop();
    assert.deepEqual(await p, { ok: false, reason: 'timeout' });
    assert.equal(ft.pending.size, 0);
    assert.deepEqual(router.status(), { kind: 'no-extension' });
});

test('closing one of two clients leaves the other connected', () => {
    const { router } = setup();
    const a = client(router);
    const b = client(router);
    a.drop();
    const st = router.status();
    assert.equal(st.kind, 'connected');
    if (st.kind === 'connected') assert.equal(st.clients, 1);
    void router.command(cmd);
    assert.equal(b.sent.length, 1);
});

test('ping is answered with pong', () => {
    const { router } = setup();
    const a = client(router);
    a.receive({ type: 'ping' });
    assert.deepEqual(lastCommand(a), { type: 'pong' });
});

test('malformed frames are dropped without throwing', () => {
    const { router } = setup();
    const a = client(router);
    a.receiveRaw('not json');
    a.receiveRaw('{"type":"nope"}');
    a.receiveRaw(Buffer.from('{"type":"state","inCall":"yes"}'));
    assert.equal(a.sent.length, 0);
    assert.equal(router.status().kind, 'connected');
});

test('onChange fires on attach, hello, state and close; unsubscribe works', () => {
    const { router } = setup();
    let n = 0;
    const off = router.onChange(() => n++);
    const s = fakeSocket();
    router.attach(s);
    assert.equal(n, 1);
    s.receive(hello());
    assert.equal(n, 2);
    s.receive(state(true));
    assert.equal(n, 3);
    s.drop();
    assert.equal(n, 4);
    off();
    client(router);
    assert.equal(n, 4);
});

test('a throwing subscriber does not break the router or other subscribers', () => {
    const { router } = setup();
    let n = 0;
    router.onChange(() => {
        throw new Error('boom');
    });
    router.onChange(() => n++);
    const a = client(router);
    assert.ok(n >= 2);
    assert.equal(router.status().kind, 'connected');
    a.receive(state(true));
});
