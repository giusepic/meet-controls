import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { CONTROLS, TOGGLE_STATES, validateExtensionMessage } from './protocol.js'

await import('./meet-dom.js')
const MeetDom = globalThis.MeetDom

const FIXTURES = new URL('./fixtures/', import.meta.url)
const expected = JSON.parse(readFileSync(new URL('expected.json', FIXTURES), 'utf8'))

function load(name) {
  return new JSDOM(readFileSync(new URL(name, FIXTURES), 'utf8')).window.document
}
function inline(html) {
  return new JSDOM('<!doctype html><body>' + html).window.document
}

test('MeetDom is a global with the documented surface', () => {
  assert.equal(typeof MeetDom.findControl, 'function')
  assert.equal(typeof MeetDom.readState, 'function')
  assert.equal(typeof MeetDom.toWireState, 'function')
  assert.deepEqual(MeetDom.EXPECTED_IN_CALL, ['mic', 'camera', 'hand', 'leave', 'chat', 'people', 'react'])
})

test('every fixture html file is listed in expected.json, and vice versa', () => {
  const files = readdirSync(FIXTURES).filter((f) => f.endsWith('.html')).sort()
  assert.deepEqual(files, Object.keys(expected).sort())
})

for (const [name, want] of Object.entries(expected)) {
  test('readState matches expectation for ' + name, () => {
    assert.deepEqual(MeetDom.readState(load(name)), want)
  })
}

test('primary-broken: every expected control is found via fallback and listed in fallbacks', () => {
  const doc = load('primary-broken.html')
  for (const c of MeetDom.EXPECTED_IN_CALL) {
    const f = MeetDom.findControl(doc, c)
    assert.ok(f, c + ' not found')
    assert.equal(f.via, 'fallback', c)
  }
  const s = MeetDom.readState(doc)
  for (const c of MeetDom.EXPECTED_IN_CALL) assert.ok(s.fallbacks.includes(c), c + ' not in fallbacks')
})

test('primary locators report via primary on a healthy call', () => {
  const doc = load('in-call-all-on.html')
  for (const c of MeetDom.EXPECTED_IN_CALL) assert.equal(MeetDom.findControl(doc, c).via, 'primary', c)
})

test('no fallback match outside the controls bar', () => {
  const doc = inline(
    '<div><div id="bar">' +
      '<button jsname="CQylAd"><i>call_end</i></button><button><i>x</i></button><button><i>y</i></button>' +
      '</div></div><section><button><i>mic</i></button></section>',
  )
  assert.equal(MeetDom.findControl(doc, 'mic'), null)
  assert.ok(MeetDom.findControl(doc, 'leave'))
})

test('pre-join reports mic and camera state and inCall false, missing []', () => {
  const s = MeetDom.readState(load('pre-join.html'))
  assert.equal(s.inCall, false)
  assert.equal(s.mic, 'on')
  assert.equal(s.camera, 'off')
  assert.deepEqual(s.missing, [])
})

test('findControl returns null for no document match', () => {
  assert.equal(MeetDom.findControl(load('no-meeting.html'), 'mic'), null)
  assert.equal(MeetDom.findLeaveConfirm, undefined)
})

test('toWireState drops fallbacks and satisfies the protocol', () => {
  const s = MeetDom.readState(load('primary-broken.html'))
  const w = MeetDom.toWireState(s)
  assert.equal('fallbacks' in w, false)
  assert.equal(w.type, 'state')
  const r = validateExtensionMessage(w)
  assert.equal(r.ok, true, r.error)
  for (const k of TOGGLE_STATES) assert.equal(w[k], s[k])
  assert.ok(w.missing.every((c) => CONTROLS.includes(c)))
})

// ---- Task 3: commands, diagnostics, sanitiser ----

function countClicks(doc, selector) {
  const counts = new Map()
  for (const el of doc.querySelectorAll(selector)) {
    counts.set(el, 0)
    el.addEventListener('click', () => counts.set(el, counts.get(el) + 1))
  }
  return () => [...counts.values()].reduce((a, b) => a + b, 0)
}

test('set-state commands are idempotent', async () => {
  let doc = load('in-call-all-off.html')
  let clicks = countClicks(doc, 'button')
  assert.deepEqual(await MeetDom.runCommand(doc, { control: 'mic', op: 'off' }), { ok: true })
  assert.equal(clicks(), 0)
  assert.deepEqual(await MeetDom.runCommand(doc, { control: 'mic', op: 'on' }), { ok: true })
  assert.equal(clicks(), 1)
  doc = load('in-call-all-off.html')
  clicks = countClicks(doc, 'button')
  assert.deepEqual(await MeetDom.runCommand(doc, { control: 'camera', op: 'off' }), { ok: true })
  assert.equal(clicks(), 0)
})

test('toggle clicks exactly once', async () => {
  const doc = load('in-call-all-on.html')
  const clicks = countClicks(doc, 'button')
  assert.deepEqual(await MeetDom.runCommand(doc, { control: 'mic', op: 'toggle' }), { ok: true })
  assert.equal(clicks(), 1)
})

test('on/off with an unknown state is not-found; toggle still clicks', async () => {
  const doc = inline('<div><button jsname="hw0c9"><i>mic</i></button><button jsname="CQylAd"><i>call_end</i></button><button></button></div>')
  const clicks = countClicks(doc, 'button')
  assert.equal(MeetDom.readState(doc).mic, 'unknown')
  assert.deepEqual(await MeetDom.runCommand(doc, { control: 'mic', op: 'on' }), { ok: false, reason: 'not-found' })
  assert.deepEqual(await MeetDom.runCommand(doc, { control: 'mic', op: 'off' }), { ok: false, reason: 'not-found' })
  assert.equal(clicks(), 0)
  assert.deepEqual(await MeetDom.runCommand(doc, { control: 'mic', op: 'toggle' }), { ok: true })
  assert.equal(clicks(), 1)
})

