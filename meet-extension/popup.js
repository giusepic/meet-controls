// Popup: a thin view over the service worker. All logic lives in background.js.
const $ = (id) => document.getElementById(id)

function send(msg) {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(msg, (res) => {
        if (chrome.runtime.lastError) resolve(undefined)
        else resolve(res)
      })
    } catch (e) {
      resolve(undefined)
    }
  })
}

function show(el, text) {
  el.textContent = text
  el.hidden = !text
}

function statusText(s) {
  if (!s) return 'Extension is starting - reopen this popup'
  if (s.connection !== 'open') return `Waiting for the Stream Deck plugin (port ${s.port})`
  return s.target && s.target.inCall
    ? 'Connected to Stream Deck — in a call'
    : 'Connected to Stream Deck — no call open'
}

async function refresh() {
  const s = await send({ type: 'status' })
  $('status').textContent = statusText(s)
  const portInput = $('port')
  if (s && document.activeElement !== portInput) portInput.value = String(s.port)
  const missing = s && s.target && Array.isArray(s.target.missing) ? s.target.missing : []
  show(
    $('warning'),
    missing.length
      ? `Not found in this Meet: ${missing.join(', ')}. Meet has changed — Copy diagnostics and send it to whoever maintains this`
      : ''
  )
}

async function savePort() {
  const raw = $('port').value.trim()
  const n = Number(raw)
  if (raw === '' || !Number.isInteger(n) || n < 1024 || n > 65535) {
    show($('port-msg'), 'Enter a whole number between 1024 and 65535.')
    return
  }
  const res = await send({ type: 'setPort', port: n })
  show($('port-msg'), res && res.ok ? 'Port saved.' : 'Could not save the port.')
  refresh()
}

async function copyDiagnostics() {
  const msg = $('copy-msg')
  show(msg, '')
  const res = await send({ type: 'diagnose' })
  if (!res) return show(msg, 'The extension did not answer. Reopen this popup and try again.')
  if (res.error === 'no-meeting') return show(msg, 'No Meet tab is open. Open a Meet call, then try again.')
  if (res.error === 'timeout') return show(msg, 'The Meet tab did not answer in time. Reload it and try again.')
  if (res.error || !res.report) return show(msg, 'Could not collect diagnostics.')
  const report = Object.assign({}, res.report, {
    extensionVersion: chrome.runtime.getManifest().version,
    userAgent: navigator.userAgent,
  })
  try {
    await navigator.clipboard.writeText(JSON.stringify({ report, fixture: res.fixture }, null, 2))
    show(msg, 'Copied')
  } catch (e) {
    show(msg, 'Could not write to the clipboard.')
  }
}

$('port').addEventListener('change', savePort)
$('copy').addEventListener('click', copyDiagnostics)
refresh()
setInterval(refresh, 1500)
