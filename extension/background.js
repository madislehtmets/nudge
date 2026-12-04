// Nudge background worker: talks to the local channel server, injects the
// picker into tabs, reads framework source info and takes screenshots.

const PORTS = Array.from({ length: 10 }, (_, i) => 47600 + i)

async function api(port, path, { method = 'GET', body, timeout = 1500 } = {}) {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), timeout)
  try {
    const headers = { 'X-Nudge-Extension': chrome.runtime.id }
    if (body) headers['Content-Type'] = 'application/json'
    const r = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers, body, signal: ctl.signal, cache: 'no-store' })
    const data = await r.json().catch(() => ({}))
    return { ...data, ok: r.ok, httpStatus: r.status }
  } catch {
    return { ok: false, error: 'unreachable' }
  } finally {
    clearTimeout(timer)
  }
}

// Find every Claude Code session that has the Nudge server running.
async function scan() {
  const results = await Promise.all(PORTS.map(p => api(p, '/info', { timeout: 800 })))
  const targets = results
    .filter(r => r.ok && r.app === 'nudge')
    .map(r => ({
      port: r.port,
      project: r.project,
      cwd: r.cwd,
      title: typeof r.title === 'string' ? r.title : '',
      host: typeof r.host === 'string' ? r.host : '',
      channel: typeof r.channel === 'boolean' ? r.channel : null,
      focus: r.focus === true, // can bring its window to the front (older servers can't)
      startedAt: Number(r.startedAt) || 0,
    }))
  const blocked = results.some(r => r.error === 'untrusted_extension')
  return { ok: true, targets, blocked }
}

// ------------------------------------------------------------ tab handling

async function enabledTabs() {
  return (await chrome.storage.session.get('tabs')).tabs || {}
}
async function setEnabled(tabId, on) {
  const tabs = await enabledTabs()
  if (on) tabs[tabId] = true
  else delete tabs[tabId]
  await chrome.storage.session.set({ tabs })
}

async function ensureInjected(tabId) {
  try {
    const r = await chrome.tabs.sendMessage(tabId, { type: 'nudge:ping' })
    if (r && r.pong) return true
  } catch {}
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] })
    return true
  } catch {
    return false
  }
}

async function flashBadge(tabId, text) {
  try {
    await chrome.action.setBadgeBackgroundColor({ color: '#0d99ff' })
    await chrome.action.setBadgeTextColor?.({ color: '#ffffff' })
    await chrome.action.setBadgeText({ tabId, text })
    setTimeout(() => chrome.action.setBadgeText({ tabId, text: '' }).catch(() => {}), 1800)
  } catch {}
}

async function toggle(tab) {
  if (!tab || tab.id == null) return false
  if (!(await ensureInjected(tab.id))) {
    // Browser pages, the Web Store and similar can't be scripted.
    await flashBadge(tab.id, 'no')
    return false
  }
  await setEnabled(tab.id, true)
  try {
    await chrome.tabs.sendMessage(tab.id, { type: 'nudge:toggle' })
  } catch {}
  return true
}

chrome.action.onClicked.addListener(toggle)

// Chrome only assigns the suggested shortcut (Alt+C) on first install, and
// silently skips it when another extension or the browser already uses it.
// Extensions can't set shortcuts themselves, so open the page where the
// person can.
const shortcut = async () => ((await chrome.commands.getAll()).find(c => c.name === 'toggle') || {}).shortcut || ''
chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  if (reason !== 'install') return
  if (!(await shortcut())) chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }).catch(() => {})
})
chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'toggle') toggle(tab)
})

// After a reload of a tab Nudge was used in, attach again so pins on that page
// keep tracking Claude's progress. Nothing shows until there are pins or you
// press the shortcut.
chrome.tabs.onUpdated.addListener(async (tabId, change) => {
  if (change.status !== 'complete') return
  if (!(await enabledTabs())[tabId]) return
  if (await ensureInjected(tabId)) chrome.tabs.sendMessage(tabId, { type: 'nudge:show' }).catch(() => {})
})
chrome.tabs.onRemoved.addListener(tabId => setEnabled(tabId, false))

