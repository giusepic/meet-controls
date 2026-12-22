import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createBringForward } from './window-focus.js'

function fakeChrome({ active, focused, state = 'normal' }) {
  const calls = []
  return {
    calls,
    tabs: {
      get: async (tabId) => ({ id: tabId, windowId: 9, active }),
      update: async (tabId, props) => { calls.push(['tab', tabId, props]) },
    },
    windows: {
      get: async (id) => ({ id, focused, state }),
      update: async (id, props) => { calls.push(['window', id, props]) },
    },
  }
}

test('already in front (active tab, focused window): touches nothing and says so', async () => {
  const c = fakeChrome({ active: true, focused: true })
  assert.equal(await createBringForward(c)(4), true)
  assert.deepEqual(c.calls, [])
})

test('window behind another app: focuses the window, reports it was not in front', async () => {
  const c = fakeChrome({ active: true, focused: false })
  assert.equal(await createBringForward(c)(4), false)
  assert.deepEqual(c.calls, [['window', 9, { focused: true }]])
})

test('call in a background tab of the focused window: switches tab, still not in front', async () => {
  const c = fakeChrome({ active: false, focused: true })
  assert.equal(await createBringForward(c)(4), false)
  assert.deepEqual(c.calls, [
    ['tab', 4, { active: true }],
    ['window', 9, { focused: true }],
  ])
})

test('a minimized window is restored as it is focused', async () => {
  const c = fakeChrome({ active: true, focused: false, state: 'minimized' })
  assert.equal(await createBringForward(c)(4), false)
  assert.deepEqual(c.calls, [['window', 9, { focused: true, state: 'normal' }]])
})

test('a vanished tab rejects, so the caller can still send the command', async () => {
  const c = fakeChrome({ active: true, focused: false })
  c.tabs.get = async () => { throw new Error('No tab with id: 4') }
  await assert.rejects(createBringForward(c)(4))
  assert.deepEqual(c.calls, [])
})
