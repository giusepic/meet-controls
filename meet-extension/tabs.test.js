import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createTabRegistry } from './tabs.js'

test('empty registry has no target', () => {
  assert.equal(createTabRegistry().target(), null)
})

test('single tab is the target', () => {
  const r = createTabRegistry()
  r.update(7, { focusedAt: 1 })
  assert.equal(r.target(), 7)
})

test('target prefers in-call over a more recently focused non-call tab', () => {
  const r = createTabRegistry()
  r.update(1, { inCall: true, focusedAt: 10 })
  r.update(2, { inCall: false, focusedAt: 99 })
  assert.equal(r.target(), 1)
})

test('two in-call tabs: most recently focused wins', () => {
  const r = createTabRegistry()
  r.update(1, { inCall: true, focusedAt: 10 })
  r.update(2, { inCall: true, focusedAt: 20 })
  assert.equal(r.target(), 2)
})

test('removing the target falls back', () => {
  const r = createTabRegistry()
  r.update(1, { inCall: true, focusedAt: 10 })
  r.update(2, { inCall: true, focusedAt: 20 })
  r.update(3, { inCall: false, focusedAt: 30 })
  r.remove(2)
  assert.equal(r.target(), 1)
  r.remove(1)
  assert.equal(r.target(), 3)
  r.remove(3)
  assert.equal(r.target(), null)
})

test('update merges patches', () => {
  const r = createTabRegistry()
  r.update(1, { inCall: true })
  r.update(1, { focusedAt: 5, state: { mic: 'on' } })
  assert.deepEqual(r.get(1), { inCall: true, focusedAt: 5, state: { mic: 'on' } })
  assert.equal(r.get(2), undefined)
})