test('exportFixture is an allowlist: unknown attributes carrying a name do not survive', () => {
  const doc = inline(
    '<div class="controls-bar" id="Alice" jslog="Alice" jsdata="Alice">' +
      '<button jsname="hw0c9" data-is-muted="true" aria-description="Alice" aria-valuetext="Alice" placeholder="Alice" value="Alice" name="Alice" for="Alice" jsdata="Alice" jslog="Alice" jsaction="Alice" aria-pressed="true"><i>mic_off</i></button>' +
      '<button jsname="CQylAd"><i>call_end</i></button><button jsname="x" srcset="Alice" poster="Alice" srcdoc="Alice"><i>chat</i></button></div>',
  )
  const out = MeetDom.exportFixture(doc)
  assert.equal(out.includes('Alice'), false, out)
  assert.ok(out.includes('jsname="hw0c9"'))
  assert.ok(out.includes('data-is-muted="true"'))
  assert.ok(out.includes('aria-pressed="true"'))
})

test('exportFixture of a document with no body and no bar returns an empty string', () => {
  const doc = inline('<p>x</p>')
  doc.documentElement.removeChild(doc.body)
  assert.equal(MeetDom.exportFixture(doc), '')
})

test('leave with the dialog open clicks the leave button once and never a button inside the dialog', async () => {
  const doc = load('leave-dialog.html')
  const leave = countClicks(doc, '.controls-bar [jsname="CQylAd"]')
  const bar = countClicks(doc, '.controls-bar button')
  const dialog = countClicks(doc, '[role="dialog"] button')
  const everyone = countClicks(doc, '[data-mdc-dialog-action="ok"]')
  assert.deepEqual(await MeetDom.runCommand(doc, { control: 'leave' }), { ok: true })
  assert.equal(leave(), 1)
  assert.equal(bar(), 1)
  assert.equal(dialog(), 0)
  assert.equal(everyone(), 0)
})

test('pressing leave twice with the dialog open clicks leave twice and still no dialog button', async () => {
  const doc = load('leave-dialog.html')
  const leave = countClicks(doc, '.controls-bar [jsname="CQylAd"]')
  const dialog = countClicks(doc, '[role="dialog"] button')
  const everyone = countClicks(doc, '[data-mdc-dialog-action="ok"]')
  assert.deepEqual(await MeetDom.runCommand(doc, { control: 'leave' }), { ok: true })
  assert.deepEqual(await MeetDom.runCommand(doc, { control: 'leave' }), { ok: true })
  assert.equal(leave(), 2)
  assert.equal(dialog(), 0)
  assert.equal(everyone(), 0)
})

test('a primary-selector leave button inside a dialog is never resolved or clicked', async () => {
  const doc = inline('<div role="dialog"><button jsname="CQylAd"><i>x</i></button></div>')
  const clicks = countClicks(doc, 'button')
  assert.equal(MeetDom.findControl(doc, 'leave'), null)
  assert.deepEqual(await MeetDom.runCommand(doc, { control: 'leave' }), { ok: false, reason: 'not-found' })
  assert.equal(clicks(), 0)
})

test('leave without a dialog clicks the leave control', async () => {
  const doc = load('in-call-all-on.html')
  const leave = countClicks(doc, '[jsname="CQylAd"]')
  const all = countClicks(doc, 'button')
  assert.deepEqual(await MeetDom.runCommand(doc, { control: 'leave' }), { ok: true })
  assert.equal(leave(), 1)
  assert.equal(all(), 1)
})

function reactDoc() {
  const doc = load('in-call-all-on.html')
  doc.querySelector('[jsname="G0pghc"]').addEventListener('click', () => {
    const b = doc.createElement('button')
    b.setAttribute('jsname', 'vnVdbf')
    b.setAttribute('data-emoji', '\u{1F44D}-thumbs')
    doc.body.appendChild(b)
  })
  return doc
}

// Records tray and emoji clicks in order; the tray button toggles the emoji button in and out.
function trayLog(doc) {
  const log = []
  const tray = doc.querySelector('[jsname="G0pghc"]')
  tray.addEventListener('click', () => log.push('tray'))
  doc.body.addEventListener('click', (e) => { if (e.target.getAttribute && e.target.getAttribute('data-emoji')) log.push('emoji') })
  return log
}

test('react opens the tray, clicks the emoji, then closes the tray (aria-expanded flips)', async () => {
  const doc = reactDoc()
  const tray = doc.querySelector('[jsname="G0pghc"]')
  tray.setAttribute('aria-expanded', 'false')
  tray.addEventListener('click', () => tray.setAttribute('aria-expanded', tray.getAttribute('aria-expanded') === 'true' ? 'false' : 'true'))
  const log = trayLog(doc)
  let sleeps = 0
  assert.deepEqual(await MeetDom.runCommand(doc, { control: 'react', emoji: '\u{1F44D}' }, { sleep: async () => { sleeps++ } }), { ok: true })
  assert.deepEqual(log, ['tray', 'emoji', 'tray'])
  assert.ok(sleeps <= 6)
})

test('react: when the emoji click itself collapses the tray, we do not click it again (it would reopen)', async () => {
  const doc = reactDoc()
  const tray = doc.querySelector('[jsname="G0pghc"]')
  tray.setAttribute('aria-expanded', 'false')
  tray.addEventListener('click', () => tray.setAttribute('aria-expanded', 'true'))
  doc.body.addEventListener('click', (e) => {
    if (e.target.getAttribute && e.target.getAttribute('data-emoji')) tray.setAttribute('aria-expanded', 'false')
  })
  const log = trayLog(doc)
  assert.deepEqual(await MeetDom.runCommand(doc, { control: 'react', emoji: '\u{1F44D}' }, { sleep: async () => {} }), { ok: true })
  assert.deepEqual(log, ['tray', 'emoji'])
})