// ------------------------------------------------- framework source lookup
// Runs in the page's own JS world, where framework internals are visible.

function inspectInPage(token) {
  const find = root => {
    const hit = root.querySelector(`[data-nudge-token="${token}"]`)
    if (hit) return hit
    for (const el of root.querySelectorAll('*')) {
      if (el.shadowRoot) {
        const inner = find(el.shadowRoot)
        if (inner) return inner
      }
    }
    return null
  }
  const el = find(document)
  if (!el) return null

  const out = { name: null, components: [], source: null, stack: [] }
  const addComponent = name => {
    if (typeof name !== 'string' || !name || name.length > 60) return
    if (out.components.length < 8 && !out.components.includes(name)) out.components.push(name)
  }
  const cleanFile = f => {
    if (typeof f !== 'string') return null
    try {
      if (/^https?:/.test(f)) {
        // Dev-server URL: the path is relative to the project root, except Vite's /@fs/ absolute paths.
        f = decodeURIComponent(new URL(f).pathname)
        f = f.startsWith('/@fs/') ? f.slice(4) : f.replace(/^\/+/, '')
      }
    } catch {}
    return f
      .replace(/^webpack-internal:\/\/\/(\([^)]*\)\/)?/, '')
      .replace(/^file:\/\//, '')
      .replace(/\?.*$/, '')
      .replace(/^\.\//, '')
  }
  const NOISE = /node_modules|react-dom|react-stack|jsx-dev-runtime|jsx-runtime|chunk-[A-Z0-9]+\.js|\/@vite|\/\.vite\/|next\/dist|<anonymous>/

  try {
    // React
    const key = Object.keys(el).find(k => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$'))
    if (key) {
      out.name = 'React'
      let fiber = el[key]
      let hops = 0
      let stackDone = false
      while (fiber && hops++ < 80) {
        const src = fiber._debugSource
        if (!out.source && src && src.fileName) {
          out.source = { file: cleanFile(src.fileName), line: src.lineNumber, column: src.columnNumber }
        }
        // React 19 dropped _debugSource; the creation stack still names the files.
        if (!out.source && !stackDone && fiber._debugStack && typeof fiber._debugStack.stack === 'string') {
          for (const line of fiber._debugStack.stack.split('\n').slice(1)) {
            if (NOISE.test(line)) continue
            const m = /^\s*at\s+(?:(.*?)\s+\()?(.+?):(\d+):(\d+)\)?\s*$/.exec(line)
            if (!m) continue
            const file = cleanFile(m[2])
            if (!file) continue
            out.stack.push({ fn: m[1] || '', file, line: Number(m[3]) })
            if (out.stack.length >= 3) break
          }
          if (out.stack.length) stackDone = true
        }
        const t = fiber.type
        if (typeof t === 'function') addComponent(t.displayName || t.name)
        else if (t && typeof t === 'object') {
          addComponent(t.displayName || (t.render && (t.render.displayName || t.render.name)) || (t.type && (t.type.displayName || t.type.name)))
        }
        fiber = fiber.return
      }
    }

    // Vue 3
    let node = el
    while (node && !node.__vueParentComponent) node = node.parentElement
    if (node && node.__vueParentComponent) {
      out.name = out.name || 'Vue'
      let c = node.__vueParentComponent
      let hops = 0
      while (c && hops++ < 20) {
        const t = c.type || {}
        const file = typeof t.__file === 'string' ? t.__file : null
        addComponent(t.name || t.__name || (file ? file.split('/').pop().replace(/\.vue$/, '') : null))
        if (!out.source && file) out.source = { file: cleanFile(file) }
        c = c.parent
      }
    }

    // Vue 2
    node = el
    while (node && !node.__vue__) node = node.parentElement
    if (node && node.__vue__ && !out.components.length) {
      out.name = out.name || 'Vue'
      let vm = node.__vue__
      let hops = 0
      while (vm && hops++ < 20) {
        const o = vm.$options || {}
        addComponent(o.name || o._componentTag)
        if (!out.source && o.__file) out.source = { file: cleanFile(o.__file) }
        vm = vm.$parent
      }
    }

    // Svelte (dev builds)
    node = el
    while (node && !node.__svelte_meta) node = node.parentElement
    if (node && node.__svelte_meta && node.__svelte_meta.loc) {
      out.name = out.name || 'Svelte'
      const loc = node.__svelte_meta.loc
      if (!out.source && loc.file) out.source = { file: cleanFile(loc.file), line: loc.line, column: loc.column }
    }

    // Angular (dev mode)
    if (window.ng && typeof window.ng.getOwningComponent === 'function') {
      const cmp = window.ng.getOwningComponent(el)
      if (cmp && cmp.constructor) {
        out.name = out.name || 'Angular'
        addComponent(cmp.constructor.name)
      }
    }
  } catch {}

  return out
}

// ---------------------------------------------------------------- screenshot

async function captureCrop(windowId, { rects = [], viewport }) {
  const dataUrl = await chrome.tabs.captureVisibleTab(windowId, { format: 'png' })
  const bmp = await createImageBitmap(await (await fetch(dataUrl)).blob())
  const vw = viewport.width
  const vh = viewport.height
  const s = bmp.width / vw

  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (const r of rects) {
    x0 = Math.min(x0, r.x)
    y0 = Math.min(y0, r.y)
    x1 = Math.max(x1, r.x + r.width)
    y1 = Math.max(y1, r.y + r.height)
  }
  const pad = 64
  x0 = Math.max(0, x0 - pad)
  y0 = Math.max(0, y0 - pad)
  x1 = Math.min(vw, x1 + pad)
  y1 = Math.min(vh, y1 + pad)
  if (!(x1 - x0 > 8 && y1 - y0 > 8)) {
    x0 = 0
    y0 = 0
    x1 = vw
    y1 = vh
  }
  const w = x1 - x0
  const hgt = y1 - y0
  const k = s * Math.min(1, 1600 / (Math.max(w, hgt) * s))

  const canvas = new OffscreenCanvas(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(hgt * k)))
  const g = canvas.getContext('2d')
  g.drawImage(bmp, x0 * s, y0 * s, w * s, hgt * s, 0, 0, canvas.width, canvas.height)
  g.strokeStyle = '#0d99ff'
  g.lineWidth = Math.max(2, 2 * k)
  for (const r of rects) g.strokeRect((r.x - x0) * k, (r.y - y0) * k, r.width * k, r.height * k)

  const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer())
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000))
  return 'data:image/png;base64,' + btoa(bin)
}

