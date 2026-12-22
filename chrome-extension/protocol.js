// Wire contract between the extension and the Meet Controls plugin.
// Pinned against stream-deck-plugin's byte-identical copy of protocol-examples.json.

export const DEFAULT_PORT = 2395
export const PROTOCOL = 1

export const CONTROLS = ['mic', 'camera', 'hand', 'chat', 'people', 'leave', 'react', 'fullscreen']
export const TOGGLE_STATES = ['mic', 'camera', 'hand']

const OPS = ['toggle', 'on', 'off']
const STATE_VALUES = ['on', 'off', 'unknown']
const REASONS = ['not-found', 'no-meeting', 'bad-command']

const ok = (msg) => ({ ok: true, msg })
const bad = (error) => ({ ok: false, error })
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

function validateCommand(o) {
  if (!Number.isInteger(o.id) || o.id <= 0) return bad('command: id must be a positive integer')
  if (!CONTROLS.includes(o.control)) return bad('command: unknown control')
  if (TOGGLE_STATES.includes(o.control)) {
    if (!OPS.includes(o.op)) return bad('command: op must be toggle, on or off')
  } else if (o.op !== undefined && o.op !== 'toggle') {
    return bad('command: op must be absent or toggle for this control')
  }
  if (o.control === 'react') {
    if (typeof o.emoji !== 'string' || o.emoji.length === 0) return bad('command: react needs a non-empty emoji')
  }
  return ok(o)
}

export function validatePluginMessage(obj) {
  if (!isObject(obj)) return bad('message must be an object')
  if (obj.type === 'command') return validateCommand(obj)
  if (obj.type === 'pong') return ok(obj)
  return bad('unknown message type for plugin to extension')
}

function validateState(o) {
  if (typeof o.inCall !== 'boolean') return bad('state: inCall must be a boolean')
  for (const k of TOGGLE_STATES) {
    if (!STATE_VALUES.includes(o[k])) return bad('state: ' + k + ' must be on, off or unknown')
  }
  if (!Array.isArray(o.missing) || !o.missing.every((c) => CONTROLS.includes(c))) {
    return bad('state: missing must be an array of controls')
  }
  return ok(o)
}

function validateResult(o) {
  if (!Number.isInteger(o.id) || o.id <= 0) return bad('result: id must be a positive integer')
  if (typeof o.ok !== 'boolean') return bad('result: ok must be a boolean')
  if (!o.ok && !REASONS.includes(o.reason)) return bad('result: failed result needs a valid reason')
  return ok(o)
}

export function validateExtensionMessage(obj) {
  if (!isObject(obj)) return bad('message must be an object')
  switch (obj.type) {
    case 'hello':
      if (!Number.isInteger(obj.protocol)) return bad('hello: protocol must be an integer')
      if (typeof obj.extensionVersion !== 'string') return bad('hello: extensionVersion must be a string')
      return ok(obj)
    case 'state':
      return validateState(obj)
    case 'result':
      return validateResult(obj)
    case 'ping':
      return ok(obj)
    default:
      return bad('unknown message type for extension to plugin')
  }
}
