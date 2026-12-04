// Nudge content script: element picker, comment box, notifications and
// status pins. Everything lives in a closed shadow root so the page's CSS and
// scripts can't touch it and it can't touch theirs.
;(() => {
  if (window.__nudgeContent) return
  window.__nudgeContent = true
  document.querySelectorAll('nudge-root').forEach(n => n.remove())

  const ACCENT = '#0d99ff'
  const ON_ACCENT = '#ffffff' // text and icons on the accent
  const W = 360 // composer width
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform)
  const FINAL = new Set(['done', 'failed', 'lost'])

  const send = msg =>
    new Promise(resolve => {
      try {
        chrome.runtime.sendMessage(msg, r => {
          void chrome.runtime.lastError
          resolve(r || { ok: false, error: 'no_response' })
        })
      } catch {
        resolve({ ok: false, error: 'extension_reloaded' })
      }
    })

  const h = (tag, props = {}, ...kids) => {
    const el = document.createElement(tag)
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') el.className = v
      else if (k === 'text') el.textContent = v
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v)
      else if (v === true) el.setAttribute(k, '')
      else if (v !== false && v != null) el.setAttribute(k, v)
    }
    for (const kid of kids.flat()) if (kid != null) el.append(kid)
    return el
  }
  // Line icons drawn with strokes: [path, viewBox size, stroke width]
  const line = ([d, vb, w], size) => {
    const ns = 'http://www.w3.org/2000/svg'
    const svg = document.createElementNS(ns, 'svg')
    svg.setAttribute('viewBox', `0 0 ${vb} ${vb}`)
    svg.setAttribute('width', size)
    svg.setAttribute('height', size)
    svg.setAttribute('aria-hidden', 'true')
    const p = document.createElementNS(ns, 'path')
    p.setAttribute('d', d)
    for (const [k, v] of [['fill', 'none'], ['stroke', 'currentColor'], ['stroke-width', w], ['stroke-linecap', 'round'], ['stroke-linejoin', 'round']]) p.setAttribute(k, v)
    svg.append(p)
    return svg
  }
  const ARROW = ['M12 19V5M5.5 11.5 12 5l6.5 6.5', 24, 2.6]
  const PLUS = ['M6 1.5v9M1.5 6h9', 12, 1.6]
  const CHEVRON = ['M3 4.5 6 7.5 9 4.5', 12, 1.8]
  const X = ['M3.5 3.5l5 5M8.5 3.5l-5 5', 12, 1.6]

  const CSS_TEXT = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    .layer { position: fixed; inset: 0; pointer-events: none; --a: ${ACCENT}; --on-a: ${ON_ACCENT}; --a-soft: rgba(13, 153, 255, .2);
      --bg: #111113; --raise: #1c1c20; --line: #2c2c31; --text: #f4f4f5; --soft: #d4d4d8; --muted: #8b8b94; --dim: #63636c; --faint: #4a4a52;
      --ease: cubic-bezier(.2, .8, .2, 1);
      --o: var(--a); --o-fill: rgba(13, 153, 255, .06); /* element outlines */
      font: 13px/1.4 ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: var(--text);
      -webkit-font-smoothing: antialiased; text-align: left; letter-spacing: normal; }
    [hidden] { display: none !important; }
    button, select, textarea { font: inherit; color: inherit; margin: 0; }
    button { cursor: pointer; }
    button:focus-visible { outline: 2px solid var(--a); outline-offset: 2px; }
    svg { display: block; flex: none; }

    .catch { position: fixed; inset: 0; pointer-events: auto; cursor: crosshair; }
    /* Element outlines: one 1px line, dashed while picking and solid once selected. */
    .hl { position: fixed; border: 1px dashed var(--o); background: var(--o-fill); border-radius: 5px; }
    .tag { position: fixed; background: var(--bg); color: var(--text); padding: 3px 7px; border-radius: 5px;
      font: 11px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; white-space: nowrap; max-width: 70vw;
      overflow: hidden; text-overflow: ellipsis; box-shadow: 0 2px 8px rgba(0,0,0,.25); }
    .tag i { font-style: normal; color: #a1a1aa; }
    .sel { position: fixed; border: 1px solid var(--o); border-radius: 5px; }

    /* One number marker for the outline on the page and the chip in the composer, so they read as the same thing. */
    .num { min-width: 18px; height: 18px; padding: 0 4px; border-radius: 9px; background: var(--a); color: var(--on-a);
      font: 700 11px/1 ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;
      display: inline-grid; place-items: center; flex: none; }
    .sel .num { position: absolute; top: -10px; left: -10px; box-shadow: 0 1px 3px rgba(0, 0, 0, .25); }

    /* Composer: the whole card is the input. Chips on top, text in the middle, destination and send at the bottom. */
    .composer { position: fixed; width: ${W}px; background: var(--bg); border: 1px solid var(--line); border-radius: 14px;
      box-shadow: 0 18px 50px rgba(0,0,0,.45); pointer-events: auto; padding: 10px; cursor: text;
      transition: border-color .15s, box-shadow .15s; }
    .composer:focus-within { border-color: var(--a); box-shadow: 0 18px 50px rgba(0,0,0,.45), 0 0 0 3px var(--a-soft); }
    .chips { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; align-items: center; cursor: default; }
    .chip { display: inline-flex; align-items: center; gap: 6px; max-width: 100%; height: 26px; background: var(--raise);
      border: 1px solid var(--line); border-radius: 7px; padding: 0 8px 0 3px;
      font: 11px/1 ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--soft); }
    .chip span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 200px; }
    .chip .x { background: none; border: 0; color: var(--muted); padding: 2px; margin-right: -4px; border-radius: 4px; display: grid; place-items: center; }
    .chip .x:hover { color: var(--text); background: var(--line); }
    .add { width: 26px; height: 26px; padding: 0; background: none; border: 1px dashed #3a3a40; color: #a1a1aa; border-radius: 7px;
      display: grid; place-items: center; flex: none; transition: color .15s, border-color .15s; }
    .add:hover { color: var(--text); border-color: #6b6b74; }
    textarea { display: block; width: 100%; min-height: 64px; max-height: 220px; resize: none; background: transparent; border: 0;
      outline: none; padding: 2px 2px 4px; font-size: 13.5px; line-height: 1.45; color: var(--text); }
    textarea::placeholder { color: #6b6b74; }
    .foot { display: flex; align-items: flex-end; gap: 8px; margin-top: 8px; position: relative; }
    .hint { flex: 1; min-width: 0; padding: 0 2px 1px; font-size: 11.5px; line-height: 1; color: var(--faint);
      display: flex; align-items: center; gap: 4px; white-space: nowrap; overflow: hidden; }
    .hint.warn { color: #b98a2e; white-space: normal; line-height: 1.35; display: block; }
    .target { background: none; border: 0; padding: 1px 3px; margin: -1px -3px; border-radius: 4px; color: #75757e; font-weight: 500;
      display: inline-flex; align-items: center; gap: 2px; min-width: 0; }
    .target span { overflow: hidden; text-overflow: ellipsis; }
    .target svg { color: var(--faint); }
    button.target:hover, button.target[aria-expanded="true"] { color: var(--soft); background: var(--raise); }
    .send { position: relative; flex: none; width: 30px; height: 30px; border-radius: 50%; border: 0; padding: 0; background: var(--a);
      color: var(--on-a); display: grid; place-items: center; transition: transform .12s, background .15s, color .15s; }
    .send:hover:not(:disabled) { transform: scale(1.06); }
    .send:disabled { background: var(--line); color: var(--dim); cursor: default; }
    .send.busy, .send.busy:disabled { background: var(--a); color: var(--on-a); }
    .send.busy svg { opacity: 0; }
    .send.busy::after { content: ""; position: absolute; inset: 8px; border-radius: 50%; border: 2px solid rgba(255, 255, 255, .3);
      border-top-color: var(--on-a); animation: spin .7s linear infinite; }
    .menu { position: absolute; left: 0; min-width: 200px; max-width: 100%; background: #18181b; border: 1px solid var(--line);
      border-radius: 10px; padding: 4px; box-shadow: 0 12px 32px rgba(0,0,0,.5); z-index: 2; cursor: default; }
    .menu.down { top: calc(100% + 10px); }
    .menu.up { bottom: calc(100% + 8px); }
    .menu button { width: 100%; text-align: left; background: none; border: 0; color: var(--soft); font-size: 12.5px; padding: 7px 9px;
      border-radius: 6px; display: flex; align-items: center; gap: 8px; }
    .menu button:hover, .menu button:focus-visible { background: #232327; color: var(--text); outline: none; }
    .menu .ok { width: 12px; color: var(--a); flex: none; }
    .menu .path { margin-left: auto; color: var(--dim); font: 10.5px ui-monospace, SFMono-Regular, Menlo, monospace;
      overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 140px; }

    .row { display: flex; align-items: center; gap: 6px; margin-top: 8px; }
    .btn { height: 28px; border-radius: 8px; border: 1px solid var(--line); background: #19191c; padding: 0 10px;
      display: inline-flex; align-items: center; gap: 6px; color: var(--soft); transition: border-color .15s, color .15s; }
    .btn:hover { border-color: #4a4a52; color: #fff; }

    /* Pins on commented elements */
    .pin { position: fixed; min-width: 20px; height: 20px; padding: 0 5px; border-radius: 10px; border: 0; background: var(--a);
      color: var(--on-a); font: 700 11px/1 ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      display: grid; place-items: center; pointer-events: auto; box-shadow: 0 1px 4px rgba(0, 0, 0, .25); transition: background .25s, color .25s; }
    .pin.working::after { content: ""; position: absolute; inset: -5px; border-radius: 50%; border: 2px solid transparent;
      border-top-color: var(--a); animation: spin .8s linear infinite; }
    .pin.needs_input { background: #f59e0b; color: #1c1206; }
    .pin.failed, .pin.lost { background: #71717a; color: #fff; }
    .card { position: fixed; width: 280px; background: var(--bg); border: 1px solid var(--line); border-radius: 12px; padding: 10px 12px;
      pointer-events: auto; box-shadow: 0 12px 36px rgba(0,0,0,.4); }
    .card .state { font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: #a1a1aa; margin-bottom: 4px; }
    .card .q { color: var(--text); white-space: pre-wrap; overflow-wrap: anywhere; }
    .card .a { margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--line); color: var(--soft); white-space: pre-wrap; overflow-wrap: anywhere; }
    .card .row { justify-content: flex-end; }

    /* Notifications. Each one only moves one way: a quick rise as it fades in, a slow sink as it fades out.
       The stack makes room and closes up through a wrapper (.tw) whose height grows from 0 while the notification
       stays pinned to its bottom edge, so the stack moving never drags the notification itself around.
       Hover pauses them and shows a close button. */
    .toasts { position: fixed; left: 50%; bottom: 72px; transform: translateX(-50%); display: flex; flex-direction: column;
      align-items: center; width: max-content; max-width: min(560px, calc(100vw - 32px)); }
    .tw { display: flex; flex-direction: column; justify-content: flex-end; align-items: center; height: 0; max-width: 100%;
      transition: height .3s var(--ease); }
    .tw > .toast { flex: none; margin-top: 8px; max-width: 100%; }
    .toast { position: relative; pointer-events: auto; background: var(--bg); border: 1px solid var(--line); border-radius: 12px;
      padding: 9px 14px; box-shadow: 0 10px 30px rgba(0,0,0,.4); color: var(--soft); overflow-wrap: anywhere;
      opacity: 0; transform: translateY(14px);
      transition: opacity .22s ease-out, transform .32s var(--ease); }
    .toast.in { opacity: 1; transform: none; }
    .toast.out { opacity: 0; transform: translateY(18px); filter: blur(3px);
      transition: opacity .8s ease, transform .9s cubic-bezier(.45, 0, .55, 1), filter .8s ease; }
    .toast b { font-weight: 600; color: var(--text); }
    .toast.ok b { color: var(--a); }
    .toast.err { border-color: #5c4214; color: #fde68a; }
    .toast.err b { color: #fbbf24; }
    .toast kbd { display: inline-block; margin-left: 10px; padding: 1px 6px; border: 1px solid var(--line); border-radius: 5px;
      background: var(--raise); color: var(--soft); font: 11px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; vertical-align: 1px; }
    .toast .dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: var(--a);
      box-shadow: 0 0 0 3px var(--a-soft); margin: 0 9px 1px 1px; vertical-align: middle; }
    .toast .x { position: absolute; top: -8px; left: -8px; width: 20px; height: 20px; border-radius: 50%; border: 1px solid #3a3a40;
      background: var(--raise); color: #a1a1aa; padding: 0; display: grid; place-items: center;
      opacity: 0; transform: scale(.6); transition: opacity .15s ease, transform .2s var(--ease), color .15s, background .15s; }
    .toast:hover .x, .toast .x:focus-visible { opacity: 1; transform: none; }
    .toast .x:hover { color: var(--text); background: var(--line); }

    .enter { animation: enter .22s var(--ease); }
    @keyframes enter { from { opacity: 0; transform: translateY(6px) scale(.98); } }
    @keyframes spin { to { transform: rotate(360deg); } }
    @media (prefers-reduced-motion: reduce) {
      .enter { animation: none; }
      .toast, .toast.out { transform: none; filter: none; transition-duration: .15s; }
      .tw { transition: none; }
    }
  `

  // ---------------------------------------------------------------- DOM

  const host = document.createElement('nudge-root')
  host.style.cssText = 'all:initial;position:fixed;top:0;left:0;width:0;height:0;z-index:2147483647;'
  const root = host.attachShadow({ mode: 'closed' })
  try {
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(CSS_TEXT)
    root.adoptedStyleSheets = [sheet]
  } catch {
    root.append(h('style', { text: CSS_TEXT }))
  }

  const $catch = h('div', { class: 'catch', hidden: true })
  const $hl = h('div', { class: 'hl', hidden: true })
  const $tag = h('div', { class: 'tag', hidden: true })
  const $sels = h('div')
  const $pins = h('div')
  const $toasts = h('div', { class: 'toasts' })

  // Composer: the whole card is the input.
  const SEND_KEY = isMac ? '⌘↵' : 'Ctrl+Enter'
  const PLACEHOLDER = 'What should change?'
  const $chips = h('div', { class: 'chips' })
  const $ta = h('textarea', { placeholder: PLACEHOLDER, spellcheck: 'false', 'aria-label': 'Comment' })
  const $hint = h('div', { class: 'hint' })
  const $menu = h('div', { class: 'menu', role: 'menu', hidden: true })
  const $send = h('button', { class: 'send', type: 'button', title: `Send (${SEND_KEY})`, 'aria-label': 'Send' }, line(ARROW, 15))
  const $composer = h(
    'div',
    { class: 'composer', hidden: true, role: 'dialog', 'aria-label': 'Nudge comment' },
    $chips,
    $ta,
    h('div', { class: 'foot' }, $hint, $send, $menu)
  )

  const $card = h('div', { class: 'card', hidden: true })
  const $layer = h('div', { class: 'layer' }, $catch, $hl, $tag, $sels, $pins, $composer, $card, $toasts)
  root.append($layer)
  // Clicks on Nudge's own UI should not reach the page's "click outside" style handlers.
  for (const type of ['click', 'dblclick', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'touchstart', 'touchend']) {
    $layer.addEventListener(type, e => e.stopPropagation())
  }

  // ---------------------------------------------------------------- state

  const S = {
    visible: false,
    picking: false,
    hover: null,
    selected: [],
    targets: [],
    target: null,
    blocked: false,
    pins: [],
    busy: false,
    settings: { cwd: '' },
    shortcut: '',
    frame: 0,
    pinSeq: 0,
  }
  const originKey = 'nudge:target:' + location.origin
  const PIN_KEY = 'nudge:pins'

  // Notifications rise in quickly, wait, then sink and fade out slowly.
  // Hovering pauses the countdown and shows a close button.
  function toast(text, opts = {}) {
    const el = h('div', { class: 'toast' + (opts.error ? ' err' : opts.title ? ' ok' : ''), role: 'status' })
    if (opts.title) el.append(h('b', { text: opts.title + ' ' }))
    el.append(text)
    const x = h('button', { class: 'x', type: 'button', title: 'Dismiss', 'aria-label': 'Dismiss' }, line(X, 10))
    el.append(x)
    const wrap = h('div', { class: 'tw' }, el)
    $toasts.append(wrap)
    const full = () => el.offsetHeight + 8 // 8px = space between notifications
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        wrap.style.height = full() + 'px'
        el.classList.add('in')
      })
    )
    // Once open, let the height follow the content (for example when the window is resized).
    wrap.addEventListener('transitionend', e => e.target === wrap && !el.classList.contains('out') && (wrap.style.height = 'auto'))

    let left = opts.ms || 4500
    let started = 0
    let timer = 0
    const arm = () => {
      started = Date.now()
      timer = setTimeout(dismiss, left)
    }
    function dismiss() {
      if (el.classList.contains('out')) return
      clearTimeout(timer)
      el.classList.add('out')
      // Once it has faded, close its space so the other notifications slide together.
      setTimeout(() => {
        wrap.style.height = full() + 'px' // from 'auto' back to pixels so the close animates
        void wrap.offsetHeight
        wrap.style.height = '0px'
        setTimeout(() => wrap.remove(), 320)
      }, 900)
    }
    el.addEventListener('mouseenter', () => {
      clearTimeout(timer)
      left = Math.max(1500, left - (Date.now() - started))
    })
    el.addEventListener('mouseleave', () => !el.classList.contains('out') && arm())
    x.addEventListener('click', dismiss)
    arm()
  }

  // Replays the entrance animation on an element that just appeared.
  function enter(el) {
    el.classList.remove('enter')
    void el.offsetWidth
    el.classList.add('enter')
    el.addEventListener('animationend', () => el.classList.remove('enter'), { once: true })
  }

  // ------------------------------------------------------- element facts

  const short = el => {
    const tag = el.tagName.toLowerCase()
    const id = el.id && /^[A-Za-z][\w-]{0,40}$/.test(el.id) ? '#' + el.id : ''
    const cls = [...el.classList].filter(c => /^[A-Za-z][\w-]*$/.test(c)).slice(0, 2).map(c => '.' + c).join('')
    return tag + id + cls
  }

  function cssPath(el) {
    const scope = el.getRootNode()
    const unique = sel => {
      try {
        return scope.querySelectorAll(sel).length === 1
      } catch {
        return false
      }
    }
    if (el.id && /^[A-Za-z][\w-]*$/.test(el.id) && !/\d{4,}/.test(el.id) && unique('#' + CSS.escape(el.id))) return '#' + CSS.escape(el.id)
    const tid = el.getAttribute('data-testid')
    if (tid && unique(`[data-testid="${CSS.escape(tid)}"]`)) return `[data-testid="${CSS.escape(tid)}"]`
    const parts = []
    let node = el
    while (node && node.nodeType === 1 && node !== document.documentElement) {
      let part = node.tagName.toLowerCase()
      if (node.id && /^[A-Za-z][\w-]*$/.test(node.id) && !/\d{4,}/.test(node.id)) {
        parts.unshift('#' + CSS.escape(node.id))
        if (unique(parts.join(' > '))) return parts.join(' > ')
        parts.shift()
      }
      const cls = [...node.classList].filter(c => /^[A-Za-z][\w-]*$/.test(c) && c.length < 32).slice(0, 2)
      if (cls.length) part += cls.map(c => '.' + CSS.escape(c)).join('')
      const parent = node.parentElement
      if (parent) {
        const same = [...parent.children].filter(s => s.tagName === node.tagName)
        if (same.length > 1) part += `:nth-of-type(${same.indexOf(node) + 1})`
      }
      parts.unshift(part)
      if (parts.length >= 2 && unique(parts.join(' > '))) return parts.join(' > ')
      node = parent
    }
    return parts.join(' > ')
  }

  function textOf(el) {
    let t
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) {
      // Never the typed value: it may be private.
      t = el.getAttribute('placeholder') || el.getAttribute('aria-label') || el.getAttribute('name') || ''
    } else if (el instanceof HTMLImageElement) t = el.alt || ''
    else t = el.innerText || el.textContent || el.getAttribute('aria-label') || ''
    return t.replace(/\s+/g, ' ').trim().slice(0, 200)
  }

  function htmlOf(el) {
    const full = el.outerHTML
    if (full.length <= 2400) return full
    const open = el.cloneNode(false).outerHTML.replace(/<\/[^>]+>\s*$/, '')
    return open.slice(0, 1200) + el.innerHTML.slice(0, 1200) + ' …[truncated]'
  }

  const STYLE_PROPS = ['display', 'position', 'color', 'background-color', 'font-family', 'font-size', 'font-weight', 'line-height',
    'text-align', 'padding', 'margin', 'border', 'border-radius', 'gap', 'opacity', 'box-shadow']
  const BORING = {
    position: /^static$/, 'background-color': /^(rgba\(0, 0, 0, 0\)|transparent)$/, margin: /^0px$/, padding: /^0px$/,
    border: /^0px|^$/, 'border-radius': /^0px$/, gap: /^normal/, opacity: /^1$/, 'box-shadow': /^none$/, 'text-align': /^(start|left)$/,
  }
  function stylesOf(el) {
    const cs = getComputedStyle(el)
    const out = {}
    for (const p of STYLE_PROPS) {
      let v = cs.getPropertyValue(p)
      if (!v || (BORING[p] && BORING[p].test(v))) continue
      if (p === 'font-family') v = v.split(',')[0].trim()
      out[p] = v.slice(0, 120)
    }
    return out
  }

  function attrsOf(el) {
    const out = {}
    let n = 0
    for (const a of el.attributes) {
      if (a.name === 'class' || a.name === 'style' || a.name === 'value' || a.name === 'data-nudge-token') continue
      if (n++ >= 16) break
      out[a.name] = a.value.slice(0, 160)
    }
    return out
  }

  // Build tools often stamp source locations into data attributes.
  function sourceHint(el) {
    let node = el
    for (let i = 0; node && i < 8; i++, node = node.parentElement) {
      const g = n => node.getAttribute(n)
      const parse = v => {
        const m = /^(.*?)(?::(\d+))?(?::(\d+))?$/.exec(v)
        return { file: m[1], line: m[2] ? Number(m[2]) : undefined, column: m[3] ? Number(m[3]) : undefined }
      }
      if (g('data-component-path')) return { file: g('data-component-path'), line: Number(g('data-component-line')) || undefined }
      if (g('data-lov-id')) return parse(g('data-lov-id'))
      if (g('data-inspector-relative-path'))
        return { file: g('data-inspector-relative-path'), line: Number(g('data-inspector-line')) || undefined, column: Number(g('data-inspector-column')) || undefined }
      if (g('data-astro-source-file')) return { ...parse('x:' + (g('data-astro-source-loc') || '')), file: g('data-astro-source-file') }
      if (g('data-sentry-source-file')) return { file: g('data-sentry-source-file') }
      if (g('data-source')) return parse(g('data-source'))
      if (g('data-loc')) return parse(g('data-loc'))
    }
    return null
  }

  async function describe(el) {
    const token = Math.random().toString(36).slice(2)
    el.setAttribute('data-nudge-token', token)
    const res = await send({ type: 'nudge:inspect', token })
    el.removeAttribute('data-nudge-token')
    const fw = (res && res.info) || {}
    const r = el.getBoundingClientRect()
    return {
      tag: el.tagName.toLowerCase(),
      text: textOf(el),
      selector: cssPath(el),
      attrs: attrsOf(el),
      html: htmlOf(el),
      rect: { x: r.x, y: r.y, width: r.width, height: r.height },
      styles: stylesOf(el),
      framework: { name: fw.name || null, components: fw.components || [], source: fw.source || sourceHint(el), stack: fw.stack || [] },
    }
  }

  // Same shape the server produces, for the copy-to-clipboard fallback.
  function promptText(p) {
    const L = [`UI change request: ${p.comment}`, '', `Page: ${p.page.url}`]
    p.elements.forEach((el, i) => {
      L.push('', `Element ${i + 1}: <${el.tag}>${el.text ? ` "${el.text}"` : ''}`, `  Selector: ${el.selector}`)
      const fw = el.framework
      if (fw.components.length) L.push(`  Components (inner to outer): ${fw.components.join(' < ')}`)
      if (fw.source && fw.source.file) L.push(`  Source: ${fw.source.file}${fw.source.line ? ':' + fw.source.line : ''}`)
      if (fw.stack.length) L.push(`  Rendered from: ${fw.stack.map(f => `${f.fn ? f.fn + ' ' : ''}${f.file}`).join(' <- ')}`)
      const st = Object.entries(el.styles).map(([k, v]) => `${k}: ${v}`).join('; ')
      if (st) L.push(`  Computed style: ${st}`)
      L.push(`  HTML: ${el.html}`)
    })
    return L.join('\n')
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {}
    try {
      const prev = $ta.value
      $ta.value = text
      $ta.select()
      const ok = document.execCommand('copy')
      $ta.value = prev
      return ok
    } catch {
      return false
    }
  }

  // --------------------------------------------------------------- picker

  function elementAt(x, y) {
    let el = document.elementsFromPoint(x, y).find(e => e !== host)
    while (el && el.shadowRoot) {
      const inner = el.shadowRoot.elementsFromPoint(x, y).find(e => e !== host && e !== el && el.shadowRoot.contains(e))
      if (!inner) break
      el = inner
    }
    if (el === document.documentElement || el === document.body) return el
    return el || null
  }

  // Hover and selection outlines sit a few pixels outside the element.
  const OUTSET = 3 // 1px line, so a 2px gap between it and the element
  const place = (box, r) => {
    box.style.left = r.left - OUTSET + 'px'
    box.style.top = r.top - OUTSET + 'px'
    box.style.width = r.width + OUTSET * 2 + 'px'
    box.style.height = r.height + OUTSET * 2 + 'px'
  }

  function drawHover() {
    const el = S.hover
    if (!S.picking || !el || !el.isConnected) {
      $hl.hidden = true
      $tag.hidden = true
      return
    }
    const r = el.getBoundingClientRect()
    place($hl, r)
    $hl.hidden = false
    $tag.replaceChildren(short(el), h('i', { text: `  ${Math.round(r.width)}×${Math.round(r.height)}` }))
    $tag.hidden = false
    const th = 22
    const gap = OUTSET + 4
    $tag.style.left = Math.max(4, Math.min(r.left - OUTSET, innerWidth - $tag.offsetWidth - 4)) + 'px'
    $tag.style.top = (r.top - th - gap >= 4 ? r.top - th - gap : Math.min(r.bottom + gap, innerHeight - th - 4)) + 'px'
  }

  function startPicking(keep = false) {
    if (!keep) S.selected = []
    S.adding = keep
    S.picking = true
    S.hover = null
    closeCard()
    $composer.hidden = true
    $catch.hidden = false
    if (!keep) announce()
  }
  function stopPicking() {
    S.picking = false
    S.hover = null
    $catch.hidden = true
    drawHover()
  }

  $catch.addEventListener('mousemove', e => {
    S.hover = elementAt(e.clientX, e.clientY)
    drawHover()
  })
  $catch.addEventListener('click', e => {
    e.preventDefault()
    const el = elementAt(e.clientX, e.clientY) || S.hover
    if (el) choose(el, e.shiftKey)
  })
  $catch.addEventListener('contextmenu', e => e.preventDefault())

  function choose(el, more) {
    if (!S.selected.includes(el)) S.selected.push(el)
    if (more) return // shift-click keeps picking
    stopPicking()
    openComposer()
  }

  // ------------------------------------------------------------- composer

  function renderChips() {
    S.selected = S.selected.filter(el => el.isConnected)
    const chips = S.selected.map((el, i) =>
      h(
        'span',
        { class: 'chip' },
        h('b', { class: 'num', text: String(i + 1) }),
        h('span', { text: short(el) }),
        S.selected.length > 1
          ? h('button', { class: 'x', type: 'button', title: 'Remove', onclick: () => { S.selected.splice(i, 1); renderChips() } }, line(X, 10))
          : null
      )
    )
    $chips.replaceChildren(
      ...chips,
      h('button', { class: 'add', type: 'button', title: 'Add element', 'aria-label': 'Add element', onclick: () => startPicking(true) }, line(PLUS, 12))
    )
  }

  function renderHint() {
    closeMenu()
    $hint.className = 'hint'
    if (S.target) {
      const name = h('span', { text: S.target.project })
      const target =
        S.targets.length > 1
          ? h('button', { class: 'target', type: 'button', title: 'Choose Claude Code session', 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: toggleMenu }, name, line(CHEVRON, 10))
          : h('span', { class: 'target', title: S.target.cwd || '' }, name)
      $hint.replaceChildren('Goes to Claude Code in ', target)
    } else if (S.blocked) {
      $hint.className = 'hint warn'
      $hint.textContent = 'The Nudge server is paired with another copy of this extension. See README, "Pairing".'
    } else {
      $hint.className = 'hint warn'
      $hint.textContent = 'No Claude Code session with Nudge found. Send copies the prompt to your clipboard instead.'
    }
  }

  // Session picker that opens from the project name in the hint line.
  function toggleMenu() {
    if (!$menu.hidden) return closeMenu()
    const dupes = name => S.targets.filter(t => t.project === name).length > 1
    $menu.replaceChildren(
      ...S.targets.map(t =>
        h(
          'button',
          { type: 'button', role: 'menuitem', title: t.cwd || '', onclick: () => pickTarget(t) },
          h('span', { class: 'ok', text: S.target && t.port === S.target.port ? '✓' : '' }),
          h('span', { text: t.project }),
          dupes(t.project) && t.cwd ? h('span', { class: 'path', text: t.cwd.split('/').slice(-2).join('/') }) : null
        )
      )
    )
    $menu.hidden = false
    const up = $composer.getBoundingClientRect().bottom + $menu.offsetHeight + 16 > innerHeight
    $menu.className = 'menu ' + (up ? 'up' : 'down')
    $hint.querySelector('button.target')?.setAttribute('aria-expanded', 'true')
  }
  function closeMenu() {
    $menu.hidden = true
    $hint.querySelector('button.target')?.setAttribute('aria-expanded', 'false')
  }
  function pickTarget(t) {
    S.target = t
    S.settings.cwd = t.cwd
    chrome.storage.local.set({ [originKey]: t.cwd })
    remember(targetKey() + '|' + S.shortcut) // a session chosen here needs no announcement
    renderHint()
    $ta.focus()
  }

  function syncSend() {
    $send.disabled = S.busy || !$ta.value.trim()
    $send.classList.toggle('busy', S.busy)
  }
  $ta.addEventListener('input', syncSend)

  // Clicking anywhere on the card that isn't a control puts the cursor in the text.
  $composer.addEventListener('mousedown', e => {
    const t = e.target
    if (!$menu.hidden && !$menu.contains(t) && !t.closest('button.target')) closeMenu()
    if (t.closest('button, textarea, .menu')) return
    e.preventDefault()
    $ta.focus()
  })

  function openComposer() {
    if (!S.selected.length) return
    renderChips()
    renderHint()
    syncSend()
    $composer.hidden = false
    enter($composer)
    const r = S.selected[0].getBoundingClientRect()
    const ch = $composer.offsetHeight
    let top = r.bottom + 10
    if (top + ch > innerHeight - 12) top = r.top - ch - 10
    if (top < 12) top = Math.max(12, innerHeight - ch - 12)
    $composer.style.left = Math.max(12, Math.min(r.left, innerWidth - W - 12)) + 'px'
    $composer.style.top = top + 'px'
    $ta.focus()
    refreshTargets()
  }

  function closeComposer(clear = true) {
    closeMenu()
    $composer.hidden = true
    if (clear) {
      S.selected = []
      $ta.value = ''
      syncSend()
    }
  }

  // Keep typing in the box from triggering the page's own shortcuts.
  for (const type of ['keydown', 'keyup', 'keypress', 'input', 'paste', 'copy', 'cut']) {
    $composer.addEventListener(type, e => e.stopPropagation())
  }

  // ----------------------------------------------------------------- send

  const raf = () => new Promise(r => requestAnimationFrame(() => r()))

  async function screenshot(els) {
    const rects = els.map(el => {
      const r = el.getBoundingClientRect()
      return { x: r.x, y: r.y, width: r.width, height: r.height }
    })
    host.style.display = 'none'
    await raf()
    await raf()
    await new Promise(r => setTimeout(r, 60))
    const res = await send({ type: 'nudge:capture', rects, viewport: { width: innerWidth, height: innerHeight } })
    host.style.display = ''
    return res && res.ok ? res.dataUrl : null
  }

  async function submit() {
    if (S.busy) return
    const comment = $ta.value.trim()
    if (!comment) return $ta.focus()
    const els = S.selected.filter(el => el.isConnected)
    if (!els.length) return toast('That element is no longer on the page. Pick it again.', { error: true })
    S.busy = true
    syncSend()
    try {
      const elements = []
      for (const el of els) elements.push(await describe(el))
      const payload = {
        comment,
        page: { url: location.href, title: document.title, viewport: { width: innerWidth, height: innerHeight } },
        elements,
        screenshot: null,
      }

      if (!S.target) {
        const ok = await copyText(promptText(payload))
        if (ok) {
          toast('No session found, so the prompt is on your clipboard. Paste it into Claude Code.')
          closeComposer()
        } else toast('No session found, and the clipboard is not available here.', { error: true })
        return
      }

      payload.screenshot = await screenshot(els)
      const target = S.target
      const res = await send({ type: 'nudge:send', port: target.port, payload })
      if (!res || !res.ok) {
        toast(
          res && res.error === 'untrusted_extension'
            ? 'The Nudge server is paired with another copy of this extension.'
            : `Could not reach Claude Code in ${target.project}. Is the session still running?`,
          { error: true }
        )
        refreshTargets()
        return
      }
      addPin({ id: res.id, port: target.port, project: target.project, selector: elements[0].selector, comment, status: 'queued', reply: '' }, els[0])
      toast(h('span', {}, 'Sent to Claude Code in ', h('b', { text: target.project })), { ms: 3200 })
      closeComposer()
    } finally {
      S.busy = false
      syncSend()
    }
  }
  $send.addEventListener('click', submit)

  // ----------------------------------------------------------------- pins

  const LABEL = { queued: 'Sent', working: 'Claude is on it', done: 'Done', needs_input: 'Claude has a question', failed: 'Could not do it', lost: 'Session ended' }

  function savePins() {
    try {
      sessionStorage.setItem(PIN_KEY, JSON.stringify(S.pins.map(({ el, node, ...rest }) => rest)))
    } catch {}
  }
  function addPin(data, el) {
    const pin = { n: ++S.pinSeq, ...data, el: el || null }
    pin.node = h('button', { class: 'pin', type: 'button', onclick: () => openCard(pin) })
    $pins.append(pin.node)
    S.pins.push(pin)
    renderPin(pin)
    savePins()
    return pin
  }
  function removePin(pin) {
    pin.node.remove()
    S.pins = S.pins.filter(p => p !== pin)
    if (S.card === pin) closeCard()
    savePins()
  }
  function renderPin(pin) {
    pin.node.className = 'pin ' + pin.status
    pin.node.textContent = pin.status === 'done' ? '✓' : pin.status === 'needs_input' ? '?' : pin.status === 'failed' || pin.status === 'lost' ? '!' : String(pin.n)
    pin.node.title = `${LABEL[pin.status] || pin.status}: ${pin.comment}`
  }
  function closeCard() {
    S.card = null
    $card.hidden = true
  }
  function openCard(pin) {
    if (S.card === pin) return closeCard()
    S.card = pin
    $card.replaceChildren(
      h('div', { class: 'state', text: LABEL[pin.status] || pin.status }),
      h('div', { class: 'q', text: pin.comment }),
      pin.reply ? h('div', { class: 'a', text: pin.reply }) : null,
      h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', text: FINAL.has(pin.status) ? 'Dismiss' : 'Hide', onclick: () => removePin(pin) }))
    )
    $card.hidden = false
    const r = pin.node.getBoundingClientRect()
    $card.style.left = Math.max(12, Math.min(r.left, innerWidth - 292)) + 'px'
    $card.style.top = Math.max(12, Math.min(r.bottom + 8, innerHeight - $card.offsetHeight - 12)) + 'px'
  }

  function positionPins() {
    const requery = S.frame % 30 === 0
    for (const pin of S.pins) {
      if ((!pin.el || !pin.el.isConnected) && requery) {
        try {
          pin.el = document.querySelector(pin.selector)
        } catch {
          pin.el = null
        }
      }
      if (!pin.el || !pin.el.isConnected) {
        pin.node.hidden = true
        continue
      }
      const r = pin.el.getBoundingClientRect()
      const off = r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth
      pin.node.hidden = off
      if (off) continue
      pin.node.style.left = Math.max(2, Math.min(r.right - 11, innerWidth - 24)) + 'px'
      pin.node.style.top = Math.max(2, Math.min(r.top - 11, innerHeight - 24)) + 'px'
    }
  }

  async function pollPins() {
    const open = S.pins.filter(p => !FINAL.has(p.status))
    if (!open.length || document.hidden) return
    const byPort = new Map()
    for (const p of open) byPort.set(p.port, [...(byPort.get(p.port) || []), p])
    for (const [port, pins] of byPort) {
      const res = await send({ type: 'nudge:status', port, ids: pins.map(p => p.id) })
      const list = res && res.ok && Array.isArray(res.comments) ? res.comments : null
      for (const pin of pins) {
        const next = list ? list.find(c => c.id === pin.id) : null
        if (!list) {
          pin.misses = (pin.misses || 0) + 1
          if (pin.misses < 4) continue
        }
        const status = !next || next.status === 'unknown' ? 'lost' : next.status
        const reply = (next && next.reply) || ''
        if (status === pin.status && reply === pin.reply) continue
        pin.misses = 0
        pin.status = status
        pin.reply = reply
        renderPin(pin)
        if (S.card === pin) {
          closeCard()
          openCard(pin)
        }
        if (status === 'done') toast(reply || pin.comment, { title: 'Done.', ms: 7000 })
        else if (status === 'needs_input') toast(reply || 'Check your Claude Code session.', { title: 'Claude asks:', ms: 12000 })
        else if (status === 'failed') toast(reply || pin.comment, { title: 'Could not do it.', error: true, ms: 9000 })
        else if (status === 'lost') toast('The Claude Code session ended before this comment was handled.', { error: true })
        if (status === 'done') setTimeout(() => S.pins.includes(pin) && removePin(pin), 30000)
      }
    }
    savePins()
  }

  function restorePins() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(PIN_KEY) || '[]')
      for (const p of saved) {
        if (!p || !p.id || S.pins.some(x => x.id === p.id)) continue
        S.pinSeq = Math.max(S.pinSeq, p.n || 0)
        const pin = addPin(p, null)
        pin.n = p.n || pin.n
        renderPin(pin)
      }
    } catch {}
  }

  // -------------------------------------------------------------- targets

  async function refreshTargets() {
    const res = await send({ type: 'nudge:targets' })
    if (!res || !res.ok) return
    S.targets = res.targets || []
    S.blocked = !!res.blocked && !S.targets.length
    S.target =
      S.targets.find(t => S.target && t.port === S.target.port && t.cwd === S.target.cwd) ||
      S.targets.find(t => t.cwd === S.settings.cwd) ||
      S.targets[0] ||
      null
    if (!$composer.hidden) renderHint()
  }

  // A short message the first time you start commenting on a tab, and again
  // only when the connection changes. Remembered across reloads of the tab.
  const ANNOUNCED_KEY = 'nudge:announced'
  const targetKey = () => (S.target ? `live:${S.target.port}:${S.target.cwd}` : S.blocked ? 'blocked' : 'none')
  const remember = key => {
    try {
      sessionStorage.setItem(ANNOUNCED_KEY, key)
    } catch {}
  }
  async function announce() {
    await refreshTargets()
    // The shortcut Chrome actually assigned, which may differ from Alt+C or be missing.
    const sc = ((await send({ type: 'nudge:shortcut' })) || {}).shortcut || ''
    S.shortcut = sc
    const key = targetKey() + '|' + sc
    let last = null
    try {
      last = sessionStorage.getItem(ANNOUNCED_KEY)
    } catch {}
    if (key === last) return
    remember(key)
    const keys = sc ? h('kbd', { text: sc, title: 'Nudge shortcut. Change it at chrome://extensions/shortcuts' }) : null
    if (S.target)
      toast(h('span', {}, h('span', { class: 'dot' }), h('b', { text: S.target.project }), ' connected, comment to code with Nudge.', keys), { ms: 4000 })
    else if (S.blocked) toast('The Nudge server is paired with another copy of this extension. See README, "Pairing".', { error: true, ms: 6000 })
    else toast('No Claude Code session found. Send will copy the prompt to your clipboard instead.', { error: true, ms: 6000 })
  }

  // A click in the page closes the session menu. With the comment box open, it
  // goes back to picking instead, and the click doesn't reach the page. Text you
  // typed stays as a draft for the next comment; Esc or sending clears it.
  let swallowClick = false
  window.addEventListener(
    'mousedown',
    e => {
      if (e.composedPath().includes(host)) return
      closeMenu()
      if ($composer.hidden || S.picking || S.busy) return
      e.preventDefault()
      e.stopImmediatePropagation()
      startPicking()
      S.hover = elementAt(e.clientX, e.clientY)
      drawHover()
      swallowClick = true
      setTimeout(() => (swallowClick = false), 800)
    },
    true
  )
  window.addEventListener(
    'click',
    e => {
      if (!swallowClick || e.composedPath().includes(host)) return
      swallowClick = false
      e.preventDefault()
      e.stopImmediatePropagation()
    },
    true
  )

  let timers = []
  function show() {
    if (S.visible) return
    S.visible = true
    if (!host.isConnected) document.documentElement.append(host)
    restorePins()
    timers = [setInterval(pollPins, 1500)]
    requestAnimationFrame(tick)
  }

  function tick() {
    if (!S.visible) return
    S.frame++
    if (!host.isConnected) document.documentElement.append(host)
    // Outlines for the current selection
    const live = !$composer.hidden || S.picking ? S.selected.filter(el => el.isConnected) : []
    while ($sels.children.length > live.length) $sels.lastChild.remove()
    while ($sels.children.length < live.length) $sels.append(h('div', { class: 'sel' }, h('b', { class: 'num' })))
    live.forEach((el, i) => {
      const box = $sels.children[i]
      place(box, el.getBoundingClientRect())
      box.firstChild.textContent = String(i + 1)
    })
    if (S.picking) drawHover()
    positionPins()
    requestAnimationFrame(tick)
  }

  // ------------------------------------------------------------- keyboard

  window.addEventListener(
    'keydown',
    e => {
      if (!S.visible) return
      const composing = !$composer.hidden
      if (!S.picking && !composing && $card.hidden) return
      const stop = () => {
        e.preventDefault()
        e.stopImmediatePropagation()
      }
      if (e.key === 'Escape') {
        stop()
        if (!$menu.hidden) closeMenu()
        else if (S.picking && S.adding && S.selected.length) {
          stopPicking()
          openComposer()
        } else if (S.picking) stopPicking()
        else if (composing) closeComposer()
        else closeCard()
        return
      }
      if (composing) {
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
          stop()
          submit()
        }
        return
      }
      if (S.picking && S.hover) {
        if (e.key === 'ArrowUp' && S.hover.parentElement) {
          stop()
          S.hover = S.hover.parentElement
        } else if (e.key === 'ArrowDown' && S.hover.firstElementChild) {
          stop()
          S.hover = S.hover.firstElementChild
        } else if (e.key === 'Enter') {
          stop()
          choose(S.hover, e.shiftKey)
        }
      }
    },
    true
  )
  window.addEventListener('focus', () => S.visible && !$composer.hidden && refreshTargets())

  // ----------------------------------------------------------------- boot

  chrome.storage.local.get({ [originKey]: '' }, v => {
    S.settings = { cwd: v[originKey] || '' }
  })

  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (!msg || typeof msg.type !== 'string') return
    if (msg.type === 'nudge:ping') reply({ pong: true })
    else if (msg.type === 'nudge:show') {
      show()
      reply({ ok: true })
    } else if (msg.type === 'nudge:toggle') {
      show()
      if (S.picking) stopPicking()
      else if ($composer.hidden) startPicking()
      reply({ ok: true })
    }
  })
})()