// ------------------------------------------------------------------ messages

async function handle(msg, sender) {
  const tab = sender.tab
  switch (msg.type) {
    case 'nudge:targets':
      return scan()
    case 'nudge:shortcut':
      return { ok: true, shortcut: await shortcut() }
    case 'nudge:inspect': {
      const [res] = await chrome.scripting.executeScript({
        target: { tabId: tab.id, frameIds: [sender.frameId || 0] },
        world: 'MAIN',
        func: inspectInPage,
        args: [msg.token],
      })
      return { ok: true, info: res ? res.result : null }
    }
    case 'nudge:capture':
      return { ok: true, dataUrl: await captureCrop(tab.windowId, msg) }
    case 'nudge:send':
      return api(msg.port, '/comment', { method: 'POST', body: JSON.stringify(msg.payload), timeout: 10000 })
    case 'nudge:status':
      return api(msg.port, '/comments?ids=' + encodeURIComponent(msg.ids.join(',')))
    case 'nudge:focus':
      if (!PORTS.includes(msg.port)) return { ok: false, error: 'bad_port' }
      return api(msg.port, '/focus', { method: 'POST', timeout: 6000 })
    case 'nudge:settings':
      await chrome.runtime.openOptionsPage()
      return { ok: true }
  }
  return { ok: false, error: 'unknown_message' }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg.type !== 'string' || !msg.type.startsWith('nudge:')) return
  handle(msg, sender).then(sendResponse, e => sendResponse({ ok: false, error: String((e && e.message) || e) }))
  return true
})
