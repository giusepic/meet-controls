import { WebSocketServer } from 'ws';

export type SocketLike = {
    send(data: string): void;
    close(): void;
    on(ev: 'message', cb: (data: Buffer | string) => void): void;
    on(ev: 'close', cb: () => void): void;
};

// Any web page can open a WebSocket to loopback, so the Origin header is the
// guard: only a browser extension origin is let in. A missing Origin is refused.
// See docs/decisions/0002-reject-any-origin-but-chrome-extension.md.
export function isAllowedOrigin(origin: string | undefined): boolean {
    return typeof origin === 'string' && origin.startsWith('chrome-extension://');
}

export function startServer(opts: {
    port: number;
    onConnection: (socket: SocketLike) => void;
}): Promise<{ port: number; address: string; close(): Promise<void> }> {
    return new Promise((resolve, reject) => {
        // Loopback only: the host is deliberately not a parameter.
        const wss = new WebSocketServer({
            host: '127.0.0.1',
            port: opts.port,
            verifyClient: (info, done) => {
                if (isAllowedOrigin(info.origin)) done(true);
                else done(false, 403, 'Forbidden');
            },
        });

        const onStartError = (err: Error) => reject(err);
        wss.once('error', onStartError);

        wss.on('connection', (ws) => {
            opts.onConnection(ws as unknown as SocketLike);
        });

        wss.once('listening', () => {
            wss.off('error', onStartError);
            // Keep later runtime errors from becoming uncaught exceptions.
            wss.on('error', () => {});
            const addr = wss.address();
            if (addr === null || typeof addr === 'string') {
                reject(new Error('unexpected server address'));
                return;
            }
            resolve({
                port: addr.port,
                address: addr.address,
                close: () =>
                    new Promise<void>((done) => {
                        for (const client of wss.clients) client.terminate();
                        wss.close(() => done());
                    }),
            });
        });
    });
}
