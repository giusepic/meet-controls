import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  DEFAULT_PORT,
  PROTOCOL,
  validatePluginMessage,
  validateExtensionMessage,
} from './protocol.js'

const examples = JSON.parse(readFileSync(new URL('./protocol-examples.json', import.meta.url), 'utf8'))

test('every valid example validates on the side that receives it', () => {
  for (const m of examples.valid.pluginToExtension) {
    const r = validatePluginMessage(m)
    assert.equal(r.ok, true, JSON.stringify(m) + ' -> ' + r.error)
  }
  for (const m of examples.valid.extensionToPlugin) {
    const r = validateExtensionMessage(m)
    assert.equal(r.ok, true, JSON.stringify(m) + ' -> ' + r.error)
  }
})

test('every invalid example is rejected with an error string', () => {
  for (const m of examples.invalid.pluginToExtension) {
    const r = validatePluginMessage(m)
    assert.equal(r.ok, false, JSON.stringify(m))
    assert.equal(typeof r.error, 'string')
    assert.ok(r.error.length > 0)
  }
  for (const m of examples.invalid.extensionToPlugin) {
    const r = validateExtensionMessage(m)
    assert.equal(r.ok, false, JSON.stringify(m))
    assert.equal(typeof r.error, 'string')
    assert.ok(r.error.length > 0)
  }
})

test('defaultPort and protocol in the examples equal DEFAULT_PORT and PROTOCOL', () => {
  assert.equal(examples.defaultPort, DEFAULT_PORT)
  assert.equal(examples.protocol, PROTOCOL)
})

test('extra keys are ignored', () => {
  const c = validatePluginMessage({ type: 'command', id: 3, control: 'hand', op: 'on', extra: { a: 1 } })
  assert.equal(c.ok, true)
  const p = validatePluginMessage({ type: 'pong', whatever: 1 })
  assert.equal(p.ok, true)
  const h = validateExtensionMessage({ type: 'hello', protocol: 1, extensionVersion: '1.0.0', extra: 1 })
  assert.equal(h.ok, true)
})

test('every example type is covered', () => {
  const t = (a) => new Set(a.map((m) => m.type))
  assert.deepEqual([...t(examples.valid.pluginToExtension)].sort(), ['command', 'pong'])
  assert.deepEqual([...t(examples.valid.extensionToPlugin)].sort(), ['hello', 'ping', 'result', 'state'])
})
