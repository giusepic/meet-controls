// Socket lifecycle to the Stream Deck plugin: connect, hello on every open,
// keepalive ping, backoff reconnect. Pure: everything environmental is injected.
// The only destination is 127.0.0.1. Runs in the service worker, never a content
// script (ADR 0001); no other connection exists (ADR 0006).

import { PROTOCOL, validatePluginMessage } from './protocol.js'

const PING_MS = 20000
const BACKOFF_MS = [1000, 2000, 5000]

export function createConnection({ WebSocketImpl, getPort, timers, extensionVersion, onMessage, onStatus }) {
  let ws = null
  let state = 'closed'
  let running = false
  let attempt = 0
  let reconnectTimer = null
  let pingTimer = null
  let generation = 0

  function setStatus(s) {
    state = s
    onStatus(s)
  }

  function clearPing() {
    if (pingTimer !== null) {
      timers.clearInterval(pingTimer)
      pingTimer = null
    }
  }

  function clearReconnect() {
    if (reconnectTimer !== null) {
      timers.clearTimeout(reconnectTimer)
      reconnectTimer = null
    }
  }

  function send(msg) {
    if (!ws || state !== 'open') return false
    try {
      ws.send(JSON.stringify(msg))
      return true
    } catch (e) {
      return false
    }
  }

  function scheduleReconnect() {
    if (!running) return
    const delay = BACKOFF_MS[Math.min(attempt, BACKOFF_MS.length - 1)]
    attempt += 1
    clearReconnect()
    reconnectTimer = timers.setTimeout(() => {
      reconnectTimer = null
      connect()
    }, delay)
  }

  function connect() {
    if (!running) return
    const gen = ++generation
    setStatus('connecting')
    Promise.resolve()
      .then(getPort)
      .then((port) => {
        if (!running || gen !== generation) return
        const sock = new WebSocketImpl('ws://127.0.0.1:' + port)
        ws = sock
        let closed = false
        const onClosed = () => {
          if (closed || gen !== generation) return
          closed = true
          clearPing()
          ws = null
          setStatus('closed')
          scheduleReconnect()
        }
        sock.onopen = () => {
          if (gen !== generation) return
          attempt = 0
          // hello must be the first frame, so announce status only after it is sent.
          state = 'open'
          send({ type: 'hello', protocol: PROTOCOL, extensionVersion })
          clearPing()
          pingTimer = timers.setInterval(() => send({ type: 'ping' }), PING_MS)
          onStatus('open')
        }
        sock.onmessage = (ev) => {
          if (gen !== generation) return
          let obj
          try {
            obj = JSON.parse(ev.data)
          } catch (e) {
            console.warn('meet-extension: dropped non-JSON frame')
            return
          }
          const v = validatePluginMessage(obj)
          if (!v.ok) {
            console.warn('meet-extension: dropped invalid frame: ' + v.error)
            return
          }
          onMessage(v.msg)
        }
        sock.onclose = onClosed
        sock.onerror = onClosed
      })
      .catch(() => {
        if (!running || gen !== generation) return
        setStatus('closed')
        scheduleReconnect()
      })
  }

  function stop() {
    running = false
    generation += 1
    clearReconnect()
    clearPing()
    if (ws) {
      const s = ws
      ws = null
      s.onopen = s.onmessage = s.onclose = s.onerror = null
      try { s.close() } catch (e) { /* already closed */ }
    }
    if (state !== 'closed') setStatus('closed')
  }

  function start() {
    if (running) return
    running = true
    attempt = 0
    connect()
  }

  return { start, stop, send, status: () => state }
}