test('react: tray button without any aria-expanded still closes after we opened it', async () => {
  const doc = reactDoc()
  assert.equal(doc.querySelector('[jsname="G0pghc"]').hasAttribute('aria-expanded'), false)
  const log = trayLog(doc)
  assert.deepEqual(await MeetDom.runCommand(doc, { control: 'react', emoji: '\u{1F44D}' }, { sleep: async () => {} }), { ok: true })
  assert.deepEqual(log, ['tray', 'emoji', 'tray'])
})

test('react with the tray already open (aria-expanded true) clicks the emoji once and closes the tray', async () => {
  const doc = reactDoc()
  doc.querySelector('[jsname="G0pghc"]').setAttribute('aria-expanded', 'true')
  const b = doc.createElement('button')
  b.setAttribute('jsname', 'vnVdbf')
  b.setAttribute('data-emoji', '\u{1F389}')
  doc.body.appendChild(b)
  const log = trayLog(doc)
  assert.deepEqual(await MeetDom.runCommand(doc, { control: 'react', emoji: '\u{1F389}' }, { sleep: async () => {} }), { ok: true })
  assert.deepEqual(log, ['emoji', 'tray'])
})

for (const expanded of ['false', null]) {
  test(`react with the emoji visible, aria-expanded ${expanded}, and not opened by us leaves the tray alone`, async () => {
    const doc = reactDoc()
    if (expanded !== null) doc.querySelector('[jsname="G0pghc"]').setAttribute('aria-expanded', expanded)
    const b = doc.createElement('button')
    b.setAttribute('jsname', 'vnVdbf')
    b.setAttribute('data-emoji', '\u{1F389}')
    doc.body.appendChild(b)
    const log = trayLog(doc)
    assert.deepEqual(await MeetDom.runCommand(doc, { control: 'react', emoji: '\u{1F389}' }, { sleep: async () => {} }), { ok: true })
    assert.deepEqual(log, ['emoji'])
  })
}

test('react with the emoji visible and no tray button at all is still ok', async () => {
  const doc = reactDoc()
  const b = doc.createElement('button')
  b.setAttribute('jsname', 'vnVdbf')
  b.setAttribute('data-emoji', '\u{1F389}')
  doc.body.appendChild(b)
  doc.querySelector('[jsname="G0pghc"]').remove()
  assert.deepEqual(await MeetDom.runCommand(doc, { control: 'react', emoji: '\u{1F389}' }, { sleep: async () => {} }), { ok: true })
})

test('react does the close click after one short sleep, not a long one', async () => {
  const doc = reactDoc()
  const waits = []
  await MeetDom.runCommand(doc, { control: 'react', emoji: '\u{1F44D}' }, { sleep: async (ms) => { waits.push(ms) } })
  assert.ok(waits.every((ms) => ms <= 300))
  assert.equal(waits[waits.length - 1], 150)
})

test('react with no tray and no emoji buttons is not-found after at most 5 sleeps, with no tray re-click', async () => {
  const doc = load('in-call-all-on.html') // tray opens nothing
  const tray = countClicks(doc, '[jsname="G0pghc"]')
  let sleeps = 0
  const r = await MeetDom.runCommand(doc, { control: 'react', emoji: '\u{1F44D}' }, { sleep: async () => { sleeps++ } })
  assert.deepEqual(r, { ok: false, reason: 'not-found' })
  assert.ok(sleeps <= 5)
  assert.equal(tray(), 1) // only the open click; failure never toggles it back
})

test('command on no-meeting is no-meeting; leave is exempt', async () => {
  const doc = load('no-meeting.html')
  assert.deepEqual(await MeetDom.runCommand(doc, { control: 'mic', op: 'toggle' }), { ok: false, reason: 'no-meeting' })
  assert.deepEqual(await MeetDom.runCommand(doc, { control: 'chat' }), { ok: false, reason: 'no-meeting' })
  assert.deepEqual(await MeetDom.runCommand(doc, { control: 'react', emoji: 'x' }, { sleep: async () => {} }), { ok: false, reason: 'no-meeting' })
  assert.deepEqual(await MeetDom.runCommand(doc, { control: 'leave' }), { ok: false, reason: 'not-found' })
})

test('a missing control while in a call is not-found', async () => {
  const doc = load('nothing-matches.html')
  assert.deepEqual(await MeetDom.runCommand(doc, { control: 'mic', op: 'toggle' }), { ok: false, reason: 'not-found' })
})

test('bad commands are bad-command', async () => {
  const doc = load('in-call-all-on.html')
  assert.deepEqual(await MeetDom.runCommand(doc, { control: 'nope' }), { ok: false, reason: 'bad-command' })
  assert.deepEqual(await MeetDom.runCommand(doc, { control: 'mic', op: 'wiggle' }), { ok: false, reason: 'bad-command' })
  assert.deepEqual(await MeetDom.runCommand(doc, { control: 'react' }), { ok: false, reason: 'bad-command' })
})

test('chat and people click the panel button', async () => {
  const doc = load('in-call-all-on.html')
  const chat = countClicks(doc, '[data-panel-id="2"]')
  const people = countClicks(doc, '[jscontroller="YPfzL"] [role="button"]')
  assert.deepEqual(await MeetDom.runCommand(doc, { control: 'chat' }, { sleep: async () => {} }), { ok: true })
  assert.deepEqual(await MeetDom.runCommand(doc, { control: 'people', op: 'toggle' }), { ok: true })
  assert.equal(chat(), 1)
  assert.equal(people(), 1)
})

// ---- Chat: open, then put the cursor in the message box (measured 2026-11-05) ----
const CHAT_BTN = '[jsname="A5il2e"][data-panel-id="2"]'
const noSleep = { sleep: async () => {} }

