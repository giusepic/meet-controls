// The Fullscreen key: puts the call's whole Chrome window in full screen, and
// back. Browser full screen (chrome.windows), not Meet's own button: that calls
// requestFullscreen(), which needs a real user gesture a content script cannot
// supply. Takes chrome.tabs and chrome.windows as arguments, so it tests in Node.

export function createWindowFullscreen({ tabs, windows }) {
  const before = new Map() // windowId -> the state to restore on the way out

  return async function toggle(tabId) {
    const tab = await tabs.get(tabId)
    const win = await windows.get(tab.windowId)
    if (win.state === 'fullscreen') {
      const back = before.get(win.id) || 'normal'
      before.delete(win.id)
      await windows.update(win.id, { state: back })
      return
    }
    before.set(win.id, win.state === 'maximized' ? 'maximized' : 'normal')
    await tabs.update(tabId, { active: true })
    if (win.state === 'maximized') {
      // Chrome restores a maximized window before going full screen, and on macOS
      // the restored frame can sit on another display (seen with a DisplayLink
      // monitor), so full screen opens there. Un-maximize in place first.
      const { left, top, width, height } = win
      await windows.update(win.id, { state: 'normal', left, top, width, height })
    }
    await windows.update(win.id, { focused: true, state: 'fullscreen' })
  }
}
