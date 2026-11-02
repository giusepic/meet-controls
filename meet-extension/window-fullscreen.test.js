import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createWindowFullscreen } from './window-fullscreen.js'

// A fake chrome.tabs / chrome.windows pair that records calls and applies window states.
function fakeChrome(winState) {
  const calls = []
  const win = { id: 9, state: winState, left: 2560, top: 0, width: 1024, height: 600 }
  return {
    calls,
    win,
    tabs: {
      get: async (tabId) => ({ id: tabId, windowId: 9 }),
      update: async (tabId, props) => { calls.push(['tab', tabId, props]) },
    },
    windows: {
      get: async (id) => ({ ...win, id }),
      update: async (id, props) => {
        calls.push(['window', id, props])
        if (props.state) win.state = props.state
      },
    },
  }
}

test('a normal window: switches to the call tab, brings the window forward, goes full screen', async () => {
  const c = fakeChrome('normal')
  await createWindowFullscreen(c)(4)
  assert.deepEqual(c.calls, [
    ['tab', 4, { active: true }],
    ['window', 9, { focused: true, state: 'fullscreen' }],
  ])
})

// Chrome restores a maximized window before taking it full screen, and on macOS the
// restore can land it on another display. Pinning the restore to the window's
// current bounds keeps the full screen on the display the window is on.
test('a maximized window: un-maximized in place first, so full screen stays on its display', async () => {
  const c = fakeChrome('maximized')
  await createWindowFullscreen(c)(4)
  assert.deepEqual(c.calls, [
    ['tab', 4, { active: true }],
    ['window', 9, { state: 'normal', left: 2560, top: 0, width: 1024, height: 600 }],
    ['window', 9, { focused: true, state: 'fullscreen' }],
  ])
})

test('pressed twice: back to the state it had before', async () => {
  for (const start of ['normal', 'maximized']) {
    const c = fakeChrome(start)
    const toggle = createWindowFullscreen(c)
    await toggle(4)
    await toggle(4)
    assert.deepEqual(c.calls.at(-1), ['window', 9, { state: start }])
    assert.equal(c.win.state, start)
  }
})

test('a minimized window comes back as normal, not minimized', async () => {
  const c = fakeChrome('minimized')
  const toggle = createWindowFullscreen(c)
  await toggle(4)
  await toggle(4)
  assert.equal(c.win.state, 'normal')
})

test('already full screen by other means: leaves it, to normal', async () => {
  const c = fakeChrome('fullscreen')
  await createWindowFullscreen(c)(4)
  assert.deepEqual(c.calls, [['window', 9, { state: 'normal' }]])
})

test('a vanished tab rejects, so the caller can report a failure', async () => {
  const c = fakeChrome('normal')
  c.tabs.get = async () => { throw new Error('No tab with id: 4') }
  await assert.rejects(createWindowFullscreen(c)(4))
  assert.deepEqual(c.calls, [])
})
