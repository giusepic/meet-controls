// Service worker: owns the one socket to the plugin and routes between it and
// the Meet tabs. No Meet selectors here; reading and driving live in meet-dom.js.
import { createConnection } from './connection.js'
import { createTabRegistry } from './tabs.js'
import { createWindowFullscreen } from './window-fullscreen.js'
import { createBringForward } from './window-focus.js'
import { DEFAULT_PORT } from './protocol.js'

const registry = createTabRegistry()
const toggleFullscreen = createWindowFullscreen({ tabs: chrome.tabs, windows: chrome.windows })
const bringForward = createBringForward({ tabs: chrome.tabs, windows: chrome.windows })
const ports = new Map() // tabId -> Port
const pendingDiagnose = new Map() // id -> { respond, timer }
let nextDiagnoseId = 1
let lastPushed = ''

const NO_STATE = {
  type: 'state',
  inCall: false,
  mic: 'unknown',
  camera: 'unknown',
  hand: 'unknown',
  missing: [],
}

async function getPort() {
  try {
    const got = await chrome.storage.local.get('port')
    const p = got && got.port
    return Number.isInteger(p) && p > 0 && p < 65536 ? p : DEFAULT_PORT
  } catch (e) {
    return DEFAULT_PORT
  }
}

const connection = createConnection({
  WebSocketImpl: WebSocket,
  getPort,
  timers: {
    setTimeout: (f, ms) => setTimeout(f, ms),
    clearTimeout: (id) => clearTimeout(id),
    setInterval: (f, ms) => setInterval(f, ms),
    clearInterval: (id) => clearInterval(id),
  },
  extensionVersion: chrome.runtime.getManifest().version,
  onMessage: handlePluginMessage,
  onStatus: (s) => {
    if (s === 'open') pushState(true)
  },
})

function targetState() {
  const id = registry.target()
  const tab = id === null ? null : registry.get(id)
  return tab && tab.state ? tab.state : null
}

function pushState(force) {
  const state = targetState() || NO_STATE
  const json = JSON.stringify(state)
  if (!force && json === lastPushed) return
  if (connection.send(state)) lastPushed = json
}

function handlePluginMessage(msg) {
  if (msg.type !== 'command') return // pong: nothing to do
  const id = registry.target()
  const port = id === null ? undefined : ports.get(id)
  if (!port) {
    connection.send({ type: 'result', id: msg.id, ok: false, reason: 'no-meeting' })
    return
  }
  // Fullscreen acts on the browser window, so it is handled here, not in the page.
  if (msg.control === 'fullscreen') {
    toggleFullscreen(id).then(
      () => connection.send({ type: 'result', id: msg.id, ok: true }),
      () => connection.send({ type: 'result', id: msg.id, ok: false, reason: 'not-found' })
    )
    return
  }
  // Chat brings the call forward first, so the message box can take the keyboard. The page
  // is told whether the call was already in front: that is when the key closes the chat.
  if (msg.control === 'chat') {
    bringForward(id).then(
      (foreground) => forward(port, { ...msg, foreground }),
      () => forward(port, msg)
    )
    return
  }
  forward(port, msg)
}

function forward(port, msg) {
  try {
    port.postMessage(msg)
  } catch (e) {
    connection.send({ type: 'result', id: msg.id, ok: false, reason: 'no-meeting' })
  }
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'meet-tab' || !port.sender || !port.sender.tab) return
  const tabId = port.sender.tab.id
  ports.set(tabId, port)
  registry.update(tabId, {})

  port.onMessage.addListener((msg) => {
    if (!msg || typeof msg !== 'object') return
    if (msg.type === 'state' && msg.state) {
      registry.update(tabId, { inCall: !!msg.state.inCall, state: msg.state })
      pushState(false)
    } else if (msg.type === 'focus') {
      registry.update(tabId, { focusedAt: typeof msg.at === 'number' ? msg.at : Date.now() })
      pushState(false)
    } else if (msg.type === 'result') {
      const out = { type: 'result', id: msg.id, ok: msg.ok }
      if (msg.reason !== undefined) out.reason = msg.reason
      connection.send(out)
    } else if (msg.type === 'diagnostics') {
      const p = pendingDiagnose.get(msg.id)
      if (p) {
        clearTimeout(p.timer)
        pendingDiagnose.delete(msg.id)
        p.respond({ report: msg.report, fixture: msg.fixture })
      }
    }
  })

  port.onDisconnect.addListener(() => {
    if (ports.get(tabId) === port) {
      ports.delete(tabId)
      registry.remove(tabId)
    }
    pushState(false)
  })
})

function diagnose(respond) {
  const id = registry.target()
  const port = id === null ? undefined : ports.get(id)
  if (!port) {
    respond({ error: 'no-meeting' })
    return
  }
  const reqId = nextDiagnoseId++
  const timer = setTimeout(() => {
    pendingDiagnose.delete(reqId)
    respond({ error: 'timeout' })
  }, 5000)
  pendingDiagnose.set(reqId, { respond, timer })
  try {
    port.postMessage({ type: 'diagnose', id: reqId })
  } catch (e) {
    clearTimeout(timer)
    pendingDiagnose.delete(reqId)
    respond({ error: 'no-meeting' })
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, respond) => {
  if (!msg) return false
  if (msg.type === 'status') {
    getPort().then((port) => {
      const s = targetState()
      respond({
        connection: connection.status(),
        port,
        target: s ? { inCall: s.inCall, missing: s.missing } : null,
      })
    })
    return true
  }
  if (msg.type === 'diagnose') {
    diagnose(respond)
    return true
  }
  if (msg.type === 'setPort') {
    if (!Number.isInteger(msg.port) || msg.port < 1024 || msg.port > 65535) {
      respond({ ok: false, error: 'bad-port' })
      return false
    }
    chrome.storage.local.set({ port: msg.port }).then(
      () => {
        connection.stop()
        connection.start()
        respond({ ok: true })
      },
      () => respond({ ok: false })
    )
    return true
  }
  return false
})

connection.start()