// A closed chat whose button, like Meet's, opens the panel and adds the message box a moment later.
function closedChat() {
  const doc = load('in-call-all-on.html')
  const btn = doc.querySelector(CHAT_BTN)
  btn.setAttribute('aria-expanded', 'false')
  btn.addEventListener('click', () => {
    btn.setAttribute('aria-expanded', 'true')
    setTimeout(() => {
      const panel = doc.createElement('div')
      panel.setAttribute('data-panel-id', '2')
      panel.innerHTML = '<textarea jsname="YPqjbf"></textarea>'
      doc.body.appendChild(panel)
    }, 0)
  })
  return doc
}

test('chat closed: opens the panel and focuses the message box once it appears', async () => {
  const doc = closedChat()
  const clicks = countClicks(doc, CHAT_BTN)
  const sleep = { sleep: () => new Promise((r) => setTimeout(r, 5)) }
  assert.deepEqual(await MeetDom.runCommand(doc, { control: 'chat', foreground: true }, sleep), { ok: true })
  assert.equal(clicks(), 1)
  assert.equal(doc.activeElement.getAttribute('jsname'), 'YPqjbf')
})

test('chat open and the call in front: closes the panel, focuses nothing', async () => {
  const doc = load('in-call-chat-open.html')
  const clicks = countClicks(doc, CHAT_BTN)
  assert.deepEqual(await MeetDom.runCommand(doc, { control: 'chat', foreground: true }, noSleep), { ok: true })
  assert.equal(clicks(), 1)
  assert.notEqual(doc.activeElement.localName, 'textarea')
})

test('chat open but the call was behind: never closes, focuses the message box', async () => {
  const doc = load('in-call-chat-open.html')
  const clicks = countClicks(doc, CHAT_BTN)
  assert.deepEqual(await MeetDom.runCommand(doc, { control: 'chat', foreground: false }, noSleep), { ok: true })
  assert.equal(clicks(), 0)
  assert.equal(doc.activeElement.getAttribute('jsname'), 'YPqjbf')
})

test('chat without a foreground flag behaves as in front (plain toggle when open)', async () => {
  const doc = load('in-call-chat-open.html')
  const clicks = countClicks(doc, CHAT_BTN)
  await MeetDom.runCommand(doc, { control: 'chat' }, noSleep)
  assert.equal(clicks(), 1)
})

test('chat input fallback: a textarea in the chat panel, never the panel combobox', async () => {
  const doc = load('in-call-chat-open.html')
  doc.querySelector('textarea').removeAttribute('jsname')
  await MeetDom.runCommand(doc, { control: 'chat', foreground: false }, noSleep)
  assert.equal(doc.activeElement.localName, 'textarea')
})

test('chat with no button aria-expanded reads open from the message box being there', async () => {
  const doc = load('in-call-chat-open.html')
  doc.querySelector(CHAT_BTN).removeAttribute('aria-expanded')
  const clicks = countClicks(doc, CHAT_BTN)
  await MeetDom.runCommand(doc, { control: 'chat', foreground: false }, noSleep)
  assert.equal(clicks(), 0)
  assert.equal(doc.activeElement.getAttribute('jsname'), 'YPqjbf')
})

test('chat: a message box that never appears is still ok after a bounded wait', async () => {
  const doc = load('in-call-all-on.html')
  const clicks = countClicks(doc, CHAT_BTN)
  let sleeps = 0
  const r = await MeetDom.runCommand(doc, { control: 'chat', foreground: false }, { sleep: async () => { sleeps++ } })
  assert.deepEqual(r, { ok: true })
  assert.equal(clicks(), 1)
  assert.ok(sleeps <= 10)
})

// ---- People is the top-right avatar pill (measured 2026-10-29) ----
const BAR =
  '<div><button jsname="hw0c9"><i>mic</i></button><button jsname="psRWwc"><i>videocam</i></button>' +
  '<button jsname="FpSaz"><i>front_hand</i></button><button jsname="G0pghc"><i>mood</i></button>' +
  '<button jsname="A5il2e" data-panel-id="2"><i>chat</i></button><button jsname="CQylAd"><i>call_end</i></button></div>'
const PILL = '<div jscontroller="YPfzL"><div jsname="ocqpFe" role="button"><img><img></div></div>'
// Measured live: in a transcribed call the transcript indicator sits in the same top bar, BEFORE the
// pill, as another [role="button"] — with an icon and no avatars.
const TRANSCRIPT = '<div jscontroller="YPfzL"><div jsname="ocqpFe" role="button"><i class="google-symbols">speech_to_text</i></div></div>'

test('people never picks the transcript indicator that precedes the pill', async () => {
  const doc = inline(TRANSCRIPT + PILL + BAR)
  const transcript = doc.querySelector('[jscontroller="YPfzL"] [role="button"]')
  const pill = doc.querySelectorAll('[jscontroller="YPfzL"] [role="button"]')[1]
  assert.equal(MeetDom.findControl(doc, 'people').el, pill)
  let wrong = 0
  let right = 0
  transcript.addEventListener('click', () => wrong++)
  pill.addEventListener('click', () => right++)
  assert.deepEqual(await MeetDom.runCommand(doc, { control: 'people', op: 'toggle' }), { ok: true })
  assert.equal(wrong, 0)
  assert.equal(right, 1)
})

test('people matches nothing when the only top-bar button has no avatars', async () => {
  const doc = inline(TRANSCRIPT + BAR)
  assert.equal(MeetDom.findControl(doc, 'people'), null)
  assert.ok(MeetDom.readState(doc).missing.includes('people'))
  let wrong = 0
  doc.querySelector('[role="button"]').addEventListener('click', () => wrong++)
  assert.equal((await MeetDom.runCommand(doc, { control: 'people', op: 'toggle' })).ok, false)
  assert.equal(wrong, 0)
})

