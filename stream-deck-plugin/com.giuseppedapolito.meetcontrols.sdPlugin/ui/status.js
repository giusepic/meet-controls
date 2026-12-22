// The one status script every inspector page loads (classic script, no imports, no network).
// Handshake: the plugin cannot know when this page has loaded and subscribed, so the page asks.
// It subscribes, requests the status at once, then re-requests every 3 s as a safety net. The
// plugin also pushes on every change. No answer for 6 s means the plugin is not running.
// Event names match src/inspector.ts. Why it pulls: ADR 0010.
;(function () {
  'use strict'

  var REQUEST_MS = 3000
  var STALE_MS = 6000
  var FALLBACK = 'Plugin not responding — restart Stream Deck'

  function start(deps) {
    var startedAt = deps.now()
    var lastAnswerAt = null

    function request() {
      try {
        var r = deps.client.send({ event: 'getStatus' })
        if (r && typeof r.catch === 'function') r.catch(function () {})
      } catch (e) { /* connection not ready yet; the next tick retries */ }
    }

    deps.client.subscribe(function (ev) {
      var p = ev && ev.payload
      if (p && p.event === 'status' && typeof p.text === 'string') {
        lastAnswerAt = deps.now()
        deps.setText(p.text)
      }
    })

    request()
    deps.setInterval(function () {
      var since = lastAnswerAt === null ? startedAt : lastAnswerAt
      if (deps.now() - since >= STALE_MS) deps.setText(FALLBACK)
      request()
    }, REQUEST_MS)
  }

  globalThis.MeetStatus = { start: start, FALLBACK: FALLBACK }

  if (typeof document !== 'undefined' && typeof SDPIComponents !== 'undefined') {
    var client = SDPIComponents.streamDeckClient
    start({
      client: {
        subscribe: function (fn) { client.sendToPropertyInspector.subscribe(fn) },
        send: function (payload) { return client.send('sendToPlugin', payload) },
      },
      setText: function (text) {
        var el = document.getElementById('status')
        if (el) el.textContent = text
      },
      setInterval: function (fn, ms) { return setInterval(fn, ms) },
      now: function () { return Date.now() },
    })
  }
})()
