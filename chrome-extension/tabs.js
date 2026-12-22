// Which Meet tab receives a command: the in-call tab focused most recently,
// else the most recently focused tab of any kind, else none. Pure.

export function createTabRegistry() {
  const tabs = new Map()

  function best(pool) {
    let id = null
    let at = -Infinity
    for (const [tabId, t] of pool) {
      const f = typeof t.focusedAt === 'number' ? t.focusedAt : 0
      if (id === null || f > at) { id = tabId; at = f }
    }
    return id
  }

  return {
    update(tabId, patch) {
      tabs.set(tabId, { ...(tabs.get(tabId) || {}), ...patch })
    },
    remove(tabId) {
      tabs.delete(tabId)
    },
    get(tabId) {
      return tabs.get(tabId)
    },
    target() {
      const inCall = [...tabs].filter(([, t]) => t.inCall)
      return best(inCall.length ? inCall : tabs)
    },
  }
}