test('people is found via primary on the top-right pill, outside the bar', async () => {
  const doc = inline(PILL + BAR)
  const found = MeetDom.findControl(doc, 'people')
  assert.equal(found.via, 'primary')
  assert.equal(found.el, doc.querySelector('[jscontroller="YPfzL"] [role="button"]'))
  assert.ok(!MeetDom.readState(doc).missing.includes('people'))
  const clicks = countClicks(doc, '[jscontroller="YPfzL"] [role="button"]')
  assert.deepEqual(await MeetDom.runCommand(doc, { control: 'people', op: 'toggle' }), { ok: true })
  assert.equal(clicks(), 1)
})

test('people never picks a chip whose icon uses google-material-icons, even with avatar imgs before the pill', async () => {
  const CHIP = '<div jscontroller="YPfzL"><div jsname="ocqpFe" role="button"><img><img><i class="google-material-icons">front_hand</i></div></div>'
  const doc = inline(CHIP + PILL + BAR)
  const chip = doc.querySelector('[jscontroller="YPfzL"] [role="button"]')
  const pill = doc.querySelectorAll('[jscontroller="YPfzL"] [role="button"]')[1]
  assert.equal(MeetDom.findControl(doc, 'people').el, pill)
  let wrong = 0
  chip.addEventListener('click', () => wrong++)
  assert.deepEqual(await MeetDom.runCommand(doc, { control: 'people', op: 'toggle' }), { ok: true })
  assert.equal(wrong, 0)
  const only = inline(CHIP + BAR)
  assert.equal(MeetDom.findControl(only, 'people'), null)
})

test('people still finds the old panel-id-1 button as a secondary candidate', () => {
  const doc = inline(BAR + '<button jsname="A5il2e" data-panel-id="1"><i>people</i></button>')
  const found = MeetDom.findControl(doc, 'people')
  assert.equal(found.via, 'primary')
  assert.equal(found.el, doc.querySelector('[data-panel-id="1"]'))
})

test('people is missing in a call when neither the pill nor the old button exists', () => {
  const doc = inline(BAR)
  assert.equal(MeetDom.findControl(doc, 'people'), null)
  assert.ok(MeetDom.readState(doc).missing.includes('people'))
})

test('fullscreen is the background worker\'s (window full screen), so the page treats it as a bad command and touches nothing', async () => {
  const doc = inline('<div jscontroller="hVZhab"></div>')
  assert.deepEqual(await MeetDom.runCommand(doc, { control: 'fullscreen' }), { ok: false, reason: 'bad-command' })
  assert.equal(doc.querySelector('[jscontroller="hVZhab"]').style.display, '')
})

test('diagnose reports per-control locator health and the state', () => {
  const d = MeetDom.diagnose(load('primary-broken.html'))
  assert.equal(typeof d.userAgent, 'string')
  assert.ok(!Number.isNaN(Date.parse(d.at)))
  assert.equal(d.state.inCall, true)
  // Fullscreen is on the wire but acts on the browser window, so the page has no locator for it.
  assert.deepEqual(Object.keys(d.controls).sort(), CONTROLS.filter((c) => c !== 'fullscreen').sort())
  assert.equal(d.controls.mic.primary, false)
  assert.equal(d.controls.mic.fallback, true)
  assert.equal(d.controls.mic.icon, 'mic_off')
  const healthy = MeetDom.diagnose(load('in-call-all-on.html'))
  assert.equal(healthy.controls.mic.primary, true)
  assert.equal(healthy.controls.mic.jsname, 'hw0c9')
  assert.equal(healthy.controls.mic.dataIsMuted, 'false')
  // The real DOM never has aria-pressed on the hand button (measured); the seed still carries none.
  assert.equal(healthy.controls.hand.ariaPressed, null)
  for (const real of ['2026-10-29-hand-raised.html', '2026-10-29-mic-camera-on.html', '2026-10-29-mic-off-people-open.html']) {
    assert.equal(MeetDom.diagnose(load(real)).controls.hand.ariaPressed, null, real)
  }
})

test('exportFixture strips a seeded participant name, meeting code and avatar URL but keeps structure', () => {
  const doc = inline(
    '<div class="controls-bar" data-meeting="abc-defg-hij">' +
      '<button jsname="hw0c9" data-is-muted="true" aria-label="Microphone for Alice Smith" title="Alice Smith"><i class="google-symbols">mic_off</i></button>' +
      '<button jsname="CQylAd"><i>call_end</i></button>' +
      '<button jsname="A5il2e" data-panel-id="2" data-tooltip="Chat abc-defg-hij"><i>chat</i></button>' +
      '<div jsname="tile" data-participant-id="spaces/xyz" style="background:url(https://lh3.googleusercontent.com/a/AVATAR)">' +
      '<img src="https://lh3.googleusercontent.com/a/AVATAR" alt="Alice Smith"><span>Alice Smith</span>' +
      '<a href="https://meet.google.com/abc-defg-hij">meet.google.com/abc-defg-hij</a>' +
      '<video src="blob:x"></video><canvas></canvas><script>var n="Alice Smith"</script><!-- Alice Smith --></div>' +
      '</div>',
  )
  const out = MeetDom.exportFixture(doc)
  for (const leak of ['Alice', 'Smith', 'abc-defg-hij', 'googleusercontent', 'AVATAR', 'spaces/xyz', 'blob:']) {
    assert.equal(out.includes(leak), false, 'leaked ' + leak)
  }
  assert.ok(out.includes('jsname="hw0c9"'))
  assert.ok(out.includes('data-is-muted="true"'))
  assert.ok(out.includes('data-panel-id="2"'))
  assert.ok(out.includes('mic_off'))
  assert.equal(/<(img|video|canvas|script)/.test(out), false)
})

