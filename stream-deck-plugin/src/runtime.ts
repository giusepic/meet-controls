import { DEFAULT_PORT } from './protocol.ts';
import type { Router, RouterStatus, Timers } from './router.ts';
import type { SocketLike } from './server.ts';

type ServerHandle = { close(): Promise<void> };

export const RETRY_MS = 5000;

export type RuntimeDeps = {
    timers?: Timers;
    retryMs?: number;
    startServer: (opts: { port: number; onConnection: (socket: SocketLike) => void }) => Promise<ServerHandle>;
    createRouter: () => Router;
    log: (message: string) => void;
};

export type Runtime = {
    start(port: number): Promise<void>;
    setPort(port: number): Promise<void>;
    router: Router;
    /** The router's status, or port-busy while the port cannot be listened on. */
    status(): RouterStatus;
    /** Fires on every router change and whenever the port-busy state changes. */
    onChange(cb: () => void): () => void;
    stop(): Promise<void>;
};

/** Integer 1024-65535, else the default. Digit strings (from settings) are accepted. */
export function validPort(port: unknown): number {
    const n = typeof port === 'string' && /^\d+$/.test(port) ? Number(port) : port;
    return typeof n === 'number' && Number.isInteger(n) && n >= 1024 && n <= 65535 ? n : DEFAULT_PORT;
}

export function createRuntime(deps: RuntimeDeps): Runtime {
    const router = deps.createRouter();
    let server: ServerHandle | null = null;
    let currentPort: number | null = null;
    let queue: Promise<void> = Promise.resolve();
    const timers: Timers = deps.timers ?? { setTimeout: (cb, ms) => setTimeout(cb, ms), clearTimeout: (h) => clearTimeout(h) };
    const retryMs = deps.retryMs ?? RETRY_MS;
    let busyPort: number | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let generation = 0; // bumped by every start/setPort/stop; a stale retry does nothing
    const subscribers = new Set<() => void>();

    const notify = () => {
        for (const cb of [...subscribers]) {
            try {
                cb();
            } catch {
                // a faulty subscriber must not break the runtime
            }
        }
    };
    router.onChange(notify);

    const cancelRetry = () => {
        generation += 1;
        if (retryTimer !== null) {
            timers.clearTimeout(retryTimer);
            retryTimer = null;
        }
    };

    const setBusy = (port: number | null) => {
        if (busyPort === port) return;
        busyPort = port;
        notify();
    };

    // Every operation runs after the previous one has finished, so two servers can
    // never be listening at once and a stop() can never overtake a pending start.
    const serialise = (op: () => Promise<void>): Promise<void> => {
        const run = queue.then(op);
        queue = run.catch(() => {});
        return run;
    };

    const closeCurrent = async () => {
        const old = server;
        server = null;
        currentPort = null;
        if (!old) return;
        try {
            await old.close();
        } catch (err) {
            deps.log(`meet-controls: closing the server failed: ${String(err)}`);
        }
    };

    const open = async (port: number, gen: number) => {
        try {
            server = await deps.startServer({ port, onConnection: (socket) => router.attach(socket) });
            currentPort = port;
            deps.log(`meet-controls: listening on 127.0.0.1:${port}`);
            setBusy(null);
        } catch (err) {
            // Never throws: the plugin stays alive and reports port-busy, retrying every retryMs.
            server = null;
            currentPort = null;
            deps.log(`meet-controls: could not listen on ${port}: ${String((err as { code?: string }).code ?? err)} ${String(err)}`);
            setBusy(port);
            if (gen === generation) scheduleRetry(port, gen);
        }
    };

    function scheduleRetry(port: number, gen: number) {
        const handle = timers.setTimeout(() => {
            retryTimer = null;
            void serialise(async () => {
                if (gen !== generation || server) return;
                await open(port, gen);
            });
        }, retryMs);
        (handle as { unref?: () => void }).unref?.(); // never keep the process alive for a retry
        retryTimer = handle;
    }

    const restart = async (raw: number, gen: number) => {
        const port = validPort(raw);
        // Same port, server up: nothing to do. (After a failed start, server is null, so it retries.)
        if (server && currentPort === port) return;
        await closeCurrent();
        await open(port, gen);
    };

    return {
        router,
        status: () => (busyPort !== null ? { kind: 'port-busy', port: busyPort } : router.status()),
        onChange(cb) {
            subscribers.add(cb);
            return () => {
                subscribers.delete(cb);
            };
        },
        start(port) {
            cancelRetry();
            const gen = generation;
            return serialise(() => restart(port, gen));
        },
        setPort(port) {
            cancelRetry();
            const gen = generation;
            return serialise(() => restart(port, gen));
        },
        stop() {
            cancelRetry();
            return serialise(async () => {
                await closeCurrent();
                setBusy(null);
            });
        },
    };
}
