// Every Meet selector and state rule lives in this file and nowhere else.
// Classic script (content scripts cannot be ES modules): no import/export, it
// publishes globalThis.MeetDom. Pure: every function takes the Document.
//
// Two independent locators per control. The jsname is primary; the fallback is
// the Material Symbols ligature text (the icon name, rendered in English in every
// UI locale), searched only inside the call-controls bar. Never aria-label text,
// never position (ADR 0004). Diagnostics stay structural (ADR 0007).
;(function () {
  'use strict'

  var BUTTON = 'button, [role="button"]'

  var EXPECTED_IN_CALL = ['mic', 'camera', 'hand', 'leave', 'chat', 'people', 'react']
  var ALL_CONTROLS = ['mic', 'camera', 'hand', 'chat', 'people', 'leave', 'react']

  // primary: selectors tried in order. icons: fallback ligature names.
  var LOCATORS = {
    mic: { primary: ['button[jsname="hw0c9"]', 'div[role="button"][jsname="hw0c9"]'], icons: ['mic', 'mic_off'] },
    camera: { primary: ['button[jsname="psRWwc"]', 'div[role="button"][jsname="psRWwc"]'], icons: ['videocam', 'videocam_off'] },
    hand: { primary: ['button[jsname="FpSaz"]'], icons: ['back_hand', 'front_hand'] },
    chat: { primary: ['[jsname="A5il2e"][data-panel-id="2"]'], icons: ['chat'] },
    // Measured 2026-10-29 (Chrome 156): People is the top-right avatar-plus-count
    // pill, NOT a controls-bar button: a div[jsname="ocqpFe"][role="button"] under jscontroller YPfzL
    // (its text is "People" + the count). It is NOT unique there: its siblings are also ocqpFe
    // role=button divs (transcript indicator, icon speech_to_text; raised-hands chip, icon front_hand;
    // Gemini notes, icon pen_spark), and the first-match version of this locator opened Transcripts
    // instead of People. The earlier span[role=button] under YPfzL has no <img> and is NOT the pill.
    // So `accept` requires the avatars: it must contain an <img> and no icon ligature. A pill
    // whose avatars aren't <img> matches nothing (key shows Fix) rather than something else.
    // It has no open/closed state. The old panel-id-1 button is kept as a secondary.
    people: {
      primary: ['[jscontroller="YPfzL"] [role="button"]', '[jsname="A5il2e"][data-panel-id="1"]'],
      accept: { '[jscontroller="YPfzL"] [role="button"]': isAvatarPill },
      icons: ['people'],
    },
    leave: {
      primary: ['[jsname="CQylAd"]'],
      accept: { '[jsname="CQylAd"]': function (el) { return !inDialog(el) } },
      icons: ['call_end'],
    },
    react: { primary: ['button[jsname="G0pghc"]'], icons: ['mood'] },
  }

  // Leave is BASIC (decided 2026-10-29): it clicks Meet's own leave button and nothing else.
  // Any leave / "end for everyone" dialog is handled by hand; nothing inside a dialog is ever
  // clicked, so the leave control is never resolved to an element inside one.
  var DIALOG = '[role="dialog"], [role="alertdialog"]'

  function inDialog(el) {
    return el.closest(DIALOG) !== null
  }

  // A selector with an `accept` predicate is ambiguous on its own: every match is tested and the
  // first accepted one wins; none accepted means not found (never the first match by position).
  function queryPrimary(doc, control) {
    var sels = LOCATORS[control].primary
    var accept = LOCATORS[control].accept || {}
    for (var i = 0; i < sels.length; i++) {
      var test = accept[sels[i]]
      if (!test) {
        var el = doc.querySelector(sels[i])
        if (el) return el
        continue
      }
      var all = doc.querySelectorAll(sels[i])
      for (var j = 0; j < all.length; j++) if (test(all[j])) return all[j]
    }
    return null
  }

  // Avatars (an <img>) and no icon ligature of ANY icon-font class: Meet uses both
  // i.google-symbols and i.google-material-icons, so the test is the ligature shape, not the class.
  function isAvatarPill(el) {
    return el.querySelector('img') !== null && iconName(el) === ''
  }

  // State reading only: the ligature of an <i> inside the element, and only if it has the shape of an
  // icon name. Never the element's own text (that could be a participant's name).
  function iconName(el) {
    if (!el) return ''
    var icons = el.querySelectorAll('i')
    for (var i = 0; i < icons.length; i++) {
      var t = (icons[i].textContent || '').trim()
      if (ICON_TEXT.test(t)) return t
    }
    return ''
  }

  // Leaf elements whose text is exactly one of the icon names, inside `root`,
  // resolved to their button-like ancestor.
  function queryFallback(root, names, skip) {
    if (!root || !names.length) return null
    var all = root.querySelectorAll('*')
    for (var i = 0; i < all.length; i++) {
      var n = all[i]
      if (n.children.length !== 0) continue
      if (names.indexOf((n.textContent || '').trim()) === -1) continue
      var btn = n.closest(BUTTON)
      if (btn && skip && skip(btn)) continue
      if (btn && root.contains(btn)) return btn
    }
    return null
  }

  // Nearest ancestor of the leave control holding at least three buttons.
  function controlsBar(leaveEl) {
    var node = leaveEl.parentElement
    while (node) {
      if (node.querySelectorAll(BUTTON).length >= 3) return node
      node = node.parentElement
    }
    return null
  }

  // No bar to scope to yet (the bar is defined by this control), so the search is
  // document-wide; a call_end icon inside a dialog is never the leave control.
  function leaveFallback(doc) {
    return queryFallback(doc.body || doc.documentElement, LOCATORS.leave.icons, inDialog)
  }

  function findLeave(doc) {
    var p = queryPrimary(doc, 'leave')
    if (p) return { el: p, via: 'primary' }
    var f = leaveFallback(doc)
    return f ? { el: f, via: 'fallback' } : null
  }

  // ctx caches the leave control and its bar for one pass (readState, diagnose),
  // so they are resolved once instead of once per control.
  function makeCtx(doc) {
    var leave = findLeave(doc)
    return { leave: leave, bar: leave ? controlsBar(leave.el) : null }
  }

  function findControl(doc, control, ctx) {
    if (!LOCATORS[control]) return null
    ctx = ctx || makeCtx(doc)
    if (control === 'leave') return ctx.leave
    var p = queryPrimary(doc, control)
    if (p) return { el: p, via: 'primary' }
    if (!ctx.leave) return null
    var f = queryFallback(ctx.bar, LOCATORS[control].icons)
    return f ? { el: f, via: 'fallback' } : null
  }

  function mutedState(found) {
    if (found.via === 'fallback') {
      var t = iconName(found.el)
      if (t === 'mic_off' || t === 'videocam_off') return 'off'
      if (t === 'mic' || t === 'videocam') return 'on'
      return 'unknown'
    }
    var v = found.el.getAttribute('data-is-muted')
    if (v === 'false') return 'on'
    if (v === 'true') return 'off'
    return 'unknown'
  }

  // Measured 2026-10-29 (Chrome 156, three live samples): the hand button has NO aria-pressed and the
  // same back_hand icon raised or not; only its class list changes. Raised carries HAND_RAISED_CLASS,
  // down carries NEUTRAL_BUTTON_CLASS (Meet's neutral button style; mic unmuted has it too, muted
  // carries Y3DJRd GgyKtd instead). Obfuscated names rotate with Meet builds, so when neither is
  // present we fall back to aria-pressed, then to "unknown": never a wrong on/off.
  var HAND_RAISED_CLASS = 'HlOR8e'
  var NEUTRAL_BUTTON_CLASS = 'aLTxue'

  function handState(found) {
    var cl = found.el.classList
    if (cl.contains(HAND_RAISED_CLASS)) return 'on'
    if (cl.contains(NEUTRAL_BUTTON_CLASS)) return 'off'
    var v = found.el.getAttribute('aria-pressed')
    if (v === 'true') return 'on'
    if (v === 'false') return 'off'
    return 'unknown'
  }

  var STATE_RULES = { mic: mutedState, camera: mutedState, hand: handState }

  function readState(doc) {
    var ctx = makeCtx(doc)
    var found = {}
    for (var a = 0; a < ALL_CONTROLS.length; a++) found[ALL_CONTROLS[a]] = findControl(doc, ALL_CONTROLS[a], ctx)
    var inCall = found.leave !== null
    var state = { inCall: inCall, mic: 'unknown', camera: 'unknown', hand: 'unknown', missing: [], fallbacks: [] }
    var keys = Object.keys(STATE_RULES)
    for (var i = 0; i < keys.length; i++) {
      if (found[keys[i]]) state[keys[i]] = STATE_RULES[keys[i]](found[keys[i]])
    }
    for (var j = 0; j < ALL_CONTROLS.length; j++) {
      var c = ALL_CONTROLS[j]
      if (found[c] && found[c].via === 'fallback') state.fallbacks.push(c)
    }
    if (inCall) {
      for (var k = 0; k < EXPECTED_IN_CALL.length; k++) {
        if (found[EXPECTED_IN_CALL[k]] === null) state.missing.push(EXPECTED_IN_CALL[k])
      }
    }
    return state
  }

  // ---- commands ----

  var OPS = ['toggle', 'on', 'off']
  var REACT_TRAY = 'button[jsname="G0pghc"]'
  var REACT_EMOJI = 'button[jsname="vnVdbf"]'
  var REACT_RETRIES = 5
  var REACT_WAIT_MS = 300
  var REACT_SETTLE_MS = 150 // let Meet register the reaction before the tray collapses
  var REACT_BUDGET_MS = 1800 // stay under the plugin's 2 s result timeout

  // The chat message box. Measured 2026-11-05 (Chrome, panel open): a textarea[jsname="YPqjbf"]
  // inside the panel container div[data-panel-id="2"] (jsname b0t70b, not a button); the chat
  // button reports aria-expanded="true" while the panel is open. The panel also holds a
  // contenteditable combobox that is NOT the message box, so the fallback takes textareas only.
  var CHAT_INPUT = ['textarea[jsname="YPqjbf"]', '[data-panel-id="2"]:not(button) textarea']
  var CHAT_FOCUS_TRIES = 10
  var CHAT_FOCUS_WAIT_MS = 100

  function findChatInput(doc) {
    for (var i = 0; i < CHAT_INPUT.length; i++) {
      var el = doc.querySelector(CHAT_INPUT[i])
      if (el) return el
    }
    return null
  }

  // aria-expanded on the chat button when Meet sets it; without it, a message box in the page.
  function chatOpen(doc, found) {
    var v = found.el.getAttribute('aria-expanded')
    if (v === 'true') return true
    if (v === 'false') return false
    return findChatInput(doc) !== null
  }

  // Chat key. `foreground` (set by the background worker, never on the wire) says whether the
  // call was already the focused tab of the focused window before the key was pressed. Open
  // chat in front: close it. Otherwise open it if needed and put the cursor in the message box,
  // retrying until the box exists and actually holds focus. Focus is best effort: the panel
  // opening is the result, so a box that never takes focus is still ok.
  async function runChat(doc, found, foreground, sleep) {
    if (chatOpen(doc, found)) {
      if (foreground) { found.el.click(); return { ok: true } }
    } else {
      found.el.click()
    }
    for (var n = 0; n < CHAT_FOCUS_TRIES; n++) {
      var input = findChatInput(doc)
      if (input) {
        input.focus()
        if (doc.activeElement === input) return { ok: true }
      }
      await sleep(CHAT_FOCUS_WAIT_MS)
    }
    return { ok: true }
  }

  function realSleep(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms) })
  }

  function findEmoji(doc, emoji) {
    var all = doc.querySelectorAll(REACT_EMOJI)
    for (var i = 0; i < all.length; i++) {
      var d = all[i].getAttribute('data-emoji')
      if (d && d.indexOf(emoji) === 0) return all[i]
    }
    return null
  }

  function fail(reason) { return { ok: false, reason: reason } }

  async function runCommand(doc, cmd, opts) {
    var sleep = (opts && opts.sleep) || realSleep
    if (!cmd || !LOCATORS[cmd.control]) return fail('bad-command')
    var control = cmd.control
    var op = cmd.op === undefined ? 'toggle' : cmd.op
    if (OPS.indexOf(op) === -1) return fail('bad-command')
    if (control === 'react' && (typeof cmd.emoji !== 'string' || cmd.emoji.length === 0)) return fail('bad-command')

    if (control === 'leave') {
      // Meet's leave button, once. Never anything inside a dialog.
      var lv = findLeave(doc)
      if (!lv) return fail('not-found')
      lv.el.click()
      return { ok: true }
    }

    var ctx = makeCtx(doc)
    // Not-found while not in a call is reported as no-meeting.
    var miss = ctx.leave ? 'not-found' : 'no-meeting'

    if (control === 'react') {
      var waited = 0
      // After a successful emoji click, collapse the tray: if we opened it, or it reports
      // aria-expanded="true". Never called on failure; a missing tray button is not an error.
      var closeTray = async function (openedByUs) {
        var t = findControl(doc, 'react', ctx)
        if (!t) return
        if (!openedByUs && t.el.getAttribute('aria-expanded') !== 'true') return
        if (waited + REACT_SETTLE_MS <= REACT_BUDGET_MS) await sleep(REACT_SETTLE_MS)
        // Re-read after the settle: if Meet already collapsed the tray itself, a click would reopen it.
        var now = findControl(doc, 'react', ctx)
        if (!now || now.el.getAttribute('aria-expanded') === 'false') return
        now.el.click()
      }
      var direct = findEmoji(doc, cmd.emoji)
      if (direct) { direct.click(); await closeTray(false); return { ok: true } }
      var tray = findControl(doc, 'react', ctx)
      if (!tray) return fail(miss)
      tray.el.click()
      for (var n = 0; n < REACT_RETRIES; n++) {
        await sleep(REACT_WAIT_MS)
        waited += REACT_WAIT_MS
        var e = findEmoji(doc, cmd.emoji)
        if (e) { e.click(); await closeTray(true); return { ok: true } }
      }
      return fail(miss)
    }

    var found = findControl(doc, control, ctx)
    if (!found) return fail(miss)
    if (control === 'chat') return runChat(doc, found, cmd.foreground !== false, sleep)
    // on/off: read first; already there or unreadable means no click (ADR 0005).
    if (op !== 'toggle' && STATE_RULES[control]) {
      var cur = STATE_RULES[control](found)
      if (cur === 'unknown') return fail(miss)
      if (cur === op) return { ok: true }
    }
    found.el.click()
    return { ok: true }
  }

  // ---- diagnostics ----

  function diagnose(doc) {
    var ctx = makeCtx(doc)
    var controls = {}
    for (var i = 0; i < ALL_CONTROLS.length; i++) {
      var c = ALL_CONTROLS[i]
      var found = findControl(doc, c, ctx)
      var fb = c === 'leave'
        ? leaveFallback(doc)
        : ctx.leave ? queryFallback(ctx.bar, LOCATORS[c].icons) : null
      controls[c] = {
        primary: queryPrimary(doc, c) !== null,
        fallback: fb !== null,
        jsname: found ? tokenAttr(found.el, 'jsname') : null,
        ariaPressed: found ? tokenAttr(found.el, 'aria-pressed') : null,
        dataIsMuted: found ? tokenAttr(found.el, 'data-is-muted') : null,
        // The inventory's structural function: an i.google-symbols ligature or null, never textContent.
        icon: found ? inventoryIcon(found.el) : null,
      }
    }
    var out = {}
    try {
      var rt = globalThis.chrome && globalThis.chrome.runtime
      if (rt && rt.getManifest) out.extensionVersion = rt.getManifest().version
    } catch (e) { /* not in an extension */ }
    var win = doc.defaultView
    out.userAgent = (win && win.navigator && win.navigator.userAgent) || ''
    out.at = new Date().toISOString()
    out.state = readState(doc)
    out.controls = controls
    var inv = inventory(doc, ctx)
    out.inventory = inv.items
    out.inventoryTotal = inv.total
    return out
  }

  // ---- inventory: every button in the document, structure only ----

  var INVENTORY_CAP = 100
  // An icon ligature is a lowercase snake_case word; anything else (a name) is not one.
  var ICON_TEXT = /^[a-z0-9_]{2,40}$/
  // Values that could carry free text are dropped, not truncated.
  var TOKEN = /^[A-Za-z0-9_\-]{1,40}$/
  var INVENTORY_TOKEN_ATTRS = ['jsname', 'jscontroller', 'data-panel-id', 'data-is-muted', 'aria-pressed', 'aria-expanded', 'aria-disabled', 'role']

  // Only the leading run of emoji (pictographs, joiners, variation selectors, skin tones); whatever
  // follows could be a name, and a non-Latin name is non-ASCII too, so "non-ASCII" is not a test.
  var EMOJI_LEAD = /^(?:\p{Extended_Pictographic}|‍|️|[\u{1F3FB}-\u{1F3FF}])+/u

  function emojiLead(v) {
    if (v === null || v === undefined) return null
    var m = String(v).match(EMOJI_LEAD)
    return m ? m[0] : null
  }

  function isIconEl(el) {
    return el.localName === 'i' && el.classList.contains('google-symbols')
  }

  function inventoryIcon(el) {
    var icons = el.querySelectorAll('i.google-symbols')
    for (var i = 0; i < icons.length; i++) {
      var t = (icons[i].textContent || '').trim()
      if (ICON_TEXT.test(t)) return t
    }
    return null
  }

  function regionOf(el, bar) {
    if (inDialog(el)) return 'dialog'
    if (bar && bar.contains(el)) return 'controls-bar'
    return 'other'
  }

  function inventoryEntry(el, bar) {
    var e = { tag: el.localName }
    for (var i = 0; i < INVENTORY_TOKEN_ATTRS.length; i++) {
      var v = el.getAttribute(INVENTORY_TOKEN_ATTRS[i])
      e[INVENTORY_TOKEN_ATTRS[i]] = v !== null && TOKEN.test(v) ? v : null
    }
    e['data-emoji'] = emojiLead(el.getAttribute('data-emoji'))
    e.icon = inventoryIcon(el)
    e.region = regionOf(el, bar)
    // A count only, so no privacy cost: it tells the avatar pill from its icon-only siblings.
    e.imgs = el.querySelectorAll('img').length
    if (e.jsname === null) {
      // No jsname to identify it by: report how it is built instead (never text).
      e.classes = structuralClasses(el)
      e.parent = nearestParent(el)
    }
    return e
  }

  // Obfuscated build tokens only. A plain word (all lower, Capitalised or ALL CAPS) is dropped:
  // it is not structural and could be a name. Mixed-case, digit, hyphen or underscore tokens stay.
  var CLASS_TOKEN = /^[A-Za-z0-9_-]{1,40}$/
  var PLAIN_WORD = /^(?:[a-z]+|[A-Z][a-z]*|[A-Z]+)$/

  function structuralClasses(el) {
    var raw = (el.getAttribute('class') || '').split(/\s+/)
    var out = []
    for (var i = 0; i < raw.length; i++) {
      if (CLASS_TOKEN.test(raw[i]) && !PLAIN_WORD.test(raw[i])) out.push(raw[i])
    }
    return out.length ? out.join(' ').slice(0, 160) : null
  }

  function tokenAttr(el, name) {
    var v = el.getAttribute(name)
    return v !== null && TOKEN.test(v) ? v : null
  }

  function nearestParent(el) {
    var node = el.parentElement
    while (node) {
      if (node.hasAttribute('jsname') || node.hasAttribute('jscontroller')) {
        return { tag: node.localName, jsname: tokenAttr(node, 'jsname'), jscontroller: tokenAttr(node, 'jscontroller'), role: tokenAttr(node, 'role') }
      }
      node = node.parentElement
    }
    return null
  }

  // Consecutive identical entries become one with a count (only when more than one).
  function collapse(entries) {
    var out = []
    var lastKey = null
    for (var i = 0; i < entries.length; i++) {
      var key = JSON.stringify(entries[i])
      if (key === lastKey) {
        out[out.length - 1].count = (out[out.length - 1].count || 1) + 1
      } else {
        out.push(entries[i])
        lastKey = key
      }
    }
    return out
  }

  function inventory(doc, ctx) {
    var all = doc.querySelectorAll(BUTTON)
    var inBar = []
    var rest = []
    for (var i = 0; i < all.length; i++) {
      var entry = inventoryEntry(all[i], ctx.bar)
      if (entry.region === 'controls-bar') inBar.push(entry)
      else rest.push(entry)
    }
    return { items: collapse(inBar.concat(rest)).slice(0, INVENTORY_CAP), total: all.length }
  }

  // ---- fixture sanitiser ----

  // Allowlist: anything not named here is removed, so an attribute Meet adds
  // tomorrow (jslog, jsdata, aria-description...) cannot leak a name or id.
  var KEEP_ATTRS = [
    'jsname', 'jscontroller', 'role', 'class', 'type',
    'aria-pressed', 'aria-expanded', 'aria-hidden', 'aria-disabled', 'aria-checked',
    'data-is-muted', 'data-panel-id', 'data-emoji',
  ]
  // template and iframe: the walk below sees childNodes only, and a <template>'s content
  // (or an iframe's srcdoc attribute) would otherwise be serialised unscrubbed.
  var DROP_TAGS = ['img', 'video', 'canvas', 'script', 'template', 'iframe']

  function stripAttrs(el) {
    var attrs = Array.prototype.slice.call(el.attributes)
    for (var a = 0; a < attrs.length; a++) {
      if (KEEP_ATTRS.indexOf(attrs[a].name) === -1) el.removeAttribute(attrs[a].name)
    }
    if (el.hasAttribute('data-emoji')) {
      var lead = emojiLead(el.getAttribute('data-emoji'))
      if (lead) el.setAttribute('data-emoji', lead)
      else el.removeAttribute('data-emoji')
    }
  }

  // Text survives only inside an icon-ligature element and only if it has the shape of an icon
  // name. Structural, not a name list: a ligature Meet adds tomorrow survives, a name never does.
  function scrub(node) {
    var kids = Array.prototype.slice.call(node.childNodes)
    for (var i = 0; i < kids.length; i++) {
      var k = kids[i]
      if (k.nodeType === 3) {
        var t = (k.nodeValue || '').trim()
        k.nodeValue = isIconEl(node) && ICON_TEXT.test(t) ? t : ''
      } else if (k.nodeType === 1) {
        if (DROP_TAGS.indexOf(k.localName) !== -1) { node.removeChild(k); continue }
        stripAttrs(k)
        scrub(k)
      } else {
        node.removeChild(k) // comments and anything else
      }
    }
  }

  function exportFixture(doc) {
    var leave = findLeave(doc)
    var bar = leave ? controlsBar(leave.el) : null
    var root = bar || doc.body
    if (!root) return ''
    return sanitise(root)
  }

  function sanitise(el) {
    var clone = el.cloneNode(true)
    stripAttrs(clone)
    scrub(clone)
    return clone.outerHTML
  }

  function toWireState(s) {
    return {
      type: 'state',
      inCall: s.inCall,
      mic: s.mic,
      camera: s.camera,
      hand: s.hand,
      missing: s.missing.slice(),
    }
  }

  globalThis.MeetDom = {
    EXPECTED_IN_CALL: EXPECTED_IN_CALL,
    findControl: findControl,
    readState: readState,
    runCommand: runCommand,
    diagnose: diagnose,
    exportFixture: exportFixture,
    toWireState: toWireState,
  }
})()