test('exportFixture drops a <template> and an <iframe srcdoc> with their seeded names', () => {
  const doc = inline(
    '<div class="controls-bar">' +
      '<button jsname="CQylAd"><i>call_end</i></button>' +
      '<template><span>Alice Smith</span></template>' +
      '<iframe srcdoc="&lt;p&gt;Alice Smith&lt;/p&gt;"></iframe>' +
      '</div>',
  )
  const out = MeetDom.exportFixture(doc)
  assert.equal(out.includes('Alice'), false)
  assert.equal(/<(template|iframe)/.test(out), false)
  assert.ok(out.includes('jsname="CQylAd"'))
})

test('a call_end icon inside a dialog is never picked as the leave control', async () => {
  const doc = inline(
    '<div role="dialog"><button><i>call_end</i></button><button data-mdc-dialog-action="Pd96ce">x</button></div>',
  )
  assert.equal(MeetDom.findControl(doc, 'leave'), null)
  assert.equal(MeetDom.readState(doc).inCall, false)
  const doc2 = inline('<div role="alertdialog"><button><i>call_end</i></button></div><div><button><i>call_end</i></button></div>')
  const found = MeetDom.findControl(doc2, 'leave')
  assert.ok(found)
  assert.equal(found.el.closest('[role="alertdialog"]'), null)
})

test('diagnose carries no dialog report', () => {
  const d = MeetDom.diagnose(load('leave-dialog.html'))
  assert.equal('leaveDialog' in d, false)
})

test('exportFixture falls back to the body when there is no controls bar', () => {
  const out = MeetDom.exportFixture(load('no-meeting.html'))
  assert.ok(out.startsWith('<body'))
  assert.equal(out.includes('New meeting'), false)
})

for (const name of Object.keys(expected)) {
  test('exportFixture round-trips readState for ' + name, () => {
    const exported = MeetDom.exportFixture(load(name))
    const doc = new JSDOM('<!doctype html>' + exported).window.document
    // The export is bar-only, and the People pill lives outside the bar (14f), so a seed
    // carrying the pill round-trips with people missing, exactly like the real bar-only exports.
    const want = structuredClone(expected[name])
    if (load(name).querySelector('[jscontroller="YPfzL"]') && want.inCall) want.missing.push('people')
    assert.deepEqual(MeetDom.readState(doc), want)
  })
}

// ---- Task 14a: first live measurement ----

test('the real 2026-10-29 export reads mic on, camera on, hand off (class rule), in a call', () => {
  const s = MeetDom.readState(load('2026-10-29-mic-camera-on.html'))
  assert.equal(s.inCall, true)
  assert.equal(s.mic, 'on')
  assert.equal(s.camera, 'on')
  assert.equal(s.hand, 'off')
})

test('a hand button with no aria-pressed stays unknown; toggle still clicks, on/off do not', async () => {
  const doc = inline(
    '<div><button jsname="FpSaz"><i class="google-symbols">back_hand</i></button>' +
      '<button jsname="CQylAd"><i class="google-symbols">call_end</i></button><button></button></div>',
  )
  const clicks = countClicks(doc, 'button')
  assert.equal(MeetDom.readState(doc).hand, 'unknown')
  assert.deepEqual(await MeetDom.runCommand(doc, { control: 'hand', op: 'on' }), { ok: false, reason: 'not-found' })
  assert.equal(clicks(), 0)
  assert.deepEqual(await MeetDom.runCommand(doc, { control: 'hand', op: 'toggle' }), { ok: true })
  assert.equal(clicks(), 1)
})

test('the hand fallback finds the real back_hand icon', () => {
  const doc = inline(
    '<div><button jsname="zz"><i class="google-symbols">back_hand</i></button>' +
      '<button jsname="CQylAd"><i class="google-symbols">call_end</i></button><button></button></div>',
  )
  const f = MeetDom.findControl(doc, 'hand')
  assert.ok(f)
  assert.equal(f.via, 'fallback')
})

test('exportFixture keeps an icon ligature inside i.google-symbols, whatever it is', () => {
  const doc = inline(
    '<div class="bar"><button jsname="CQylAd"><i class="google-symbols notranslate">call_end</i></button>' +
      '<button jsname="FpSaz"><i class="google-symbols"><span><i class="google-symbols">back_hand</i></span></i></button>' +
      '<button jsname="y"><i class="google-symbols">volume_up</i></button>' +
      '<button jsname="x"><i class="google-symbols">meeting_room</i></button></div>',
  )
  const out = MeetDom.exportFixture(doc)
  for (const t of ['back_hand', 'volume_up', 'meeting_room', 'call_end']) assert.ok(out.includes('>' + t + '<'), t)
})

test('exportFixture blanks the same word as plain text, and a name inside an icon element', () => {
  const doc = inline(
    '<div class="bar"><button jsname="CQylAd"><i class="google-symbols">call_end</i></button>' +
      '<span>back_hand</span><i>back_hand</i><div class="google-symbols">back_hand</div>' +
      '<i class="google-symbols">Alice Smith</i><i class="google-symbols">alice smith</i><i class="google-symbols">Bob</i></div>',
  )
  const out = MeetDom.exportFixture(doc)
  assert.equal(out.includes('back_hand'), false, out)
  for (const leak of ['Alice', 'Smith', 'alice', 'Bob']) assert.equal(out.includes(leak), false, leak)
  assert.ok(out.includes('call_end'))
})

const SEEDED = 'Zed Participant'

function inventoryDoc() {
  return inline(
    '<div class="controls-bar">' +
      '<button jsname="hw0c9" jscontroller="PIVayb" role="button" data-is-muted="false" aria-label="' + SEEDED + '" title="' + SEEDED + '" id="' + SEEDED + '">' +
      '<span>' + SEEDED + '</span><i class="google-symbols"><span><i class="google-symbols">mic</i></span></i></button>' +
      '<button jsname="FpSaz" aria-expanded="false" aria-disabled="false"><i class="google-symbols">back_hand</i></button>' +
      '<button jsname="CQylAd"><i class="google-symbols">call_end</i></button></div>' +
      '<div class="tile" data-participant-id="spaces/' + SEEDED + '" data-name="' + SEEDED + '">' +
      '<div role="button" aria-label="Pin ' + SEEDED + '" data-self-name="' + SEEDED + '" jsname="tileBtn"><i class="google-symbols">push_pin</i><i class="google-symbols">' + SEEDED + '</i></div>' +
      '<a role="button" href="https://x/' + SEEDED + '"><span>' + SEEDED + '</span></a></div>' +
      '<div role="dialog"><button>Leave ' + SEEDED + '</button></div>',
  )
}

