// Brings the call forward for the Chat key: makes the call tab the active tab of
// its window and focuses that window, so typing lands in Meet. Resolves to whether
// the call was ALREADY in front (active tab of the focused window) before the press,
// which decides between "close the chat" and "focus the message box".
// Takes chrome.tabs and chrome.windows as arguments, so it tests in Node.

export function createBringForward({ tabs, windows }) {
  return async function bringForward(tabId) {
    const tab = await tabs.get(tabId)
    const win = await windows.get(tab.windowId)
    if (tab.active && win.focused) return true
    if (!tab.active) await tabs.update(tabId, { active: true })
    const props = { focused: true }
    if (win.state === 'minimized') props.state = 'normal'
    await windows.update(win.id, props)
    return false
  }
}
