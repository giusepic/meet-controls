import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createConnection } from './connection.js'
import { PROTOCOL } from './protocol.js'

class FakeWS {
  static instances = []
  constructor(url) {
    this.url = url
    this.sent = []
    FakeWS.instances.push(this)
  }
  send(data) { this.sent.push(JSON.parse(data)) }
  close() {}
  open() { this.onopen && this.onopen() }
  recv(data) { this.onmessage && this.onmessage({ data: typeof data === 'string' ? data : JSON.stringify(data) }) }
  drop() { this.onclose && this.onclose() }
}

function fakeTimers() {
  let now = 0
  let next = 1
  const items = new Map()
  return {
    setTimeout(fn, ms) { const id = next++; items.set(id, { fn, at: now + ms, every: 0 }); return id },
    clearTimeout(id) { items.delete(id) },
    setInterval(fn, ms) { const id = next++; items.set(id, { fn, at: now + ms, every: ms }); return id },
    clearInterval(id) { items.delete(id) },
    pending() { return items.size },
    intervals() { return [...items.values()].filter((t) => t.every).length },
    nextDelay() {
      let min = Infinity
      for (const t of items.values()) min = Math.min(min, t.at - now)
      return min
    },
    tick(ms) {
      const end = now + ms
      for (;;) {
        let id = null
        let at = Infinity
        for (const [i, t] of items) if (t.at <= end && t.at < at) { id = i; at = t.at }
        if (id === null) break
        const t = items.get(id)
        now = t.at
        if (t.every) t.at += t.every
        else items.delete(id)
        t.fn()
      }
      now = end
    },
  }
}

const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve() }

function setup(opts = {}) {
  FakeWS.instances = []
  const timers = fakeTimers()
  const messages = []
  const statuses = []
  const conn = createConnection({
    WebSocketImpl: FakeWS,
    getPort: opts.getPort || (async () => 2395),
    timers,
    extensionVersion: '1.0.0',
    onMessage: (m) => messages.push(m),
    onStatus: (s) => statuses.push(s),
  })
  return { conn, timers, messages, statuses }
}

const last = () => FakeWS.instances[FakeWS.instances.length - 1]

test('sends hello with protocol 1 on open', async () => {
  const { conn, statuses } = setup()
  conn.start()
  await flush()
  assert.deepEqual(statuses, ['connecting'])
  last().open()
  assert.deepEqual(last().sent[0], { type: 'hello', protocol: PROTOCOL, extensionVersion: '1.0.0' })
  assert.equal(PROTOCOL, 1)
  assert.equal(statuses[statuses.length - 1], 'open')
  assert.equal(conn.status(), 'open')
})

test('pings every 20000 ms while open and stops after close', async () => {
  const { conn, timers } = setup()
  conn.start()
  await flush()
  last().open()
  const pings = () => last().sent.filter((m) => m.type === 'ping').length
  timers.tick(19999)
  assert.equal(pings(), 0)
  timers.tick(1)
  assert.equal(pings(), 1)
  timers.tick(40000)
  assert.equal(pings(), 3)
  assert.equal(timers.intervals(), 1)
  const ws = last()
  ws.drop()
  assert.equal(timers.intervals(), 0)
  const before = ws.sent.length
  timers.tick(1000) // reconnect fires; the new socket is not opened yet
  assert.equal(timers.intervals(), 0)
  assert.equal(ws.sent.length, before)
})

test('hello is the first frame even when onStatus(open) sends state', async () => {
  FakeWS.instances = []
  const timers = fakeTimers()
  let conn
  conn = createConnection({
    WebSocketImpl: FakeWS,
    getPort: async () => 2395,
    timers,
    extensionVersion: '1.0.0',
    onMessage: () => {},
    onStatus: (s) => {
      if (s === 'open') conn.send({ type: 'state', inCall: false })
    },
  })
  conn.start()
  await flush()
  last().open()
  assert.equal(last().sent[0].type, 'hello')
  assert.equal(last().sent[1].type, 'state')
})

test('backoff sequence is 1000, 2000, 5000, 5000', async () => {
  const { conn, timers } = setup()
  conn.start()
  await flush()
  const delays = []
  for (let i = 0; i < 4; i++) {
    last().drop()
    delays.push(timers.nextDelay())
    timers.tick(timers.nextDelay())
    await flush()
  }
  assert.deepEqual(delays, [1000, 2000, 5000, 5000])
})

test('a successful open resets backoff', async () => {
  const { conn, timers } = setup()
  conn.start()
  await flush()
  last().drop()
  timers.tick(1000)
  await flush()
  last().drop()
  assert.equal(timers.nextDelay(), 2000)
  timers.tick(2000)
  await flush()
  last().open()
  last().drop()
  assert.equal(timers.nextDelay(), 1000)
})

test('reconnects and re-announces after close', async () => {
  const { conn, timers } = setup()
  conn.start()
  await flush()
  last().open()
  last().drop()
  assert.equal(conn.status(), 'closed')
  timers.tick(1000)
  await flush()
  assert.equal(FakeWS.instances.length, 2)
  last().open()
  assert.equal(last().sent[0].type, 'hello')
  assert.equal(last().sent[0].protocol, PROTOCOL)
})

test('invalid frames are dropped, valid ones reach onMessage', async () => {
  const { conn, messages } = setup()
  const warn = console.warn
  console.warn = () => {}
  try {
    conn.start()
    await flush()
    last().open()
    last().recv('not json{')
    last().recv({ type: 'bogus' })
    last().recv({ type: 'command', id: 1, control: 'nope' })
    assert.deepEqual(messages, [])
    last().recv({ type: 'command', id: 2, control: 'mic', op: 'toggle' })
    last().recv({ type: 'pong' })
    assert.deepEqual(messages, [{ type: 'command', id: 2, control: 'mic', op: 'toggle' }, { type: 'pong' }])
  } finally {
    console.warn = warn
  }
})

test('uses the port from getPort in the URL', async () => {
  const { conn } = setup({ getPort: async () => 4242 })
  conn.start()
  await flush()
  assert.equal(last().url, 'ws://127.0.0.1:4242')
})

test('stop() cancels a pending reconnect', async () => {
  const { conn, timers } = setup()
  conn.start()
  await flush()
  last().drop()
  assert.equal(timers.pending(), 1)
  conn.stop()
  assert.equal(timers.pending(), 0)
  timers.tick(60000)
  await flush()
  assert.equal(FakeWS.instances.length, 1)
  assert.equal(conn.send({ type: 'ping' }), false)
})