test('diagnose carries an inventory of buttons with only allowlisted structural facts', () => {
  const d = MeetDom.diagnose(inventoryDoc())
  assert.ok(Array.isArray(d.inventory))
  const mic = d.inventory.find((e) => e.jsname === 'hw0c9')
  assert.deepEqual(mic, {
    tag: 'button', jsname: 'hw0c9', jscontroller: 'PIVayb', 'data-panel-id': null, 'data-is-muted': 'false', 'data-emoji': null,
    'aria-pressed': null, 'aria-expanded': null, 'aria-disabled': null, role: 'button', icon: 'mic', region: 'controls-bar', imgs: 0,
  })
  const hand = d.inventory.find((e) => e.jsname === 'FpSaz')
  assert.equal(hand.icon, 'back_hand')
  assert.equal(hand['aria-expanded'], 'false')
  assert.equal(hand['aria-disabled'], 'false')
  const tile = d.inventory.find((e) => e.jsname === 'tileBtn')
  assert.equal(tile.tag, 'div')
  assert.equal(tile.region, 'other')
  assert.equal(tile.icon, 'push_pin')
  assert.ok(d.inventory.some((e) => e.region === 'dialog'))
  const base = ['aria-disabled', 'aria-expanded', 'aria-pressed', 'data-emoji', 'data-is-muted', 'data-panel-id', 'icon', 'imgs', 'jscontroller', 'jsname', 'region', 'role', 'tag']
  for (const e of d.inventory) {
    const want = e.jsname === null ? [...base, 'classes', 'parent'] : base
    assert.equal(typeof e.imgs, 'number')
    assert.deepEqual(Object.keys(e).filter((k) => k !== 'count').sort(), want.sort())
  }
})

test('the inventory reports imgs for jsname rows too: the ocqpFe pill has 2, its transcript sibling 0', () => {
  const d = MeetDom.diagnose(inline(TRANSCRIPT + PILL + BAR))
  const rows = d.inventory.filter((e) => e.jsname === 'ocqpFe')
  assert.deepEqual(rows.map((r) => r.imgs), [0, 2])
  assert.equal(rows[0].icon, 'speech_to_text')
})

test('data-emoji keeps only a leading pictographic run: a non-Latin name is dropped in diagnose and export', () => {
  const doc = inline(
    '<div class="bar"><button jsname="CQylAd"><i>call_end</i></button><button></button><button></button>' +
      '<button jsname="vnVdbf" data-emoji="\u{1F44D}\u{1F3FD}-thumbs Alice"></button>' +
      '<button jsname="vnVdbf" data-emoji="Алиса"></button>' +
      '<button jsname="vnVdbf" data-emoji="山田"></button></div>',
  )
  const em = MeetDom.diagnose(doc).inventory.filter((e) => e.jsname === 'vnVdbf').map((e) => e['data-emoji'])
  assert.deepEqual(em, ['\u{1F44D}\u{1F3FD}', null])
  const out = MeetDom.exportFixture(doc)
  assert.ok(out.includes('data-emoji="\u{1F44D}\u{1F3FD}"'))
  for (const leak of ['Alice', 'А', '山', 'thumbs']) assert.equal(out.includes(leak), false, leak)
  assert.equal(out.split('data-emoji').length - 1, 1)
})

test('diagnose control attributes pass through the token filter', () => {
  const doc = inline(
    '<div><button jsname="hw0c9" data-is-muted="Zed Participant"><i>mic</i></button><button jsname="FpSaz" aria-pressed="Zed Participant"><i>back_hand</i></button>' +
      '<button jsname="CQylAd"><i>call_end</i></button></div>',
  )
  const d = MeetDom.diagnose(doc)
  assert.equal(d.controls.mic.dataIsMuted, null)
  assert.equal(d.controls.hand.ariaPressed, null)
  assert.equal(JSON.stringify(d.controls).includes('Zed'), false)
})

test('a seeded participant name never appears anywhere in the diagnostics', () => {
  const json = JSON.stringify(MeetDom.diagnose(inventoryDoc()))
  for (const leak of ['Zed', 'Participant', 'spaces/', 'https://x']) assert.equal(json.includes(leak), false, 'leaked ' + leak)
})

test('the inventory is capped at 100 and keeps the controls bar first', () => {
  let tiles = ''
  for (let i = 0; i < 150; i++) tiles += '<button jsname="t' + i + '"></button>'
  const doc = inline(tiles + '<div class="bar"><button jsname="CQylAd"><i class="google-symbols">call_end</i></button><button></button><button></button></div>')
  const d = MeetDom.diagnose(doc)
  assert.equal(d.inventory.length, 100)
  assert.equal(d.inventory[0].region, 'controls-bar')
  assert.equal(d.inventoryTotal, 153)
})

test('the inventory of a plain page is an empty array', () => {
  assert.deepEqual(MeetDom.diagnose(inline('<p>x</p>')).inventory, [])
})

// ---- Task 14b: second live measurement (mic off, People panel open) ----

const REAL2 = '2026-10-29-mic-off-people-open.html'

test('the real mic-off export reads mic off, camera on, hand off (class rule)', () => {
  const s = MeetDom.readState(load(REAL2))
  assert.equal(s.inCall, true)
  assert.equal(s.mic, 'off')
  assert.equal(s.camera, 'on')
  assert.equal(s.hand, 'off')
})

