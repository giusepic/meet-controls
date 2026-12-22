import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { isAllowedOrigin, startServer } from './server.ts';
import type { SocketLike } from './server.ts';

const EXT = 'chrome-extension://abcdefghijklmnop';

const servers: Array<{ close(): Promise<void> }> = [];
const clients: WebSocket[] = [];

after(async () => {
    for (const c of clients) c.terminate();
    for (const s of servers) await s.close();
});

async function start(onConnection: (s: SocketLike) => void = () => {}, port = 0) {
    const srv = await startServer({ port, onConnection });
    servers.push(srv);
    return srv;
}

function connect(port: number, origin?: string): WebSocket {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`, origin === undefined ? {} : { origin });
    clients.push(ws);
    return ws;
}

function outcome(ws: WebSocket): Promise<{ opened: true } | { status: number }> {
    return new Promise((resolve, reject) => {
        ws.on('open', () => resolve({ opened: true }));
        ws.on('unexpected-response', (_req, res) => {
            resolve({ status: res.statusCode ?? 0 });
            res.resume();
        });
        ws.on('error', (err) => {
            if (!(err instanceof Error) || !/Unexpected server response/.test(err.message)) reject(err);
        });
    });
}

test('isAllowedOrigin allows only chrome-extension origins', () => {
    assert.equal(isAllowedOrigin(EXT), true);
    assert.equal(isAllowedOrigin('https://meet.google.com'), false);
    assert.equal(isAllowedOrigin(undefined), false);
    assert.equal(isAllowedOrigin(''), false);
});

test('accepts chrome-extension origin', async () => {
    let got: SocketLike | undefined;
    const srv = await start((s) => { got = s; });
    const ws = connect(srv.port, EXT);
    assert.deepEqual(await outcome(ws), { opened: true });
    assert.ok(got);
    ws.close();
});

test('rejects https://meet.google.com with 403', async () => {
    const srv = await start();
    assert.deepEqual(await outcome(connect(srv.port, 'https://meet.google.com')), { status: 403 });
});

test('rejects https://evil.example with 403', async () => {
    const srv = await start();
    assert.deepEqual(await outcome(connect(srv.port, 'https://evil.example')), { status: 403 });
});

test('rejects a missing Origin with 403', async () => {
    const srv = await start();
    assert.deepEqual(await outcome(connect(srv.port)), { status: 403 });
});

test('binds 127.0.0.1', async () => {
    const srv = await start();
    assert.equal(srv.address, '127.0.0.1');
});

test('close() terminates clients and frees the port', async () => {
    const srv = await startServer({ port: 0, onConnection: () => {} });
    const ws = connect(srv.port, EXT);
    await outcome(ws);
    const closed = new Promise<void>((r) => ws.on('close', () => r()));
    await srv.close();
    await closed;
    const again = await startServer({ port: srv.port, onConnection: () => {} });
    servers.push(again);
    assert.equal(again.port, srv.port);
});

test('EADDRINUSE rejects the promise', async () => {
    const srv = await start();
    await assert.rejects(startServer({ port: srv.port, onConnection: () => {} }), (e: NodeJS.ErrnoException) => e.code === 'EADDRINUSE');
});
