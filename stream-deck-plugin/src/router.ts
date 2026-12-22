import { PROTOCOL, parseExtensionMessage } from './protocol.ts';
import type { Command, CommandResult, MeetState } from './protocol.ts';
import type { SocketLike } from './server.ts';

export type RouterStatus =
    | { kind: 'no-extension' }
    | { kind: 'outdated' }
    // Never returned by the router: the runtime reports it when it cannot listen.
    | { kind: 'port-busy'; port: number }
    | { kind: 'connected'; clients: number; state: MeetState | null };

export type Timers = {
    setTimeout: (cb: () => void, ms: number) => ReturnType<typeof setTimeout>;
    clearTimeout: (handle: ReturnType<typeof setTimeout>) => void;
};

export type Router = {
    attach(socket: SocketLike): void;
    command(cmd: Command): Promise<CommandResult>;
    status(): RouterStatus;
    onChange(cb: () => void): () => void;
};

type Client = {
    socket: SocketLike;
    helloSeq: number; // 0 until a valid hello
    outdated: boolean;
    state: MeetState | null;
    inCallSeq: number; // sequence of the latest state, when that state had inCall: true; else 0
};

type Pending = {
    client: Client;
    resolve: (r: CommandResult) => void;
    timer: ReturnType<typeof setTimeout>;
};

export function createRouter(opts: { timers?: Timers; resultTimeoutMs?: number } = {}): Router {
    const timers: Timers = opts.timers ?? { setTimeout: (cb, ms) => setTimeout(cb, ms), clearTimeout: (h) => clearTimeout(h) };
    const resultTimeoutMs = opts.resultTimeoutMs ?? 2000;

    const clients = new Set<Client>();
    const pending = new Map<number, Pending>();
    const subscribers = new Set<() => void>();
    let seq = 0;
    let nextId = 1;

    const notify = () => {
        for (const cb of [...subscribers]) {
            try {
                cb();
            } catch {
                // A faulty subscriber must not break the router or the others.
            }
        }
    };

    const helloed = () => [...clients].filter((c) => c.helloSeq > 0);
    const usable = () => helloed().filter((c) => !c.outdated);

    // In-call client most recently seen in call; else the most recent hello.
    const active = (): Client | null => {
        const list = usable();
        if (list.length === 0) return null;
        const inCall = list.filter((c) => c.inCallSeq > 0);
        if (inCall.length > 0) return inCall.reduce((a, b) => (b.inCallSeq > a.inCallSeq ? b : a));
        return list.reduce((a, b) => (b.helloSeq > a.helloSeq ? b : a));
    };

    const settle = (id: number, result: CommandResult) => {
        const p = pending.get(id);
        if (!p) return;
        pending.delete(id);
        timers.clearTimeout(p.timer);
        p.resolve(result);
    };

    const handle = (client: Client, data: Buffer | string) => {
        const msg = parseExtensionMessage(typeof data === 'string' ? data : data.toString('utf8'));
        if (!msg) return;
        if (msg.type === 'hello') {
            client.helloSeq = ++seq;
            client.outdated = msg.protocol !== PROTOCOL;
            notify();
            return;
        }
        if (client.helloSeq === 0) return; // nothing counts before a valid hello
        switch (msg.type) {
            case 'state': {
                const { type: _type, ...state } = msg;
                client.state = state;
                client.inCallSeq = state.inCall ? ++seq : 0;
                notify();
                return;
            }
            case 'result': {
                const p = pending.get(msg.id);
                if (!p || p.client !== client) return;
                settle(msg.id, msg.ok ? { ok: true } : { ok: false, reason: msg.reason });
                return;
            }
            case 'ping':
                try {
                    client.socket.send(JSON.stringify({ type: 'pong' }));
                } catch {
                    // socket already gone; its close event will clean up
                }
                return;
        }
    };

    return {
        attach(socket) {
            const client: Client = { socket, helloSeq: 0, outdated: false, state: null, inCallSeq: 0 };
            clients.add(client);
            socket.on('message', (data) => {
                try {
                    handle(client, data);
                } catch {
                    // a bad frame must never take the plugin down
                }
            });
            socket.on('close', () => {
                if (!clients.delete(client)) return;
                for (const [id, p] of [...pending]) {
                    if (p.client === client) settle(id, { ok: false, reason: 'timeout' });
                }
                notify();
            });
            notify();
        },

        command(cmd) {
            const target = active();
            if (!target) {
                const reason = helloed().length > 0 ? 'outdated' : 'no-extension';
                return Promise.resolve({ ok: false, reason });
            }
            const id = nextId++;
            return new Promise<CommandResult>((resolve) => {
                const timer = timers.setTimeout(() => settle(id, { ok: false, reason: 'timeout' }), resultTimeoutMs);
                pending.set(id, { client: target, resolve, timer });
                try {
                    target.socket.send(JSON.stringify({ type: 'command', id, ...cmd }));
                } catch {
                    settle(id, { ok: false, reason: 'timeout' });
                }
            });
        },

        status() {
            const list = usable();
            if (list.length === 0) return helloed().length > 0 ? { kind: 'outdated' } : { kind: 'no-extension' };
            return { kind: 'connected', clients: list.length, state: active()?.state ?? null };
        },

        onChange(cb) {
            subscribers.add(cb);
            return () => {
                subscribers.delete(cb);
            };
        },
    };
}