function entryOf(d, pred) {
  return d.inventory.find(pred)
}

test('inventory entries without a jsname carry structural classes and the nearest jsname/jscontroller ancestor', () => {
  const doc = inline(
    '<div jscontroller="AXIsdd" jsname="par" role="group" data-x="Zed Participant"><div><span role="button" class="aB1cD Zed Participant notranslate google-symbols ' + 'x'.repeat(200) + '"></span></div></div>' +
      '<span role="button" id="orphan"></span>',
  )
  const d = MeetDom.diagnose(doc)
  const e = entryOf(d, (x) => x.tag === 'span' && x.parent)
  assert.deepEqual(e.parent, { tag: 'div', jsname: 'par', jscontroller: 'AXIsdd', role: 'group' })
  assert.ok(e.classes.length <= 160)
  assert.ok(e.classes.startsWith('aB1cD google-symbols'))
  for (const word of ['Zed', 'Participant', 'notranslate']) assert.equal(e.classes.split(' ').includes(word), false, word)
  const orphan = entryOf(d, (x) => x.tag === 'span' && !x.parent)
  assert.equal(orphan.parent, null)
  assert.equal(orphan.classes, null)
})

test('inventory entries WITH a jsname do not carry classes or parent', () => {
  const d = MeetDom.diagnose(inventoryDoc())
  const mic = entryOf(d, (e) => e.jsname === 'hw0c9')
  assert.equal('classes' in mic, false)
  assert.equal('parent' in mic, false)
})

test('consecutive identical inventory entries collapse into one with a count; the cap and total still hold', () => {
  const row = '<div jsname="ocqpFe" role="button"><i class="google-symbols">front_hand</i></div>'
  const doc = inline(
    '<div class="bar"><button jsname="CQylAd"><i class="google-symbols">call_end</i></button><button jsname="a"></button><button jsname="b"></button></div>' +
      row.repeat(30) + '<button jsname="zz"></button>' + row.repeat(2),
  )
  const d = MeetDom.diagnose(doc)
  const rows = d.inventory.filter((e) => e.jsname === 'ocqpFe')
  assert.deepEqual(rows.map((r) => r.count), [30, 2])
  assert.equal(d.inventoryTotal, 36)
  assert.equal(d.inventory.find((e) => e.jsname === 'zz').count, undefined)
  const many = inline(Array.from({ length: 150 }, (_, i) => '<button jsname="t' + i + '"></button>').join(''))
  const dm = MeetDom.diagnose(many)
  assert.equal(dm.inventory.length, 100)
  assert.equal(dm.inventoryTotal, 150)
})

test('a seeded participant name in class, parent attributes, text, aria and data never reaches the diagnostics', () => {
  const doc = inline(
    '<div class="tile ' + SEEDED + '" jscontroller="' + SEEDED + '" jsname="tile1" role="' + SEEDED + '" title="' + SEEDED + '">' +
      '<span role="button" class="' + SEEDED + ' Qx9-x1" aria-label="' + SEEDED + '" data-n="' + SEEDED + '">' + SEEDED + '</span></div>',
  )
  const json = JSON.stringify(MeetDom.diagnose(doc))
  for (const leak of ['Zed Participant', 'Participant']) assert.equal(json.includes(leak), false, 'leaked ' + leak)
  assert.equal(/"Zed"/.test(json), false)
})

// ---- Hand state is a class change (measured 2026-10-29), diagnose icon privacy ----
const HAND_BASE = 'VYBDae-Bz112c-LgbsSe hk9qKe EXoIMe'
const handDoc = (cls, extra = '') =>
  inline(
    '<div><button jsname="hw0c9"><i>mic</i></button><button jsname="FpSaz" class="' + cls + '"' + extra + '><i>back_hand</i></button>' +
      '<button jsname="CQylAd"><i>call_end</i></button></div>',
  )

test('hand: HlOR8e means raised, aLTxue means down, no aria needed', () => {
  assert.equal(MeetDom.readState(handDoc(HAND_BASE + ' HlOR8e ZAsEvd')).hand, 'on')
  assert.equal(MeetDom.readState(handDoc(HAND_BASE + ' aLTxue jfzJEe')).hand, 'off')
})

test('hand: the raised class wins over aria, and neither class nor aria is unknown, never a guess', () => {
  assert.equal(MeetDom.readState(handDoc(HAND_BASE + ' HlOR8e', ' aria-pressed="false"')).hand, 'on')
  assert.equal(MeetDom.readState(handDoc(HAND_BASE)).hand, 'unknown')
  assert.equal(MeetDom.readState(handDoc(HAND_BASE, ' aria-pressed="true"')).hand, 'on')
  assert.equal(MeetDom.readState(handDoc(HAND_BASE, ' aria-pressed="false"')).hand, 'off')
})

test('hand on is a no-op on the raised real fixture, off clicks once', async () => {
  const doc = load('2026-10-29-hand-raised.html')
  const clicks = countClicks(doc, 'button[jsname="FpSaz"]')
  assert.deepEqual(await MeetDom.runCommand(doc, { control: 'hand', op: 'on' }), { ok: true })
  assert.equal(clicks(), 0)
  assert.deepEqual(await MeetDom.runCommand(doc, { control: 'hand', op: 'off' }), { ok: true })
  assert.equal(clicks(), 1)
})

test('diagnose never reports element text as an icon', () => {
  const doc = inline(
    '<div><button jsname="hw0c9"><i>mic</i></button><button jsname="FpSaz">Jane Doe 9</button>' +
      '<button jsname="CQylAd"><i>call_end</i></button></div>',
  )
  const d = MeetDom.diagnose(doc)
  assert.equal(d.controls.hand.icon, null)
  assert.equal(JSON.stringify(d).includes('Jane'), false)
})
