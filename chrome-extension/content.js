// Thin bridge between the Meet page and the background worker. All reading
// and driving of Meet lives in meet-dom.js (globalThis.MeetDom).
;(function () {
  var port = null
  var last = ''
  var burst = null

  function post(msg) {
    try { if (port) port.postMessage(msg) } catch (e) { /* port closed; reconnect handles it */ }
  }

  function postState(force) {
    var wire = MeetDom.toWireState(MeetDom.readState(document))
    var json = JSON.stringify(wire)
    if (!force && json === last) return
    last = json
    post({ type: 'state', state: wire })
  }

  function safeState(force) {
    try { postState(force) } catch (e) { /* a bad read must not break the bridge */ }
  }

  // One post per burst. rAF does not fire in a hidden tab, so a timer races it;
  // whichever fires first runs the post and neutralises the other.
  function schedule() {
    if (burst) return
    var b = { raf: 0, timer: 0 }
    burst = b
    function run() {
      if (burst !== b) return
      burst = null
      cancelAnimationFrame(b.raf)
      clearTimeout(b.timer)
      safeState(false)
    }
    b.raf = requestAnimationFrame(run)
    b.timer = setTimeout(run, 100)
  }

  function focus() { post({ type: 'focus', at: Date.now() }) }

  function onMessage(msg) {
    if (!msg) return
    if (msg.type === 'command') {
      var cmd = {}
      for (var k in msg) if (k !== 'type' && k !== 'id') cmd[k] = msg[k]
      var run
      try { run = Promise.resolve(MeetDom.runCommand(document, cmd)) } catch (e) { run = Promise.reject(e) }
      run.then(
        function (result) { post(Object.assign({ type: 'result', id: msg.id }, result)) },
        function () { post({ type: 'result', id: msg.id, ok: false, reason: 'not-found' }) }
      ).then(function () { safeState(true) })
    } else if (msg.type === 'diagnose') {
      try {
        post({
          type: 'diagnostics',
          id: msg.id,
          report: MeetDom.diagnose(document),
          fixture: MeetDom.exportFixture(document),
        })
      } catch (e) {
        post({ type: 'diagnostics', id: msg.id, report: { error: String(e) }, fixture: '' })
      }
    }
  }

  function connect() {
    try {
      port = chrome.runtime.connect({ name: 'meet-tab' })
    } catch (e) {
      port = null
      // Extension reloaded: this content script is orphaned, retrying is futile.
      if (!/context invalidated/i.test(String(e && e.message))) setTimeout(connect, 500)
      return
    }
    port.onMessage.addListener(onMessage)
    port.onDisconnect.addListener(function () {
      port = null
      setTimeout(connect, 500)
    })
    safeState(true)
    try { if (document.hasFocus()) focus() } catch (e) { /* ignore */ }
  }

  window.addEventListener('focus', focus)
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') focus()
  })

  new MutationObserver(schedule).observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['data-is-muted', 'aria-pressed', 'aria-expanded', 'style', 'class'],
  })

  connect()
})()
