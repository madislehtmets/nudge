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
  const CLOSE = ['M2.5 2.5l7 7M9.5 2.5l-7 7', 12, 1.6] // sized to match the + next to it
  const OPEN = ['M3.5 8.5l5-5M4.5 3.5h4v4', 12, 1.6] // to the session's window
  const UNDO = ['M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11', 24, 2.6]
  const SLIDERS = ['M2 4h7M13 4h1M2 12h1M7 12h7M9 4a2 2 0 1 0 4 0a2 2 0 1 0-4 0M3 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0', 16, 1.6]

  const CSS_TEXT = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    .layer { position: fixed; inset: 0; pointer-events: none; --a: ${ACCENT}; --on-a: ${ON_ACCENT}; --a-soft: rgba(13, 153, 255, .2);
      /* Dark theme: neutral greys, no tint. */
      --bg: #141414; --raise: #232323; --line: #282828; --text: #f5f5f5; --soft: #e0e0e0; --muted: #8c8c8c; --dim: #6b6b6b; --faint: #4d4d4d;
      --line-hi: #3a3a3a; --icon: #a3a3a3; --ph: #5e5e5e; --tgt: #7a7a7a; --sep: #1f1f1f; --btn: #1a1a1a; --sw-line: rgba(255, 255, 255, .18);
      --menu: #1a1a1a; --menu-hi: #262626; --pick: #2c2c2c; --seg-on: #303030; --sh-seg: none;
      --warn-line: #5c4214; --warn-text: #fde68a; --warn-b: #fbbf24; --warn-hint: #b98a2e;
      --ed: #9fd4ff; --ed-btn: rgba(159, 212, 255, .65); --ed-hi: #cfeaff;
      --sh-1: 0 18px 50px rgba(0, 0, 0, .45); --sh-2: 0 12px 32px rgba(0, 0, 0, .5); --sh-3: 0 10px 30px rgba(0, 0, 0, .4); --sh-tag: 0 2px 8px rgba(0, 0, 0, .25);
      color-scheme: dark;
      --ease: cubic-bezier(.2, .8, .2, 1);
      --o: var(--a); --o-fill: rgba(13, 153, 255, .06); /* element outlines */
      font: 13px/1.4 ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: var(--text);
      -webkit-font-smoothing: antialiased; text-align: left; letter-spacing: normal; }
    /* Light theme (settings): white surfaces, hairline grey borders, soft shadows. */
    .layer.light { --bg: #ffffff; --raise: #f2f2f2; --line: #e2e2e2; --text: #1a1a1a; --soft: #303030; --muted: #848484; --dim: #888888; --faint: #c6c6c6;
      --line-hi: #d0d0d0; --icon: #616161; --ph: #b0b0b0; --tgt: #888888; --sep: #efefef; --btn: #ffffff; --sw-line: rgba(0, 0, 0, .14);
      --menu: #ffffff; --menu-hi: #f2f2f2; --pick: #ebebeb; --seg-on: #ffffff; --sh-seg: 0 1px 2px rgba(0, 0, 0, .08);
      --warn-line: #f5d9a8; --warn-text: #7c4a03; --warn-b: #b45309; --warn-hint: #b7791f;
      --ed: #0a6fc2; --ed-btn: rgba(10, 111, 194, .7); --ed-hi: #075a9e;
      --sh-1: 0 14px 40px rgba(0, 0, 0, .12), 0 1px 3px rgba(0, 0, 0, .06); --sh-2: 0 10px 28px rgba(0, 0, 0, .12), 0 1px 2px rgba(0, 0, 0, .05);
      --sh-3: 0 8px 24px rgba(0, 0, 0, .1), 0 1px 2px rgba(0, 0, 0, .04); --sh-tag: 0 2px 8px rgba(0, 0, 0, .12), 0 0 0 1px rgba(0, 0, 0, .06);
      color-scheme: light; }
    [hidden] { display: none !important; }
    button, select, textarea { font: inherit; color: inherit; margin: 0; }
    button { cursor: pointer; }
    button:focus-visible { outline: 2px solid var(--a); outline-offset: 2px; }
    svg { display: block; flex: none; }

    .catch { position: fixed; inset: 0; pointer-events: auto; cursor: crosshair; }
    /* Element outlines: one 1px line, dashed while picking and solid once selected. Corners follow the element's. */
    .hl { position: fixed; border: 1px dashed var(--o); background: var(--o-fill); }
    .tag { position: fixed; background: var(--bg); color: var(--text); padding: 3px 7px; border-radius: 5px;
      font: 11px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; white-space: nowrap; max-width: 70vw;
      overflow: hidden; text-overflow: ellipsis; box-shadow: var(--sh-tag); }
    .tag i { font-style: normal; color: var(--dim); }
    /* The soft glow around a selected element breathes in and out, a little brighter at its widest. */
    .sel { position: fixed; border: 1px solid var(--o); box-shadow: 0 0 0 3px var(--a-soft); animation: glow 2.2s ease-in-out infinite alternate; }

    /* One number marker for the outline on the page and the chip in the composer, so they read as the same thing. */
    .num { min-width: 18px; height: 18px; padding: 0 4px; border-radius: 9px; background: var(--a); color: var(--on-a);
      font: 700 11px/1 ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;
      display: inline-grid; place-items: center; flex: none; }
    .sel .num { position: absolute; top: -10px; left: -10px; box-shadow: 0 1px 3px rgba(0, 0, 0, .25); }

    /* Composer: the whole card is the input. Chips on top, text in the middle, destination and send at the bottom. */
    .composer { position: fixed; display: flex; flex-direction: column; width: ${W}px; background: var(--bg); border: 1px solid var(--line); border-radius: 18px;
      box-shadow: var(--sh-1); pointer-events: auto; padding: 10px; cursor: grab; } /* drag it by any spot that isn't a control */
    .chips { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; align-items: center; }
    .composer.drag, .composer.drag * { cursor: grabbing !important; user-select: none; }
    .chip { display: inline-flex; align-items: center; gap: 6px; max-width: 100%; height: 26px; background: var(--raise);
      border: 1px solid var(--line); border-radius: 7px; padding: 0 8px 0 3px;
      font: 11px/1 ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--soft); }
    .chip.solo { padding-left: 8px; }
    /* No element: the comment is about the whole page. The row stays one line, so the box doesn't change height. */
    .chips.page { flex-wrap: nowrap; }
    .chip span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 200px; }
    .chip .x { background: none; border: 0; color: var(--muted); padding: 2px; margin-right: -4px; border-radius: 4px; display: grid; place-items: center; }
    .chip .x:hover { color: var(--text); background: var(--line); }
    .add { width: 26px; height: 26px; padding: 0; background: none; border: 1px solid transparent; color: var(--icon); border-radius: 7px;
      display: grid; place-items: center; flex: none; transition: color .15s, border-color .15s; }
    .add:hover { color: var(--text); background: var(--raise); border-color: var(--line); }
    .add[aria-pressed="true"] { color: var(--a); background: rgba(13, 153, 255, .14); border-color: rgba(13, 153, 255, .45); }
    .mode { height: 26px; min-width: 0; padding: 0 10px; border-radius: 7px; border: 1px solid var(--line); background: var(--raise); color: var(--muted);
      font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; transition: color .15s, background .15s, border-color .15s; }
    .mode:hover { color: var(--text); border-color: var(--line-hi); }
    .mode[aria-pressed="true"] { color: var(--a); background: rgba(13, 153, 255, .14); border-color: rgba(13, 153, 255, .45); }
    textarea { cursor: text; display: block; flex: none; width: 100%; min-height: 64px; resize: none; background: transparent; border: 0;
      outline: none; padding: 2px 2px 4px; font-size: 13.5px; line-height: 1.45; color: var(--text); overflow-y: auto; scrollbar-width: none; }
    textarea::-webkit-scrollbar { display: none; }
    /* It grows with the text up to a limit, then scrolls without a scrollbar: the text fades out at an edge with more behind it. */
    textarea.ft { -webkit-mask-image: linear-gradient(transparent, #000 24px); mask-image: linear-gradient(transparent, #000 24px); }
    textarea.fb { -webkit-mask-image: linear-gradient(#000 calc(100% - 24px), transparent); mask-image: linear-gradient(#000 calc(100% - 24px), transparent); }
    textarea.ft.fb { -webkit-mask-image: linear-gradient(transparent, #000 24px, #000 calc(100% - 24px), transparent);
      mask-image: linear-gradient(transparent, #000 24px, #000 calc(100% - 24px), transparent); }
    textarea::placeholder { color: var(--ph); }
    .foot { display: flex; align-items: flex-end; gap: 8px; margin-top: 8px; position: relative; flex: none; }
    .hint { flex: 1; min-width: 0; padding: 0 2px 1px; font-size: 11.5px; line-height: 1; color: var(--faint);
      display: flex; align-items: center; gap: 4px; white-space: nowrap; overflow: hidden; }
    .hint.warn { color: var(--warn-hint); white-space: normal; line-height: 1.35; display: block; }
    .target { background: none; border: 0; padding: 1px 3px; margin: -1px -3px; border-radius: 4px; color: var(--tgt); font-weight: 500;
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
    .menu { position: absolute; left: 0; min-width: 200px; max-width: 100%; background: var(--menu); border: 1px solid var(--line);
      border-radius: 10px; padding: 4px; box-shadow: var(--sh-2); z-index: 2; cursor: default; }
    .menu.down { top: calc(100% + 10px); }
    .menu.up { bottom: calc(100% + 8px); }
    .menu { width: 280px; }
    .menu button { width: 100%; text-align: left; background: none; border: 0; color: var(--soft); font-size: 12.5px; padding: 7px 9px;
      border-radius: 6px; display: flex; align-items: flex-start; gap: 8px; }
    .menu button:hover, .menu button:focus-visible { background: var(--menu-hi); color: var(--text); outline: none; }
    .menu .ok { width: 12px; color: var(--a); flex: none; line-height: 16px; }
    .menu .who { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
    .menu .top { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
    .menu .top .off-tag { margin-left: auto; flex: none; font-size: 11px; }
    .menu .name, .menu .meta { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; line-height: 16px; }
    /* A session's title is often a long branch name: it wraps onto a second line here rather than cutting off. */
    .menu .name { white-space: normal; overflow-wrap: anywhere; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
    .menu .meta { font-size: 11px; line-height: 14px; color: var(--dim); }
    .menu hr { border: 0; border-top: 1px solid var(--line); margin: 4px 2px; }
    .menu button.set { color: var(--muted); padding: 6px 9px 6px 29px; }
    .menu button.off .name { color: var(--faint); }
    .off-tag { color: var(--warn-hint); }

    .row { display: flex; align-items: center; gap: 6px; margin-top: 8px; }
    .btn { height: 28px; border-radius: 8px; border: 1px solid var(--line); background: var(--btn); padding: 0 10px;
      display: inline-flex; align-items: center; gap: 6px; color: var(--soft); transition: border-color .15s, color .15s; }
    .btn:hover { border-color: var(--faint); color: var(--text); }

    /* Style panel: change the selected element's look. Edits preview on the page and go to Claude as before → after. */
    .tog { margin-left: auto; width: 26px; height: 26px; display: grid; place-items: center; flex: none; padding: 0; border-radius: 7px;
      border: 1px solid var(--line); background: none; color: var(--muted); font-size: 12px; }
    .tog:hover { color: var(--text); background: var(--raise); }
    /* Before an element is picked there is nothing to style: a small close button sits there instead. */
    .close { margin-left: auto; width: 26px; height: 26px; display: grid; place-items: center; flex: none; padding: 0; border: 1px solid transparent;
      border-radius: 7px; background: none; color: var(--icon); transition: color .15s, border-color .15s; }
    .close:hover { color: var(--text); background: var(--raise); border-color: var(--line); } /* same as + */
    .tog[aria-pressed="true"] { color: var(--a); background: rgba(13, 153, 255, .14); border-color: rgba(13, 153, 255, .45); }
    .chip.pick { cursor: pointer; }
    .chip.on { border-color: var(--a); }
    .edits { flex: none; display: flex; align-items: center; gap: 8px; height: 26px; margin-top: 4px; padding: 0 4px 0 8px; border-radius: 7px;
      background: rgba(13, 153, 255, .1); font-size: 12px; line-height: 16px; color: var(--ed); }
    .edits button { margin-left: auto; background: none; border: 0; color: var(--ed-btn); font-size: 12px; line-height: 16px; padding: 2px 6px; border-radius: 5px;
      transition: color .15s, background-color .15s; }
    /* With Style open, the bar's space is kept even before there are edits, so the controls don't jump when it appears. */
    .edits[hidden]:has(+ .sty:not([hidden])) { display: flex !important; visibility: hidden; }
    .edits button:hover { color: var(--ed-hi); background: rgba(13, 153, 255, .16); }
    /* With Style on, the comment box grows: the controls sit between the comment and Send, and only the rows scroll. */
    .sty { display: flex; flex-direction: column; flex: 1 1 auto; min-height: 0; margin: 8px -10px 0; padding: 10px 10px 0;
      border-top: 1px solid var(--line); font-size: 12px; }
    .sty + .foot { margin: 0 -10px; padding: 8px 10px 0; border-top: 1px solid var(--line); }
    .sty[hidden] + .foot { margin: 8px 0 0; padding: 0; border-top: 0; }
    .rows { cursor: default; flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; margin: 0 -10px; padding: 0 10px 12px;
      scrollbar-width: thin; scrollbar-color: var(--line-hi) transparent; }
    .seg { flex: none; display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); background: var(--raise); border-radius: 7px; padding: 2px; margin-bottom: 4px; }
    .seg button { border: 0; background: none; color: var(--muted); height: 24px; border-radius: 5px; font-size: 12px; padding: 0 6px;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .seg button[aria-pressed="true"] { background: var(--seg-on); color: var(--text); box-shadow: var(--sh-seg); }
    .grp { border-top: 1px solid var(--sep); margin-top: 10px; padding-top: 13px; }
    .grp h3 { display: flex; align-items: center; justify-content: space-between; height: 16px; margin: 0 0 6px; font-size: 11px; font-weight: 600; color: var(--muted); }
    /* Small + at the right of a section title, and "Add style" at the bottom: rows for properties not shown yet. */
    .addp { width: 16px; height: 16px; border: 0; padding: 0; background: none; color: var(--dim); border-radius: 4px; display: grid; place-items: center; }
    .addp:hover, .addp[aria-expanded="true"] { color: var(--text); background: var(--raise); }
    .addst { display: flex; align-items: center; gap: 4px; width: 100%; height: 16px; padding: 0; border: 0;
      background: none; font-size: 11px; font-weight: 600; color: var(--muted); text-align: left; margin-left: -3px; }
    .addst:hover, .addst[aria-expanded="true"] { color: var(--text); }
    .addst:hover .addp, .addst[aria-expanded="true"] .addp { color: var(--text); background: var(--raise); }
    .sr { display: grid; grid-template-columns: 16px 54px minmax(0, 1fr); align-items: center; gap: 3px; height: 28px; }
    /* Undo arrow on an edited row; once undone it turns grey and flips into redo. */
    .ur { width: 16px; height: 16px; border: 0; padding: 0; background: none; color: var(--a); display: grid; place-items: center;
      border-radius: 4px; visibility: hidden; }
    .ur svg { transition: transform .2s var(--ease); }
    .ur:hover { background: var(--raise); }
    .sr.ed .ur, .sr.rd .ur { visibility: visible; }
    .sr.rd .ur { color: var(--dim); }
    .sr.rd .ur:hover { color: var(--soft); }
    .sr.rd .ur svg { transform: scaleX(-1); }
    .lab { color: var(--muted); user-select: none; white-space: nowrap; overflow: hidden; }
    .lab.scrub { cursor: ew-resize; }
    .sr.ed .lab { color: var(--text); }
    .ctl { display: flex; align-items: center; gap: 6px; height: 24px; min-width: 0; background: var(--raise); border: 1px solid transparent;
      border-radius: 5px; padding: 0 6px; }
    .ctl:focus-within { border-color: var(--a); }
    .ctl input, .ctl select { flex: 1; min-width: 0; width: 100%; background: none; border: 0; outline: none; font-size: 12px;
      font-variant-numeric: tabular-nums; padding: 0; color: var(--text); }
    .ctl select { appearance: none; cursor: pointer; }
    .ctl select option { background: var(--raise); }
    .ctl > svg { flex: none; color: var(--muted); pointer-events: none; }
    .sw { width: 14px; height: 14px; border-radius: 3px; border: 1px solid var(--sw-line); background: var(--c, transparent); flex: none; padding: 0; }
    .tkb { display: inline-flex; align-items: center; gap: 3px; height: 100%; max-width: 60%; border: 0; background: none; padding: 0 0 0 4px;
      color: var(--muted); flex: none; }
    .tkb:hover { color: var(--soft); }
    .tk { font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    /* Dropdown of the page's own values (colours, spacing, radii, font sizes), right under the field. */
    .pop { position: fixed; display: flex; flex-direction: column; gap: 1px; max-height: 300px; overflow-y: auto; padding: 4px;
      background: var(--menu); border: 1px solid var(--line); border-radius: 9px; box-shadow: var(--sh-2);
      pointer-events: auto; font-size: 12px; }
    .pop h4 { margin: 2px 6px 3px; font-size: 11px; font-weight: 500; color: var(--dim); }
    .pop .find { flex: none; height: 24px; margin: 0 2px 3px; background: var(--raise); border: 1px solid transparent; border-radius: 5px;
      padding: 0 6px; color: var(--text); font-size: 12px; outline: none; }
    .pop .find:focus { border-color: var(--a); }
    .pop .opt { position: relative; flex: none; display: flex; align-items: center; gap: 8px; width: 100%; height: 22px; padding: 0 6px;
      border: 0; border-radius: 4px; background: none; color: var(--soft); font-size: 12px; text-align: left; cursor: pointer; }
    .pop .opt span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .pop .opt:hover { background: var(--raise); }
    .pop .opt[aria-selected="true"] { background: var(--pick); color: var(--text); }
    .pop i { width: 12px; height: 12px; border-radius: 3px; background: var(--c, transparent); border: 1px solid var(--sw-line); flex: none; }
    .pop i.pr { width: 14px; height: 14px; background: none; border: 0; border-top: 1.5px solid var(--soft); border-left: 1.5px solid var(--soft);
      border-radius: var(--r) 0 0 0; }
    .pop i.ps { width: 14px; border: 0; border-radius: 0; background: linear-gradient(var(--soft), var(--soft)) left center / var(--w) 3px no-repeat; }
    .pop i.pt { width: 14px; border: 0; background: none; color: var(--soft); font: 600 var(--s)/12px ui-sans-serif, system-ui, sans-serif;
      font-style: normal; text-align: center; }
    .pop i.pc { background: none; border: 1px dashed var(--muted); }
    .pop em { margin-left: auto; font-style: normal; color: var(--dim); font-variant-numeric: tabular-nums; flex: none; }
    .pop hr { flex: none; border: 0; border-top: 1px solid var(--line); margin: 3px 2px; width: auto; }
    .pop input[type=color] { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; border: 0; padding: 0; }
    .pop .none { padding: 2px 6px 4px; color: var(--dim); font-size: 11.5px; }

    /* Pins on commented elements */
    .pin { position: fixed; min-width: 20px; height: 20px; padding: 0 5px; border-radius: 10px; border: 0; background: var(--a);
      color: var(--on-a); font: 700 11px/1 ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      display: grid; place-items: center; pointer-events: auto; box-shadow: 0 1px 4px rgba(0, 0, 0, .25); transition: background .25s, color .25s;
      appearance: none; --rc: rgba(13, 153, 255, .6); }
    .pin.needs_input { background: #f59e0b; color: #1c1206; --rc: rgba(245, 158, 11, .6); }
    /* The bubble pops in with a ripple when Claude finishes, and shrinks away with its notification. */
    .pin.pop { animation: pinpop .4s cubic-bezier(.34, 1.56, .64, 1) both, ripple .55s cubic-bezier(.2, .7, .3, 1) .08s both; }
    .pin.leave { pointer-events: none; animation: pinleave .38s cubic-bezier(.55, 0, .75, .2) forwards; }
    @keyframes pinpop { from { transform: scale(0) rotate(-30deg); opacity: 0; } 60% { opacity: 1; } }
    /* The ripple is the bubble's own shadow, spreading out (a pseudo-element would sit inside the button). */
    @keyframes ripple { from { box-shadow: 0 1px 4px rgba(0, 0, 0, .25), 0 0 0 0 var(--rc); }
      to { box-shadow: 0 1px 4px rgba(0, 0, 0, .25), 0 0 0 12px transparent; } }
    @keyframes pinleave { 30% { transform: scale(1.18); } to { transform: scale(0) rotate(25deg); opacity: 0; filter: blur(2px); } }
    /* While a comment waits or Claude works on it, its element's outline is the status: dashes that slowly
       march while it waits for Claude, then a light that runs around it while Claude codes. */
    .prog { position: fixed; pointer-events: none; transition: opacity .5s; }
    .prog.gone { opacity: 0; }
    .prog svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
    .prog rect { fill: none; stroke: var(--o); stroke-width: 1.5; stroke-dasharray: 4 3; stroke-opacity: .8; animation: march 1.1s linear infinite; }
    .prog.working rect { display: none; }
    .prog .run { display: none; position: absolute; inset: 0; border-radius: inherit; padding: 2px; overflow: hidden; background: rgba(13, 153, 255, .3);
      -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor; mask-composite: exclude; }
    .prog.working .run { display: block; animation: fadein .5s ease-out; }
    /* Done: the running light closes into a full ring that flares and fades, and the bubble pops in at its corner. */
    .prog.finish { animation: ringglow .6s ease-out forwards; }
    .prog.finish rect { display: none; }
    .prog.finish .run { display: block; background: var(--a); animation: ringdone .6s ease-out forwards; }
    .prog.finish .run::before { animation: none; opacity: 0; transition: opacity .2s; }
    @keyframes ringdone { from { opacity: .45; } 25% { opacity: 1; } to { opacity: 0; } }
    @keyframes ringglow { from { box-shadow: 0 0 0 0 rgba(13, 153, 255, 0); } 25% { box-shadow: 0 0 14px 2px rgba(13, 153, 255, .5); }
      to { box-shadow: 0 0 26px 10px rgba(13, 153, 255, 0); } }
    .prog .run::before { content: ""; position: absolute; left: 50%; top: 50%; width: var(--d, 200px); height: var(--d, 200px);
      margin: calc(var(--d, 200px) / -2) 0 0 calc(var(--d, 200px) / -2);
      background: conic-gradient(transparent 0 45%, var(--a) 75%, #8fd0ff 85%, transparent 100%); animation: spin 1.7s linear infinite; }
    @keyframes march { to { stroke-dashoffset: -7; } }
    @keyframes fadein { from { opacity: 0; } }
    @keyframes beat { 50% { transform: scale(.55); opacity: .55; } }
    .pin.failed, .pin.lost { background: #71717a; color: #fff; }
    .card { position: fixed; width: 280px; background: var(--bg); border: 1px solid var(--line); border-radius: 12px; padding: 10px 12px;
      pointer-events: auto; box-shadow: var(--sh-3); }
    .card .state { font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: var(--icon); margin-bottom: 4px; }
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
      padding: 9px 14px; box-shadow: var(--sh-3); color: var(--soft); overflow-wrap: anywhere;
      opacity: 0; transform: translateY(14px);
      transition: opacity .22s ease-out, transform .32s var(--ease); }
    .toast.in { opacity: 1; transform: none; }
    .toast.out { opacity: 0; transform: translateY(18px); filter: blur(3px);
      transition: opacity .8s ease, transform .9s cubic-bezier(.45, 0, .55, 1), filter .8s ease; }
    .toast b { font-weight: 600; color: var(--text); }
    .toast.ok b { color: var(--a); }
    .toast.err, .toast.warn { border-color: var(--warn-line); color: var(--warn-text); }
    .toast.err b, .toast.warn b { color: var(--warn-b); }
    /* A comment's notification changes in place: its size eases to the new one (the text is laid out at the
       new size and revealed), and the words fade in. */
    /* Icon, words and action sit on one centred row. The status icon is a 14px square as far from the left
       edge as from the top and bottom: 9px padding + (18px line - 14px) / 2 = 11px all round. */
    .toast .bd { display: flex; align-items: center; }
    .toast .words { flex: 1 1 auto; min-width: 0; }
    .toast.has-st { padding-left: 11px; }
    .toast .act { flex: none; width: 26px; height: 26px; margin: -3px -6px -3px 12px; padding: 0; border-radius: 50%; display: grid; place-items: center;
      border: 1px solid var(--line); background: var(--raise); color: var(--soft); transition: background .15s, color .15s, border-color .15s; }
    .toast .act:hover { color: var(--text); border-color: var(--line-hi); }
    .toast.warn .act { border-color: var(--warn-line); background: rgba(245, 158, 11, .1); color: var(--warn-b); }
    .toast.warn .act:hover { background: rgba(245, 158, 11, .2); color: var(--warn-text); }
    .toast.resizing { overflow: hidden; transition: opacity .22s ease-out, transform .32s var(--ease), width .38s var(--ease), height .38s var(--ease); }
    .toast .words.fade { animation: wordsin .32s ease-out both; }
    @keyframes wordsin { from { opacity: 0; filter: blur(2px); } }
    /* status icon in a comment's notification: a pulsing dot while it waits, a grid of dots while Claude codes */
    .toast .st { flex: none; position: relative; width: 14px; height: 14px; margin-right: 10px; }
    .toast .st.wait::before { content: ""; position: absolute; inset: 4px; border-radius: 50%; background: var(--a); animation: beat 1.4s ease-in-out infinite; }
    /* Claude is working on it: a 3 by 3 grid of dots that light up in an uneven, busy pattern (work going on, not waiting). */
    .toast .st.busy svg { position: absolute; inset: 0; width: 14px; height: 14px; }
    .toast .st.busy circle { fill: var(--a); opacity: .22; animation: busy 1.5s ease-in-out var(--d) infinite; transform-box: fill-box; transform-origin: center; }
    @keyframes busy { 0%, 100% { opacity: .22; } 30% { opacity: 1; } 55% { opacity: .4; } }
    /* When Claude starts, the waiting dot becomes the grid's middle dot and the others spread out from it. */
    .toast .st.busy.morph::before { content: ""; position: absolute; inset: 4px; border-radius: 50%; background: var(--a); animation: dotin .3s ease-in forwards; }
    .toast .st.busy.morph circle { animation: busy 1.5s ease-in-out var(--d) infinite, spread .5s var(--ease) var(--r) both; }
    @keyframes dotin { to { transform: scale(.4); opacity: 0; } }
    @keyframes spread { from { translate: var(--tx) var(--ty); scale: .3; opacity: 1; } }
    .toast .tm { margin-left: 8px; color: var(--muted); font-variant-numeric: tabular-nums; }
    .toast kbd { display: inline-block; margin-left: 10px; padding: 1px 6px; border: 1px solid var(--line); border-radius: 5px;
      background: var(--raise); color: var(--soft); font: 11px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; vertical-align: 1px; }
    .toast .dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: var(--a);
      box-shadow: 0 0 0 3px var(--a-soft); margin: 0 9px 1px 1px; vertical-align: middle; }
    .toast .x { position: absolute; top: -8px; left: -8px; width: 20px; height: 20px; border-radius: 50%; border: 1px solid var(--line-hi);
      background: var(--raise); color: var(--icon); padding: 0; display: grid; place-items: center;
      opacity: 0; transform: scale(.6); transition: opacity .15s ease, transform .2s var(--ease), color .15s, background .15s; }
    .toast:hover .x, .toast .x:focus-visible { opacity: 1; transform: none; }
    .toast .x:hover { color: var(--text); background: var(--line); }

    .enter { animation: enter .22s var(--ease); }
    @keyframes enter { from { opacity: 0; transform: translateY(6px) scale(.98); } }
    @keyframes spin { to { transform: rotate(360deg); } }
    @keyframes glow {
      from { border-color: rgba(13, 153, 255, .75); box-shadow: 0 0 0 2px rgba(13, 153, 255, .16); }
      to { border-color: rgb(56, 178, 255); box-shadow: 0 0 0 3.5px rgba(32, 164, 255, .3); }
    }
    @media (prefers-reduced-motion: reduce) {
      .enter, .sel, .prog rect, .prog .run, .prog .run::before, .toast .st::before, .pin.pop { animation: none; }
      .toast .st.busy circle, .toast .st.busy.morph circle, .toast .words.fade { animation: none; opacity: .7; }
      .toast .words.fade { opacity: 1; }
      .toast .st.busy.morph::before { display: none; }
      .pin.leave { animation-duration: .01s; }
      .prog.finish, .prog.finish .run { animation-duration: .01s; }
      .ur svg { transition: none; }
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
  const $progs = h('div') // progress outlines on commented elements
  const $toasts = h('div', { class: 'toasts' })

  // Composer: the whole card is the input.
  const SEND_KEY = 'Enter'
  const PLACEHOLDER = 'What should change?'
  const PAGE_PLACEHOLDER = 'What should change on this page?'
  const $chips = h('div', { class: 'chips' })
  const $ta = h('textarea', { placeholder: PLACEHOLDER, spellcheck: 'false', 'aria-label': 'Comment' })
  const $hint = h('div', { class: 'hint' })
  const $menu = h('div', { class: 'menu', role: 'menu', hidden: true })
  const $send = h('button', { class: 'send', type: 'button', title: `Send (${SEND_KEY})`, 'aria-label': 'Send' }, line(ARROW, 15))
  const $ecount = h('span')
  const $edits = h('div', { class: 'edits', hidden: true }, $ecount, h('button', { type: 'button', text: 'Undo all', onclick: () => resetEdits() }))
  let $sp // style controls, inside the comment box
  const $close = h('button', { class: 'close', type: 'button', title: 'Close (Esc)', 'aria-label': 'Close', onclick: () => closeAll() }, line(CLOSE, 12))
  const $tog = h('button', { class: 'tog', type: 'button', 'aria-pressed': 'false', title: 'Style: change how it looks', 'aria-label': 'Style', onclick: () => toggleStyle() }, line(SLIDERS, 14))
  const $composer = h(
    'div',
    { class: 'composer', hidden: true, role: 'dialog', 'aria-label': 'Nudge comment' },
    $chips,
    $ta,
    $edits,
    ($sp = h('div', { class: 'sty', hidden: true, role: 'group', 'aria-label': 'Style' })),
    h('div', { class: 'foot' }, $hint, $send, $menu)
  )
  const $pop = h('div', { class: 'pop', hidden: true, role: 'listbox' })

  const $card = h('div', { class: 'card', hidden: true })
  const $layer = h('div', { class: 'layer' }, $catch, $hl, $tag, $progs, $sels, $pins, $composer, $pop, $card, $toasts)
  root.append($layer)
  // Clicks on Nudge's own UI should not reach the page's "click outside" style handlers.
  for (const type of ['click', 'dblclick', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'touchstart', 'touchend']) {
    $layer.addEventListener(type, e => e.stopPropagation())
  }
  // A click anywhere in Nudge outside the open dropdown closes it.
  $layer.addEventListener('pointerdown', e => S.pop && !$pop.contains(e.target) && !e.target.closest('[data-pop]') && closePop(), true)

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
    styleOpen: false, // style controls open in the comment box; closed again for each new comment
    styleIdx: 0, // which selected element the panel edits
    styleState: 'default', // default, hover or focus
    styleRec: null,
    tokens: null, // the page's own CSS variables, read when the panel opens
    pop: null, // open dropdown: { k }
    compPos: null, // where the comment box was dragged to, until the next comment
    prefs: { openBox: true, light: false }, // from the settings page
  }
  const PREFS_KEY = 'nudge:prefs'
  const originKey = 'nudge:target:' + location.origin
  const PIN_KEY = 'nudge:pins'

  // Notifications rise in quickly, wait, then sink and fade out slowly.
  // Hovering pauses the countdown and shows a close button. A sticky one stays until it's
  // updated with a time (a comment's notification, which changes as Claude works on it).
  // Returns { update(text, opts), dismiss(), alive }.
  const DOT_ORDER = [0, 5, 2, 7, 3, 8, 1, 6, 4] // when each dot lights up, so the pattern looks uneven
  function dotGrid() {
    const ns = 'http://www.w3.org/2000/svg'
    const svg = document.createElementNS(ns, 'svg')
    svg.setAttribute('viewBox', '0 0 24 24')
    svg.setAttribute('aria-hidden', 'true')
    DOT_ORDER.forEach((n, i) => {
      const c = document.createElementNS(ns, 'circle')
      c.setAttribute('cx', 4 + (i % 3) * 8)
      c.setAttribute('cy', 4 + Math.floor(i / 3) * 8)
      c.setAttribute('r', 2.1)
      const dx = 1 - (i % 3)
      const dy = 1 - Math.floor(i / 3)
      c.style.setProperty('--d', (n * 0.17).toFixed(2) + 's') // when it lights up
      c.style.setProperty('--tx', dx * 8 + 'px') // the way back to the middle, for the spread
      c.style.setProperty('--ty', dy * 8 + 'px')
      c.style.setProperty('--r', (Math.abs(dx) + Math.abs(dy)) * 0.05 + 's') // middle first, corners last
      svg.append(c)
    })
    return svg
  }
  function toast(text, opts = {}) {
    const el = h('div', { class: 'toast', role: 'status' })
    const body = h('span', { class: 'bd' })
    const x = h('button', { class: 'x', type: 'button', title: 'Dismiss', 'aria-label': 'Dismiss' }, line(X, 10))
    el.append(body, x)
    const fill = (text, o, change) => {
      for (const c of ['err', 'warn', 'ok']) el.classList.toggle(c, c === (o.error ? 'err' : o.warn ? 'warn' : o.title ? 'ok' : ''))
      const prev = body.querySelector('.st')
      let icon = o.icon ? h('i', { class: 'st ' + o.icon }) : ''
      if (o.icon === 'busy') {
        // From waiting to coding: keep the dot and grow the grid out of it.
        if (change && prev && prev.classList.contains('wait')) {
          icon = prev
          icon.className = 'st busy morph'
          setTimeout(() => icon.classList.remove('morph'), 700)
        }
        icon.append(dotGrid())
      }
      const words = h('span', { class: 'words' + (change ? ' fade' : '') }, o.title ? h('b', { text: o.title + ' ' }) : '', text)
      // An action sits at the right: a round button, like the one that sends a comment.
      const act = o.action
        ? h('button', { class: 'act', type: 'button', title: o.action.label, 'aria-label': o.action.label, onclick: o.action.run }, line(o.action.icon, 12))
        : ''
      el.classList.toggle('has-st', !!icon)
      body.replaceChildren(icon, words, act)
    }
    fill(text, opts)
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

    let sticky = !!opts.sticky
    let left = opts.ms || 4500
    let started = 0
    let timer = 0
    let alive = true
    const arm = () => {
      if (sticky) return
      started = Date.now()
      timer = setTimeout(dismiss, left)
    }
    function dismiss() {
      if (el.classList.contains('out')) return
      alive = false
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
      if (!sticky) left = Math.max(1500, left - (Date.now() - started))
    })
    el.addEventListener('mouseleave', () => !el.classList.contains('out') && arm())
    x.addEventListener('click', dismiss)
    // Changes the content, then eases the notification from its old size to the new one.
    let settle = 0
    function resize(change) {
      clearTimeout(settle)
      const from = el.getBoundingClientRect()
      const fromWrap = wrap.offsetHeight
      el.classList.remove('resizing')
      el.style.width = el.style.height = body.style.width = ''
      wrap.style.height = 'auto'
      change()
      const to = el.getBoundingClientRect()
      if (matchMedia('(prefers-reduced-motion: reduce)').matches || (Math.abs(to.width - from.width) < 1 && Math.abs(to.height - from.height) < 1)) return
      body.style.width = body.getBoundingClientRect().width + 'px' // the text keeps its new layout while the box grows
      el.style.width = from.width + 'px'
      el.style.height = from.height + 'px'
      wrap.style.height = fromWrap + 'px'
      void el.offsetWidth
      el.classList.add('resizing')
      el.style.width = to.width + 'px'
      el.style.height = to.height + 'px'
      wrap.style.height = to.height + 8 + 'px'
      settle = setTimeout(() => {
        el.classList.remove('resizing')
        el.style.width = el.style.height = body.style.width = ''
        if (!el.classList.contains('out')) wrap.style.height = 'auto'
      }, 420)
    }
    arm()
    return {
      get alive() {
        return alive
      },
      dismiss,
      update(text, o = {}) {
        if (!alive) return false
        if (el.classList.contains('in')) resize(() => fill(text, o, true))
        else fill(text, o)
        clearTimeout(timer)
        sticky = !!o.sticky
        left = o.ms || 4500
        if (!el.matches(':hover')) arm()
        return true
      },
    }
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
    const ours = s => s.replace(/ data-nudge-(?:edit|force)="[^"]*"/g, '')
    const full = ours(el.outerHTML)
    if (full.length <= 2400) return full
    const open = ours(el.cloneNode(false).outerHTML).replace(/<\/[^>]+>\s*$/, '')
    return open.slice(0, 1200) + ours(el.innerHTML).slice(0, 1200) + ' …[truncated]'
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
      if (a.name === 'class' || a.name === 'style' || a.name === 'value' || a.name.startsWith('data-nudge-')) continue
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
    if (!p.elements.length) L.push('', 'No element picked: the comment is about the page as a whole.')
    p.elements.forEach((el, i) => {
      L.push('', `Element ${i + 1}: <${el.tag}>${el.text ? ` "${el.text}"` : ''}`, `  Selector: ${el.selector}`)
      const fw = el.framework
      if (fw.components.length) L.push(`  Components (inner to outer): ${fw.components.join(' < ')}`)
      if (fw.source && fw.source.file) L.push(`  Source: ${fw.source.file}${fw.source.line ? ':' + fw.source.line : ''}`)
      if (fw.stack.length) L.push(`  Rendered from: ${fw.stack.map(f => `${f.fn ? f.fn + ' ' : ''}${f.file}`).join(' <- ')}`)
      const st = Object.entries(el.styles).map(([k, v]) => `${k}: ${v}`).join('; ')
      if (st) L.push(`  Computed style: ${st}`)
      L.push(`  HTML: ${el.html}`)
      if (el.edits) L.push(...editLines(el.edits))
    })
    return L.join('\n')
  }

  // The style edits for one element, as the server writes them.
  function editLines(ed) {
    const L = ed.changes.length ? ['  Style edits:'] : []
    for (const c of ed.changes) {
      const at = c.state === 'default' ? '' : `:${c.state} `
      L.push(`    ${at}${c.prop}: ${c.from != null ? c.from + ' → ' : ''}${c.to}${c.token ? ` (var(${c.token}))` : ''}`)
    }
    if (ed.text) L.push(`  Text: "${ed.text.from}" → "${ed.text.to}"`)
    return L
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

  // Hover and selection outlines sit just outside the element and follow its
  // rounded corners, so a pill gets a pill-shaped outline and a square box a square one.
  const OUTSET = 2 // 1px line, so a 1px gap between it and the element
  const CORNERS = ['borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomRightRadius', 'borderBottomLeftRadius']
  function outlineRadius(el, r) {
    const cs = getComputedStyle(el)
    return CORNERS.map(c => {
      const [x, y = x] = cs[c].split(' ')
      const px = (v, size) => (v.endsWith('%') ? (parseFloat(v) / 100) * size : parseFloat(v)) || 0
      const rx = px(x, r.width)
      const ry = px(y, r.height)
      return rx || ry ? `${rx + OUTSET}px ${ry + OUTSET}px` : `${OUTSET}px` // square elements still get softly rounded corners
    })
  }
  const place = (box, r, el) => {
    box.style.left = r.left - OUTSET + 'px'
    box.style.top = r.top - OUTSET + 'px'
    box.style.width = r.width + OUTSET * 2 + 'px'
    box.style.height = r.height + OUTSET * 2 + 'px'
    if (el instanceof Element) outlineRadius(el, r).forEach((v, i) => (box.style[CORNERS[i]] = v))
  }

  function drawHover() {
    const el = S.hover
    if (!S.picking || !el || !el.isConnected) {
      $hl.hidden = true
      $tag.hidden = true
      return
    }
    const r = el.getBoundingClientRect()
    place($hl, r, el)
    $hl.hidden = false
    $tag.replaceChildren(short(el), h('i', { text: `  ${Math.round(r.width)}×${Math.round(r.height)}` }))
    $tag.hidden = false
    const th = 22
    const gap = OUTSET + 4
    $tag.style.left = Math.max(4, Math.min(r.left - OUTSET, innerWidth - $tag.offsetWidth - 4)) + 'px'
    $tag.style.top = (r.top - th - gap >= 4 ? r.top - th - gap : Math.min(r.bottom + gap, innerHeight - th - 4)) + 'px'
  }

  function startPicking(keep = false) {
    if (!keep) {
      S.selected = []
      S.styleOpen = false // every new comment starts as just a comment
      S.compPos = null // and next to its element
      S.styleIdx = 0
      discardEdits()
    }
    S.adding = keep
    S.picking = true
    S.hover = null
    closeCard()
    if (S.prefs.openBox && keep && !$composer.hidden) renderChips() // the box stays open while you pick more
    else {
      $composer.hidden = true
      syncPanel()
    }
    $catch.hidden = false
    if (!keep) announce()
  }
  function stopPicking() {
    S.picking = false
    S.hover = null
    $catch.hidden = true
    drawHover()
    if (!$composer.hidden) renderChips()
  }

  function closeAll() {
    stopPicking()
    closeComposer()
  }

  // A new comment. With "open the comment box right away" on (the default), the box
  // opens at once with picking on: click an element to comment on it, or just type
  // to comment on the whole page. Off, the box waits until you click an element.
  function begin() {
    startPicking()
    if (S.prefs.openBox) openComposer()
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
  // Over the comment box (or a notification, or out of the window) nothing is being pointed at.
  $catch.addEventListener('mouseleave', () => {
    S.hover = null
    drawHover()
  })

  function choose(el, more) {
    if (!S.selected.length) S.compPos = null // from a page comment: the box moves next to the element
    if (!S.selected.includes(el)) S.selected.push(el)
    if (more) return // shift-click keeps picking
    stopPicking()
    openComposer()
  }

  // ------------------------------------------------------------- composer

  function renderChips() {
    S.selected = S.selected.filter(el => el.isConnected)
    for (const [el, r] of ED) if (!S.selected.includes(el)) discard(r)
    S.styleIdx = Math.min(S.styleIdx, Math.max(0, S.selected.length - 1))
    // With Style open and several elements, a chip picks which one the controls edit.
    const multi = S.selected.length > 1
    const pick = S.styleOpen && multi
    const chips = S.selected.map((el, i) =>
      h(
        'span',
        {
          class: 'chip' + (multi ? '' : ' solo') + (pick ? ' pick' : '') + (pick && i === S.styleIdx ? ' on' : ''),
          title: pick ? 'Edit this one’s style' : null,
          onclick: pick ? () => { S.styleIdx = i; renderChips(); syncPanel() } : null,
        },
        multi ? h('b', { class: 'num', text: String(i + 1) }) : null, // numbers only tell several apart
        h('span', { text: short(el) }),
        S.selected.length > 1
          ? h('button', { class: 'x', type: 'button', title: 'Remove', onclick: e => removeChip(e, i) }, line(X, 10))
          : null
      )
    )
    const page = !S.selected.length
    // No element yet: a label says what picking does; once it's off, the same label turns it back on.
    // The + only shows once there's an element to add another to.
    const add = page
      ? h('button', {
          class: 'mode',
          type: 'button',
          'aria-pressed': String(S.picking),
          title: S.picking ? 'Stop selecting (Esc)' : 'Select an element on the page',
          onclick: () => (S.picking ? stopPicking() : startPicking(true)),
        }, 'Select an element')
      : S.prefs.openBox
      ? h('button', {
          class: 'add',
          type: 'button',
          'aria-pressed': String(S.picking),
          title: S.picking ? 'Picking: click an element on the page' : 'Add element',
          'aria-label': 'Add element',
          onclick: () => (S.picking ? stopPicking() : startPicking(true)),
        }, line(PLUS, 12))
      : h('button', { class: 'add', type: 'button', title: 'Add element', 'aria-label': 'Add element', onclick: () => startPicking(true) }, line(PLUS, 12))
    $chips.classList.toggle('page', page)
    $ta.placeholder = page ? PAGE_PLACEHOLDER : PLACEHOLDER
    $chips.replaceChildren(
      ...chips, // none for a page comment
      add,
      page ? $close : $tog
    )
  }
  function removeChip(e, i) {
    e.stopPropagation()
    S.selected.splice(i, 1)
    if (i < S.styleIdx) S.styleIdx--
    renderChips()
    renderOverrides()
    renderEditsBar()
    syncPanel()
  }

  function renderHint() {
    closeMenu()
    $hint.className = 'hint'
    if (S.target) {
      const t = S.target
      // Just the project: a session's title (often a long branch name) shows in the menu instead.
      const name = h('span', { text: t.project })
      // Opens the session list, with Nudge's settings at the bottom.
      const target = h(
        'button',
        { class: 'target', type: 'button', title: S.targets.length > 1 ? 'Choose Claude Code session' : sessionTip(t), 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: toggleMenu },
        name,
        line(CHEVRON, 10)
      )
      const nodes = ['Goes to Claude Code in ', target]
      if (t.channel === false) nodes.push(h('span', { class: 'off-tag', title: CHANNEL_OFF, text: '· channel off' }))
      $hint.replaceChildren(...nodes)
    } else if (S.blocked) {
      $hint.className = 'hint warn'
      $hint.textContent = 'The Nudge server is paired with another copy of this extension. See README, "Pairing".'
    } else {
      $hint.className = 'hint warn'
      $hint.textContent = 'No Claude Code session with Nudge found. Send copies the prompt to your clipboard instead.'
    }
  }

  // Session picker that opens from the project name in the hint line. Each row
  // shows the session's title, then its folder, where it runs and when it started.
  const CHANNEL_OFF = 'This session was started without the channel flag, so comments wait there until you type "check nudge" in it.'
  const sharesFolder = t => S.targets.filter(x => x.cwd === t.cwd).length > 1
  const startedText = ms => {
    if (!ms) return ''
    const d = new Date(ms)
    return d.toDateString() === new Date().toDateString()
      ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
      : d.toLocaleDateString([], { month: 'short', day: 'numeric' })
  }
  const sessionTip = t => [t.cwd, t.channel === false ? CHANNEL_OFF : ''].filter(Boolean).join('\n')
  function toggleMenu() {
    if (!$menu.hidden) return closeMenu()
    $menu.replaceChildren(
      ...S.targets.map(t => {
        const meta = [t.title ? t.project : '', t.host, startedText(t.startedAt)].filter(Boolean).join(' · ')
        return h(
          'button',
          { type: 'button', role: 'menuitem', class: t.channel === false ? 'off' : '', title: sessionTip(t), onclick: () => pickTarget(t) },
          h('span', { class: 'ok', text: S.target && t.port === S.target.port ? '✓' : '' }),
          h(
            'span',
            { class: 'who' },
            h(
              'span',
              { class: 'top' },
              h('span', { class: 'name', text: t.title || t.project }),
              t.channel === false ? h('span', { class: 'off-tag', text: 'channel off' }) : null
            ),
            h('span', { class: 'meta', text: meta })
          )
        )
      }),
      h('hr'),
      h('button', { type: 'button', role: 'menuitem', class: 'set', onclick: openSettings }, 'Nudge settings')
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
  function openSettings() {
    closeMenu()
    send({ type: 'nudge:settings' })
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
    // Style edits can go on their own, without a comment.
    $send.disabled = S.busy || (!$ta.value.trim() && $edits.hidden)
    $send.classList.toggle('busy', S.busy)
  }
  // The text box grows with what you write, up to about a third of the window, then scrolls.
  function fitTa() {
    const before = $ta.offsetHeight
    const top = $ta.scrollTop
    $ta.style.height = 'auto'
    const max = Math.max(64, Math.min(260, Math.round(innerHeight * 0.34)))
    $ta.style.height = Math.min($ta.scrollHeight, max) + 'px'
    $ta.scrollTop = top
    fadeTa()
    if ($ta.offsetHeight !== before && !$composer.hidden) placeComposer() // a page comment's box grows upwards
  }
  function fadeTa() {
    const over = $ta.scrollHeight - $ta.clientHeight
    $ta.classList.toggle('ft', over > 1 && $ta.scrollTop > 1)
    $ta.classList.toggle('fb', over > 1 && $ta.scrollTop < over - 1)
  }
  $ta.addEventListener('scroll', fadeTa)
  $ta.addEventListener('input', () => {
    syncSend()
    fitTa()
    // Typing with nothing picked means a comment on the page: picking stops, so the page can
    // be scrolled and clicked again while you write. "Select an element" turns it back on.
    if (S.picking && !$composer.hidden && $ta.value.trim()) stopPicking()
  })

  // Clicking anywhere on the card that isn't a control puts the cursor in the text.
  $composer.addEventListener('mousedown', e => {
    const t = e.target
    if (!$menu.hidden && !$menu.contains(t) && !t.closest('button.target')) closeMenu()
    if (t.closest('button, textarea, .menu, .sty')) return
    e.preventDefault()
    $ta.focus()
  })

  function openComposer() {
    if (!S.selected.length && !S.prefs.openBox) return
    S.tokens = null // read again: the page may have changed since last time
    renderChips()
    renderHint()
    syncSend()
    if ($composer.hidden) {
      $composer.hidden = false
      enter($composer)
    }
    renderEditsBar()
    syncPanel() // places the box too
    $ta.focus()
    refreshTargets()
  }

  // Under the first element, or above it when there's more room there. With the style
  // controls open the box is tall: it stops at the window's edge and its rows scroll.
  function placeComposer() {
    const rows = $sp.querySelector('.rows')
    const scrolled = rows ? rows.scrollTop : 0
    $composer.style.maxHeight = ''
    $toasts.style.bottom = ''
    const ch = $composer.offsetHeight
    if (!S.compPos && !S.selected.length) {
      // A page comment: bottom centre, with notifications just above it.
      const top = Math.max(12, innerHeight - ch - 16)
      $composer.style.left = Math.max(12, (innerWidth - W) / 2) + 'px'
      $composer.style.top = top + 'px'
      $toasts.style.bottom = innerHeight - top + 4 + 'px'
      return
    }
    if (S.compPos) {
      // Where you dragged it. It only moves up if the window leaves too little room below.
      const top = Math.max(12, Math.min(S.compPos.y, innerHeight - Math.min(ch, 260) - 12))
      $composer.style.maxHeight = innerHeight - top - 12 + 'px'
      $composer.style.left = Math.max(0, Math.min(S.compPos.x, innerWidth - W)) + 'px'
      $composer.style.top = top + 'px'
      if (rows) rows.scrollTop = scrolled
      return
    }
    // Lined up with the element's outline: same left edge, 8px below (or above) it.
    const r = S.selected[0].getBoundingClientRect()
    const gap = OUTSET + 8
    const below = innerHeight - r.bottom - gap - 12
    const above = r.top - gap - 12
    let top
    let max = 0
    if (ch <= below) top = r.bottom + gap
    else if (ch <= above) top = r.top - gap - ch
    else if (Math.max(below, above) >= 280) {
      max = Math.max(below, above)
      top = below >= above ? r.bottom + gap : 12
    } else {
      // The element nearly fills the window: overlap it.
      max = innerHeight - 24
      top = Math.max(12, innerHeight - Math.min(ch, max) - 12)
    }
    $composer.style.maxHeight = max ? max + 'px' : ''
    $composer.style.left = Math.max(12, Math.min(r.left - OUTSET, innerWidth - W - 12)) + 'px'
    $composer.style.top = top + 'px'
    if (rows) rows.scrollTop = scrolled
  }

  // Drag the comment box by any spot that isn't a control: the chips row, the bottom line, the edges.
  $composer.addEventListener('pointerdown', e => {
    if (e.button !== 0 || e.target.closest('button, textarea, input, select, label, .menu, .rows')) return
    const b = $composer.getBoundingClientRect()
    const dx = e.clientX - b.left
    const dy = e.clientY - b.top
    const x0 = e.clientX
    const y0 = e.clientY
    let moved = false
    const move = ev => {
      if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) return
      if (!moved) {
        moved = true
        closeMenu()
        closePop()
        $composer.classList.add('drag')
        try {
          $composer.setPointerCapture(e.pointerId)
        } catch {}
      }
      S.compPos = { x: ev.clientX - dx, y: ev.clientY - dy }
      $composer.style.left = Math.max(0, Math.min(S.compPos.x, innerWidth - W)) + 'px'
      $composer.style.top = Math.max(0, Math.min(S.compPos.y, innerHeight - 40)) + 'px'
    }
    const up = () => {
      $composer.classList.remove('drag')
      removeEventListener('pointermove', move, true)
      removeEventListener('pointerup', up, true)
      removeEventListener('pointercancel', up, true)
      if (moved) placeComposer() // settle: fit the height to where it landed
    }
    addEventListener('pointermove', move, true)
    addEventListener('pointerup', up, true)
    addEventListener('pointercancel', up, true)
  })

  function closeComposer(clear = true) {
    closeMenu()
    closePop()
    $composer.hidden = true
    $toasts.style.bottom = ''
    if (clear) {
      S.selected = []
      $ta.value = ''
      $ta.style.height = ''
      $ta.classList.remove('ft', 'fb')
      discardEdits() // not sent: the page goes back to how it was
      syncSend()
    }
    syncPanel()
  }

  // Keep typing in the box from triggering the page's own shortcuts.
  for (const type of ['keydown', 'keyup', 'keypress', 'input', 'paste', 'copy', 'cut']) {
    for (const el of [$composer, $pop]) el.addEventListener(type, e => e.stopPropagation())
  }

  // ---------------------------------------------------------- style panel
  // Change the selected element's look right on the page. Edits show as
  // temporary overrides: a stylesheet Nudge adds, keyed by a data attribute on
  // the element. The page's own code is never touched. With the comment, Claude
  // gets each change as before → after, named by the page's own CSS variable
  // when the value matches one, and makes it in the source.

  // Every property the style controls can edit. Rows marked d show for every element; the rest are
  // added with the + next to a section's title or "Add style" at the bottom. n is the full name in
  // those lists, u the unit (px unless given), kw the keywords a number field also takes.
  const SP = [
    { k: 'font-size', g: 'Text', l: 'Size', n: 'Font size', t: 'num', tok: 'text', d: 1 },
    { k: 'font-weight', g: 'Text', l: 'Weight', n: 'Font weight', t: 'sel', d: 1 },
    { k: 'color', g: 'Text', l: 'Color', n: 'Text colour', t: 'col', tok: 'colors', d: 1 },
    { k: 'line-height', g: 'Text', l: 'Leading', n: 'Line height', t: 'num', kw: ['normal'] },
    { k: 'letter-spacing', g: 'Text', l: 'Tracking', n: 'Letter spacing', t: 'num', kw: ['normal'], neg: 1 },
    { k: 'text-align', g: 'Text', l: 'Align', n: 'Text align', t: 'sel', o: ['left', 'center', 'right', 'justify'] },
    { k: 'text-transform', g: 'Text', l: 'Case', n: 'Text case', t: 'sel', o: ['none', 'uppercase', 'lowercase', 'capitalize'] },
    { k: 'text-decoration-line', g: 'Text', l: 'Line', n: 'Underline', t: 'sel', o: ['none', 'underline', 'line-through'] },
    { k: 'font-style', g: 'Text', l: 'Style', n: 'Italic', t: 'sel', o: ['normal', 'italic'] },
    { k: 'background-color', g: 'Fill', l: 'Fill', n: 'Fill', t: 'col', tok: 'colors', d: 1 },
    { k: 'width', g: 'Layout', l: 'Width', n: 'Width', t: 'num', kw: ['auto'] },
    { k: 'height', g: 'Layout', l: 'Height', n: 'Height', t: 'num', kw: ['auto'], d: 1 },
    { k: 'min-width', g: 'Layout', l: 'Min W', n: 'Min width', t: 'num', kw: ['auto'] },
    { k: 'max-width', g: 'Layout', l: 'Max W', n: 'Max width', t: 'num', kw: ['none'] },
    { k: 'min-height', g: 'Layout', l: 'Min H', n: 'Min height', t: 'num', kw: ['auto'] },
    { k: 'max-height', g: 'Layout', l: 'Max H', n: 'Max height', t: 'num', kw: ['none'] },
    { k: 'padding-inline', g: 'Layout', l: 'Pad X', n: 'Padding X', t: 'num', tok: 'space', read: 'padding-left', d: 1 },
    { k: 'padding-block', g: 'Layout', l: 'Pad Y', n: 'Padding Y', t: 'num', tok: 'space', read: 'padding-top', d: 1 },
    { k: 'margin-inline', g: 'Layout', l: 'Margin X', n: 'Margin X', t: 'num', tok: 'space', read: 'margin-left', kw: ['auto'], neg: 1 },
    { k: 'margin-block', g: 'Layout', l: 'Margin Y', n: 'Margin Y', t: 'num', tok: 'space', read: 'margin-top', kw: ['auto'], neg: 1 },
    { k: 'display', g: 'Layout', l: 'Display', n: 'Display', t: 'sel', o: ['block', 'inline', 'inline-block', 'flex', 'inline-flex', 'grid', 'none'] },
    { k: 'overflow', g: 'Layout', l: 'Overflow', n: 'Overflow', t: 'sel', read: 'overflow-x', o: ['visible', 'hidden', 'auto', 'scroll'] },
    // Shown by itself for flex and grid containers.
    { k: 'flex-direction', g: 'Flex', l: 'Flow', n: 'Direction', t: 'sel', o: ['row', 'column', 'row-reverse', 'column-reverse'], flex: 1 },
    { k: 'align-items', g: 'Flex', l: 'Align', n: 'Align items', t: 'sel', o: ['normal', 'stretch', 'flex-start', 'center', 'flex-end', 'baseline'], flex: 1 },
    { k: 'justify-content', g: 'Flex', l: 'Justify', n: 'Justify content', t: 'sel', o: ['normal', 'flex-start', 'center', 'flex-end', 'space-between', 'space-around', 'space-evenly'], flex: 1 },
    { k: 'gap', g: 'Flex', l: 'Gap', n: 'Gap', t: 'num', tok: 'space', read: 'column-gap', kw: ['normal'], flex: 1 },
    { k: 'flex-wrap', g: 'Flex', l: 'Wrap', n: 'Wrap', t: 'sel', o: ['nowrap', 'wrap'] },
    { k: 'position', g: 'Position', l: 'Type', n: 'Position', t: 'sel', o: ['static', 'relative', 'absolute', 'fixed', 'sticky'] },
    { k: 'top', g: 'Position', l: 'Top', n: 'Top', t: 'num', kw: ['auto'], neg: 1 },
    { k: 'right', g: 'Position', l: 'Right', n: 'Right', t: 'num', kw: ['auto'], neg: 1 },
    { k: 'bottom', g: 'Position', l: 'Bottom', n: 'Bottom', t: 'num', kw: ['auto'], neg: 1 },
    { k: 'left', g: 'Position', l: 'Left', n: 'Left', t: 'num', kw: ['auto'], neg: 1 },
    { k: 'z-index', g: 'Position', l: 'Z-index', n: 'Z-index', t: 'num', u: '', kw: ['auto'], neg: 1, int: 1 },
    { k: 'border-radius', g: 'Border', l: 'Radius', n: 'Radius', t: 'num', tok: 'radius', read: 'border-top-left-radius', d: 1 },
    { k: 'border-width', g: 'Border', l: 'Width', n: 'Border width', t: 'num', read: 'border-top-width', d: 1 },
    { k: 'border-color', g: 'Border', l: 'Color', n: 'Border colour', t: 'col', tok: 'colors', read: 'border-top-color', d: 1 },
    { k: 'border-style', g: 'Border', l: 'Style', n: 'Border style', t: 'sel', read: 'border-top-style', o: ['none', 'solid', 'dashed', 'dotted', 'double'] },
    { k: 'box-shadow', g: 'Effects', l: 'Shadow', n: 'Shadow', t: 'sel', tok: 'shadow', d: 1 },
    { k: 'opacity', g: 'Effects', l: 'Opacity', n: 'Opacity', t: 'num', u: '%', max: 100, int: 1 },
    { k: 'cursor', g: 'Effects', l: 'Cursor', n: 'Cursor', t: 'sel', o: ['auto', 'default', 'pointer', 'text', 'not-allowed', 'grab'] },
  ]
  const GROUPS = [...new Set(SP.map(p => p.g))]
  const SPK = Object.fromEntries(SP.map(p => [p.k, p]))
  // A number field holds a number (in px, %, or no unit) or one of its keywords such as auto.
  const unit = p => p.u ?? 'px'
  const numCss = (k, v) => (typeof v === 'string' ? v : unit(SPK[k]) === '%' ? String(Math.round(v) / 100) : v + unit(SPK[k]))
  const clampNum = (p, n) => {
    n = p.int ? Math.round(n) : Math.round(n * 10) / 10
    if (!p.neg) n = Math.max(0, n)
    return p.max != null ? Math.min(p.max, n) : n
  }
  function readNum(p, raw) {
    if (!/^-?[\d.]+(px)?$/.test(raw)) return (p.kw || []).includes(raw) ? raw : (p.kw || [])[0] ?? 0
    const n = parseFloat(raw)
    return clampNum(p, unit(p) === '%' ? n * 100 : n)
  }
  const STATES = ['default', 'hover', 'focus']
  const WEIGHTS = ['100', '200', '300', '400', '500', '600', '700', '800', '900']
  const POP_TITLE = { colors: 'Colours on this page', space: 'Spacing on this page', radius: 'Radii on this page', text: 'Font sizes on this page' }

  const ED = new Map() // element → its edits in the open comment
  const APPLIED = new Map() // sent comment id → edits still previewed while Claude works on it
  const sheets = new Map() // root node (document or shadow root) → Nudge's override stylesheet

  const isVar = v => typeof v === 'string' && v.startsWith('--')
  const toks = p => (p.tok && S.tokens && S.tokens[p.tok]) || []

  // Any CSS colour to #rrggbb (or #rrggbbaa), by painting one pixel.
  let ctx2d = null
  function toHex(c) {
    try {
      ctx2d ||= Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })
      ctx2d.clearRect(0, 0, 1, 1)
      ctx2d.fillStyle = '#000'
      ctx2d.fillStyle = c
      ctx2d.fillRect(0, 0, 1, 1)
      const [r, g, b, a] = ctx2d.getImageData(0, 0, 1, 1).data
      if (a === 0) return 'transparent'
      const x = n => n.toString(16).padStart(2, '0')
      return '#' + x(r) + x(g) + x(b) + (a < 255 ? x(a) : '')
    } catch {
      return ''
    }
  }

  // The page's design tokens: custom properties declared on :root, html or :host,
  // sorted into colours, font sizes, spacing, radii and shadows by value and name.
  function readTokens() {
    const names = new Set()
    const walk = rules => {
      for (const r of rules) {
        if (names.size > 3000) return
        if (r.style && r.selectorText && /(^|,)\s*(:root|html|:host)\b/.test(r.selectorText))
          for (const n of r.style) if (n.startsWith('--') && !n.startsWith('--tw-')) names.add(n)
        if (r.cssRules) walk(r.cssRules)
      }
    }
    for (const sh of [...document.styleSheets, ...(document.adoptedStyleSheets || [])]) {
      try {
        walk(sh.cssRules)
      } catch {} // stylesheets from other origins can't be read
    }
    const cs = getComputedStyle(document.documentElement)
    const rem = parseFloat(cs.fontSize) || 16
    const T = { colors: [], text: [], space: [], radius: [], shadow: [], hex: new Map() }
    for (const n of names) {
      const v = cs.getPropertyValue(n).trim()
      if (!v || v.length > 300) continue
      const m = /^(-?[\d.]+)(px|rem)$/.exec(v)
      if (m) {
        const px = Math.round(parseFloat(m[1]) * (m[2] === 'rem' ? rem : 1) * 100) / 100
        const kind = /radius|rounded/.test(n) ? 'radius'
          : /^--(text|font-size|fs)(-|$)/.test(n) && !/height|tracking|letter|weight/.test(n) ? 'text'
          : /spac|gap|gutter|pad/.test(n) ? 'space' : ''
        if (kind && px >= 0) T[kind].push({ name: n, px })
        continue
      }
      if (/shadow/.test(n)) {
        T.shadow.push({ name: n })
        continue
      }
      if (/^(inherit|initial|unset|revert|currentcolor|transparent|none)$/i.test(v) || T.colors.length >= 400) continue
      if (CSS.supports('color', v)) {
        const x = toHex(v)
        if (x && x !== 'transparent') {
          T.colors.push({ name: n, hex: x })
          T.hex.set(n, x)
        }
      }
    }
    for (const k of ['text', 'space', 'radius']) T[k].sort((a, b) => a.px - b.px)
    return T
  }

  const hexOf = v => (isVar(v) ? (S.tokens && S.tokens.hex.get(v)) || '' : v)
  // The page variable a value matches, if any.
  function tokenOf(k, v) {
    const p = SPK[k]
    if (isVar(v)) return v
    if (p.t === 'col') return (toks(p).find(t => t.hex === v) || {}).name || null
    if (p.t === 'num') return (toks(p).find(t => Math.abs(t.px - v) < 0.01) || {}).name || null
    return null
  }

  // A text-only element whose words can be edited in place.
  function textLeaf(el) {
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return null
    const n = el.childNodes
    return n.length === 1 && n[0].nodeType === 3 && n[0].data.trim() ? n[0] : null
  }

  function record(el) {
    let r = ED.get(el)
    if (r) return r
    const cs = getComputedStyle(el)
    const base = {}
    for (const p of SP) {
      const v = cs.getPropertyValue(p.read || p.k).trim()
      base[p.k] = p.t === 'num' ? readNum(p, v)
        : p.t === 'col' ? toHex(v)
        : p.k === 'font-weight' ? String(Math.min(900, Math.max(100, Math.round(parseFloat(v) / 100) * 100)) || 400)
        : v
    }
    const node = textLeaf(el)
    r = {
      id: Math.random().toString(36).slice(2, 10), el, base, borderStyle: cs.borderTopStyle,
      E: { default: {}, hover: {}, focus: {} }, R: { default: {}, hover: {}, focus: {} }, // edits, and undone edits for redo
      node, baseText: node ? node.data : '', text: null, rText: undefined,
      added: new Set(), // rows added with + for this element
      flex: /flex|grid/.test(cs.display),
    }
    el.setAttribute('data-nudge-edit', r.id)
    ED.set(el, r)
    return r
  }

  const editCount = r => STATES.reduce((a, s) => a + Object.keys(r.E[s]).length, 0)
  const hasEdits = r => editCount(r) > 0 || r.text != null
  const cur = (k, r = S.styleRec, s = S.styleState) => r.E[s][k] ?? (s !== 'default' ? r.E.default[k] : undefined) ?? r.base[k]
  const inherited = (r, k, s) => (s === 'default' ? r.base[k] : r.E.default[k] ?? r.base[k])
  const same = (k, a, b) => (SPK[k].t === 'col' ? hexOf(a) === hexOf(b) : String(a) === String(b))

  function rulesFor(r) {
    const sel = `[data-nudge-edit="${r.id}"]`
    const decl = o =>
      Object.entries(o)
        .map(([k, v]) => {
          let d = `${k}: ${isVar(v) ? `var(${v})` : SPK[k].t === 'num' ? numCss(k, v) : v} !important`
          if (k === 'border-width' && v > 0 && /none|hidden/.test(r.borderStyle) && !o['border-style']) d += '; border-style: solid !important'
          return d
        })
        .join('; ')
    const out = []
    if (Object.keys(r.E.default).length) out.push(`${sel} { ${decl(r.E.default)} }`)
    if (Object.keys(r.E.hover).length) out.push(`${sel}:hover, ${sel}[data-nudge-force="hover"] { ${decl(r.E.hover)} }`)
    if (Object.keys(r.E.focus).length) out.push(`${sel}:focus-visible, ${sel}[data-nudge-force="focus"] { ${decl(r.E.focus)} }`)
    return out.join('\n')
  }

  function renderOverrides() {
    const byRoot = new Map()
    for (const r of [...ED.values(), ...[...APPLIED.values()].flat()]) {
      if (!r.el.isConnected) continue
      const rn = r.el.getRootNode()
      byRoot.set(rn, (byRoot.get(rn) || '') + rulesFor(r) + '\n')
    }
    for (const [rn, sheet] of sheets) if (!byRoot.has(rn)) sheet.replaceSync('')
    for (const [rn, text] of byRoot) {
      let sheet = sheets.get(rn)
      if (!sheet) {
        sheet = new CSSStyleSheet()
        try {
          rn.adoptedStyleSheets = [...rn.adoptedStyleSheets, sheet]
        } catch {
          continue
        }
        sheets.set(rn, sheet)
      }
      try {
        sheet.replaceSync(text)
      } catch {}
    }
  }

  // While Nudge describes the element for Claude, the page shows its original look and text.
  function suspendEdits(on) {
    for (const sheet of sheets.values()) sheet.disabled = on
    for (const r of ED.values()) if (r.text != null && r.node) r.node.data = on ? r.baseText : r.text
  }

  const unmark = r => {
    r.el.removeAttribute('data-nudge-edit')
    r.el.removeAttribute('data-nudge-force')
  }
  function discard(r) {
    if (r.text != null && r.node && r.node.data === r.text) r.node.data = r.baseText
    unmark(r)
    ED.delete(r.el)
  }
  function discardEdits() {
    for (const r of [...ED.values()]) discard(r)
    closePop()
    renderOverrides()
    renderEditsBar()
  }
  // After sending, edits stay on the page while Claude works on them.
  function handOff(id) {
    const keep = []
    for (const r of ED.values()) {
      r.el.removeAttribute('data-nudge-force')
      if (hasEdits(r)) keep.push(r)
      else unmark(r)
    }
    ED.clear()
    if (keep.length) APPLIED.set(id, keep)
    renderOverrides()
    renderEditsBar()
  }
  // Once Claude is done, the real code takes over. If it couldn't do it, the text goes back too.
  function release(id, revertText) {
    const list = APPLIED.get(id)
    if (!list) return
    APPLIED.delete(id)
    for (const r of list) {
      if (revertText && r.text != null && r.node && r.node.data === r.text) r.node.data = r.baseText
      unmark(r)
    }
    renderOverrides()
  }

  function reset(r) {
    for (const s of STATES) {
      Object.assign(r.R[s], r.E[s])
      r.E[s] = {}
    }
    if (r.text != null) {
      r.rText = r.text
      r.text = null
      if (r.node) r.node.data = r.baseText
    }
  }
  function resetEdits() {
    for (const r of ED.values()) reset(r)
    closePop()
    renderOverrides()
    if (S.styleRec && !$sp.hidden) fillAll()
    renderEditsBar()
  }

  function renderEditsBar() {
    let n = 0
    let t = 0
    for (const r of ED.values()) {
      n += editCount(r)
      if (r.text != null) t++
    }
    $ecount.textContent = [n ? `${n} style edit${n > 1 ? 's' : ''}` : '', t ? `${t} text edit${t > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ')
    $edits.hidden = !n && !t
    syncSend()
  }

  // What Claude gets for one element.
  function editPayload(r) {
    if (!r || !hasEdits(r)) return null
    const show = (k, v) => (isVar(v) ? hexOf(v) || `var(${v})` : SPK[k].t === 'num' ? numCss(k, v) : String(v))
    const changes = []
    for (const s of STATES)
      for (const [k, v] of Object.entries(r.E[s])) {
        const shadowVar = k === 'box-shadow' && isVar(v)
        changes.push({
          state: s, prop: k,
          from: s === 'default' ? show(k, r.base[k]) : null,
          to: shadowVar ? `var(${v})` : show(k, v),
          token: shadowVar ? null : tokenOf(k, v),
        })
      }
    return { changes, text: r.text != null ? { from: r.baseText, to: r.text } : null }
  }

  // ------------------------------------------------------------- panel UI

  function toggleStyle() {
    S.styleOpen = !S.styleOpen
    syncPanel()
    renderChips()
    if (!S.styleOpen) $ta.focus()
  }

  const panelEl = () => (S.styleOpen && !$composer.hidden && !S.picking && S.selected.length ? S.selected[Math.min(S.styleIdx, S.selected.length - 1)] : null)

  function syncPanel() {
    $tog.setAttribute('aria-pressed', String(S.styleOpen))
    $send.title = panelEl() ? `Send (${isMac ? '⌘' : 'Ctrl+'}Enter)` : `Send (${SEND_KEY})`
    const el = panelEl()
    for (const r of ED.values()) if (r.el !== el || S.styleState === 'default') r.el.removeAttribute('data-nudge-force')
    if (!el || !el.isConnected) {
      $sp.hidden = true
      closePop()
      S.styleRec = null
    } else {
      S.tokens ||= readTokens()
      const r = record(el)
      if (S.styleState !== 'default') el.setAttribute('data-nudge-force', S.styleState)
      S.styleRec = r
      buildPanel()
      $sp.hidden = false
    }
    if (!$composer.hidden) placeComposer()
  }

  const seg = (items, now, pick) =>
    h('div', { class: 'seg' }, ...items.map(([v, label]) => h('button', { type: 'button', 'aria-pressed': String(v === now), title: label, text: label, onclick: () => pick(v) })))

  // Default/Hover/Focus stays put; the rows under it scroll.
  function buildPanel() {
    const r = S.styleRec
    closePop()
    const old = $sp.querySelector('.rows')
    const rows = h('div', { class: 'rows', onscroll: () => S.pop && closePop() })
    for (const g of GROUPS) {
      const all = SP.filter(p => p.g === g)
      const shown = all.filter(p => isShown(r, p))
      if (!shown.length) continue
      const more = all.length > shown.length
      rows.append(
        h('div', { class: 'grp', 'data-g': g },
          h('h3', {}, h('span', { text: g }),
            more ? h('button', { class: 'addp', type: 'button', 'data-pop': 'add:' + g, title: `Add to ${g}`, 'aria-label': `Add to ${g}`, 'aria-haspopup': 'listbox', onclick: e => toggleAddPop(g, e.currentTarget) }, line(PLUS, 10)) : null),
          ...shown.map(rowFor))
      )
    }
    if (r.node) rows.append(h('div', { class: 'grp' }, h('h3', { text: 'Content' }), textRow()))
    // Last, set like a section title: everything not shown yet.
    if (SP.some(p => !isShown(r, p)))
      rows.append(h('div', { class: 'grp' },
        h('button', { class: 'addst', type: 'button', 'data-pop': 'add:', 'aria-haspopup': 'listbox', onclick: e => toggleAddPop('', e.currentTarget) },
          h('span', { class: 'addp' }, line(PLUS, 10)), h('span', { text: 'Add style' }))))
    $sp.replaceChildren(
      seg([['default', 'Default'], ['hover', 'Hover'], ['focus', 'Focus']], S.styleState, v => {
        S.styleState = v
        syncPanel()
      }),
      rows
    )
    if (old) rows.scrollTop = old.scrollTop
    fillAll()
  }

  // A row shows when it's a default, the element is a flex/grid container and it's a flex row,
  // it was added, or it has an edit (or one to redo) in any state.
  const isShown = (r, p) =>
    p.d || (p.flex && r.flex) || r.added.has(p.k) || STATES.some(s => p.k in r.E[s] || p.k in r.R[s])

  function toggleAddPop(g, anchor) {
    if (S.pop && S.pop.add === g) return closePop()
    const r = S.styleRec
    const list = SP.filter(p => !isShown(r, p) && (!g || p.g === g))
    S.pop = { add: g }
    const kids = []
    const showV = p => {
      const v = cur(p.k)
      return p.t === 'num' ? numCss(p.k, v) : p.t === 'col' ? hexOf(v) || v : String(v)
    }
    if (!g && list.length > 12) {
      const find = h('input', { class: 'find', placeholder: 'Filter', spellcheck: 'false', 'aria-label': 'Filter' })
      find.addEventListener('input', () => {
        const q = find.value.trim().toLowerCase()
        for (const o of $pop.querySelectorAll('.opt[data-add]')) o.hidden = !!q && !o.dataset.name.includes(q)
        for (const t of $pop.querySelectorAll('h4[data-g]')) t.hidden = ![...$pop.querySelectorAll(`.opt[data-g="${t.dataset.g}"]`)].some(o => !o.hidden)
      })
      kids.push(find)
    }
    let last = null
    for (const p of list) {
      if (!g && p.g !== last) kids.push(h('h4', { 'data-g': p.g, text: (last = p.g) }))
      kids.push(h('button', { class: 'opt', type: 'button', role: 'option', 'data-add': p.k, 'data-g': p.g, 'data-name': (p.n + ' ' + p.k).toLowerCase() },
        h('span', { text: p.n }), h('em', { text: showV(p) })))
    }
    if (g) kids.unshift(h('h4', { text: `Add to ${g}` }))
    $pop.replaceChildren(...kids)
    $pop.hidden = false
    anchor.setAttribute('aria-expanded', 'true')
    const a = anchor.getBoundingClientRect()
    const w = g ? 190 : a.width
    $pop.style.width = w + 'px'
    const ph = $pop.offsetHeight
    $pop.style.left = Math.max(8, Math.min(g ? a.right - w : a.left, innerWidth - w - 8)) + 'px'
    $pop.style.top = (a.bottom + 4 + ph <= innerHeight - 8 ? a.bottom + 4 : Math.max(8, a.top - ph - 4)) + 'px'
    ;($pop.querySelector('.find') || $pop.querySelector('.opt'))?.focus()
  }

  function addRow(k) {
    S.styleRec.added.add(k)
    buildPanel()
    placeComposer()
    const row = $sp.querySelector(`[data-k="${k}"]`)
    row.scrollIntoView({ block: 'nearest' })
    row.querySelector('.ctl input, .ctl select')?.focus()
  }

  const undoBtn = k => h('button', { class: 'ur', type: 'button', onclick: () => undoRedo(k) }, line(UNDO, 12))
  const tkBtn = p =>
    h('button', { class: 'tkb', type: 'button', 'data-pop': p.k, 'aria-haspopup': 'listbox', 'aria-label': `${p.g} ${p.l}: values on this page`, onclick: e => togglePop(p.k, e.currentTarget) },
      h('span', { class: 'tk' }), line(CHEVRON, 9))

  function selectOptions(p) {
    if (p.k === 'font-weight') return WEIGHTS.map(w => [w, w])
    if (p.o) return [...new Set([String(S.styleRec.base[p.k]), ...p.o])].map(v => [v, v])
    const base = S.styleRec.base[p.k]
    const vals = [...new Set([base, 'none', ...toks(p).map(t => t.name)])]
    return vals.map(v => [v, v === 'none' ? 'none' : isVar(v) ? v.slice(2) : 'current'])
  }

  function rowFor(p) {
    const k = p.k
    const lab = h('span', { class: 'lab' + (p.t === 'col' ? '' : ' scrub'), text: p.l, title: p.t === 'col' ? '' : 'Drag to change' })
    let ctl
    if (p.t === 'num') {
      const f = h('input', { inputmode: 'decimal', 'aria-label': `${p.g} ${p.l}` })
      f.addEventListener('change', () => {
        const raw = f.value.trim().toLowerCase()
        const n = parseFloat(raw)
        if ((p.kw || []).includes(raw)) setValue(k, raw)
        else if (Number.isFinite(n)) setValue(k, clampNum(p, n))
        else fillRow(k)
      })
      f.addEventListener('keydown', e => {
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault()
          setValue(k, stepNum(k, cur(k), e.key === 'ArrowUp' ? 1 : -1, e.shiftKey))
          f.value = String(cur(k)) // the row skips the field you're in, so show the new value here
          f.select()
        } else if (e.key === 'Enter') f.blur()
      })
      // Once you're in the field, the scroll wheel steps the value too (up = more): every notch of a
      // stepped wheel is one step, however small its delta. A trackpad sends a stream of tiny moves,
      // so those step at most every 35ms.
      let last = 0
      f.addEventListener(
        'wheel',
        e => {
          if (f !== root.activeElement) return
          e.preventDefault()
          const delta = e.deltaY || e.deltaX
          if (!delta || e.timeStamp - last < 35) return
          last = e.timeStamp
          setValue(k, stepNum(k, cur(k), delta < 0 ? 1 : -1, e.shiftKey))
          f.value = String(cur(k))
          f.select()
        },
        { passive: false }
      )
      ctl = h('div', { class: 'ctl' }, f, toks(p).length ? tkBtn(p) : null)
    } else if (p.t === 'col') {
      const f = h('input', { spellcheck: 'false', 'aria-label': `${p.g} ${p.l}` })
      f.addEventListener('change', () => {
        const v = parseColor(f.value)
        if (v) setValue(k, v)
        else fillRow(k)
      })
      f.addEventListener('keydown', e => e.key === 'Enter' && f.blur())
      const sw = h('button', { class: 'sw', type: 'button', 'data-pop': k, 'aria-label': `${p.g} ${p.l}: choose a colour`, onclick: e => togglePop(k, e.currentTarget) })
      ctl = h('div', { class: 'ctl' }, sw, f, tkBtn(p))
    } else {
      const f = h('select', { 'aria-label': `${p.g} ${p.l}` }, ...selectOptions(p).map(([v, label]) => h('option', { value: v, text: label })))
      f.addEventListener('change', () => setValue(k, f.value))
      ctl = h('div', { class: 'ctl' }, f, line(CHEVRON, 9))
    }
    if (p.t !== 'col') lab.addEventListener('pointerdown', e => scrub(e, k, lab))
    return h('div', { class: 'sr', 'data-k': k }, undoBtn(k), lab, ctl)
  }

  function textRow() {
    const r = S.styleRec
    const f = h('input', { spellcheck: 'false', 'aria-label': 'Text' })
    f.addEventListener('input', () => {
      r.rText = undefined
      r.text = f.value === r.baseText ? null : f.value
      r.node.data = r.text ?? r.baseText
      fillText()
      renderEditsBar()
    })
    f.addEventListener('keydown', e => e.key === 'Enter' && f.blur())
    return h('div', { class: 'sr', 'data-k': 'text' }, undoBtn('text'), h('span', { class: 'lab', text: 'Text' }), h('div', { class: 'ctl' }, f))
  }

  function markRow(row, ed, rd, name) {
    row.classList.toggle('ed', ed)
    row.classList.toggle('rd', rd)
    const b = row.querySelector('.ur')
    const t = ed ? `Undo ${name} edit` : rd ? `Redo ${name} edit` : ''
    b.title = t
    b.setAttribute('aria-label', t || name)
    b.tabIndex = ed || rd ? 0 : -1
  }

  function fillRow(k) {
    const row = $sp.querySelector(`[data-k="${k}"]`)
    if (!row) return
    const r = S.styleRec
    const s = S.styleState
    const p = SPK[k]
    const v = cur(k)
    const ed = k in r.E[s]
    markRow(row, ed, !ed && k in r.R[s], p.l.toLowerCase())
    const f = row.querySelector('.ctl input, .ctl select')
    if (f && f !== root.activeElement) f.value = p.t === 'col' ? hexOf(v) || v : String(v)
    const tk = row.querySelector('.tk')
    if (tk) tk.textContent = (tokenOf(k, v) || '').slice(2)
    const sw = row.querySelector('.sw')
    if (sw) sw.style.setProperty('--c', hexOf(v) || 'transparent')
  }
  function fillText() {
    const r = S.styleRec
    const row = $sp.querySelector('[data-k="text"]')
    if (!row) return
    markRow(row, r.text != null, r.text == null && r.rText !== undefined, 'text')
    const f = row.querySelector('input')
    if (f !== root.activeElement) f.value = r.text ?? r.baseText
  }
  function fillAll() {
    SP.forEach(p => fillRow(p.k))
    fillText()
  }

  function setValue(k, v) {
    const r = S.styleRec
    const s = S.styleState
    delete r.R[s][k]
    if (same(k, v, inherited(r, k, s))) delete r.E[s][k]
    else r.E[s][k] = v
    renderOverrides()
    fillRow(k)
    if (S.pop && S.pop.k === k && S.pop.k) syncPop()
    renderEditsBar()
  }

  function undoRedo(k) {
    const r = S.styleRec
    const s = S.styleState
    if (k === 'text') {
      if (r.text != null) {
        r.rText = r.text
        r.text = null
      } else if (r.rText !== undefined) {
        r.text = r.rText
        r.rText = undefined
      }
      r.node.data = r.text ?? r.baseText
      fillText()
      return renderEditsBar()
    }
    const e = r.E[s]
    const rd = r.R[s]
    if (k in e) {
      rd[k] = e[k]
      delete e[k]
    } else if (k in rd) {
      e[k] = rd[k]
      delete rd[k]
    }
    renderOverrides()
    fillRow(k)
    renderEditsBar()
  }

  // A typed colour: a page variable by name, or any CSS colour, which snaps to a variable of the same colour.
  function parseColor(s) {
    s = s.trim()
    const name = (/^var\((--[\w-]+)\)$/.exec(s) || [])[1] || (s.startsWith('--') ? s : (S.tokens.colors.find(t => t.name === '--' + s) || {}).name)
    if (name && S.tokens.hex.has(name)) return name
    if (!s || !CSS.supports('color', s)) return null
    return snapColor(toHex(s))
  }
  const snapColor = hex => (S.tokens.colors.find(t => t.hex === hex) || {}).name || hex

  // Arrow keys and dragging walk the page's own scale when it has one, otherwise 1px (10px with Shift).
  // Arrow keys, the scroll wheel and dragging all go 1 at a time (10 with Shift), so any value is
  // reachable. The page's own values are in the dropdown; a value that lands on one shows its name.
  function stepNum(k, from, d, big) {
    if (!d) return from
    if (typeof from === 'string') from = numFrom(k)
    // From a fractional value like 13.3, the first step lands on the next whole number (14 or 13).
    const base = d > 0 ? Math.floor(from + 1e-6) : Math.ceil(from - 1e-6)
    return clampNum(SPK[k], base + d * (big ? 10 : 1))
  }

  // Where arrows start from when a field shows a keyword like auto or none: the element's current size.
  function numFrom(k) {
    const el = S.styleRec.el
    const b = el.getBoundingClientRect()
    const cs = getComputedStyle(el)
    if (/width/.test(k)) return Math.round(b.width)
    if (/height/.test(k) && k !== 'line-height') return Math.round(b.height)
    if (k === 'line-height') return Math.round(parseFloat(cs.fontSize) * 1.2)
    return 0
  }

  // Drag a label sideways to change its value, as in design tools.
  function scrub(e, k, lab) {
    if (e.button !== 0) return
    e.preventDefault()
    lab.setPointerCapture(e.pointerId)
    const p = SPK[k]
    const x0 = e.clientX
    const v0 = cur(k)
    const coarse = p.t !== 'num'
    const move = ev => {
      const d = Math.trunc((ev.clientX - x0) / (coarse ? 14 : 3))
      let v
      if (p.t === 'num') v = stepNum(k, v0, d, ev.shiftKey)
      else {
        const o = selectOptions(p).map(x => x[0])
        v = o[Math.max(0, Math.min(o.length - 1, o.indexOf(String(v0)) + d))]
      }
      if (v != null && String(v) !== String(cur(k))) setValue(k, v)
    }
    const up = () => {
      lab.removeEventListener('pointermove', move)
      lab.removeEventListener('pointerup', up)
      lab.removeEventListener('pointercancel', up)
    }
    lab.addEventListener('pointermove', move)
    lab.addEventListener('pointerup', up)
    lab.addEventListener('pointercancel', up)
  }

  // ------------------------------------------------- dropdown of page values

  function togglePop(k, anchor) {
    if (S.pop && S.pop.k === k) return closePop()
    openPop(k, anchor)
  }
  function closePop() {
    S.pop = null
    $pop.hidden = true
    for (const b of $sp.querySelectorAll('[aria-expanded="true"]')) b.setAttribute('aria-expanded', 'false')
  }

  function openPop(k, anchor) {
    const p = SPK[k]
    const list = toks(p)
    S.pop = { k }
    const kids = [h('h4', { text: POP_TITLE[p.tok] || 'On this page' })]
    if (list.length > 12) {
      const find = h('input', { class: 'find', placeholder: 'Filter', spellcheck: 'false', 'aria-label': 'Filter' })
      find.addEventListener('input', () => {
        const q = find.value.trim().toLowerCase()
        for (const o of $pop.querySelectorAll('.opt[data-v]')) o.hidden = !!q && !o.dataset.name.includes(q)
      })
      kids.push(find)
    }
    if (!list.length) kids.push(h('div', { class: 'none', text: 'No variables for this on the page.' }))
    for (const t of list) {
      const name = t.name.slice(2)
      let icon
      if (p.t === 'col') {
        icon = h('i')
        icon.style.setProperty('--c', t.hex)
      } else if (p.tok === 'radius') {
        icon = h('i', { class: 'pr' })
        icon.style.setProperty('--r', Math.min(12, t.px * 0.75) + 'px')
      } else if (p.tok === 'space') {
        icon = h('i', { class: 'ps' })
        icon.style.setProperty('--w', Math.max(2, Math.min(14, Math.round(t.px / 32 * 14))) + 'px')
      } else {
        icon = h('i', { class: 'pt', text: 'A' })
        icon.style.setProperty('--s', Math.max(7, Math.min(14, t.px * 0.6)) + 'px')
      }
      kids.push(h('button', { class: 'opt', type: 'button', role: 'option', 'data-v': p.t === 'col' ? t.name : String(t.px), 'data-name': name.toLowerCase(), title: `var(${t.name})` },
        icon, h('span', { text: name }), h('em', { text: p.t === 'col' ? t.hex : String(t.px) })))
    }
    kids.push(h('hr'))
    if (p.t === 'col') {
      const pick = h('input', { type: 'color', 'aria-label': 'Custom colour' })
      pick.addEventListener('input', () => setValue(k, snapColor(pick.value)))
      kids.push(h('label', { class: 'opt', role: 'option', 'data-custom': '' }, h('i', { class: 'cs' }), h('span', { text: 'Custom colour' }), h('em'), pick))
    } else {
      kids.push(h('button', { class: 'opt', type: 'button', role: 'option', 'data-custom': '' }, h('i', { class: 'pc' }), h('span', { text: 'Custom value' }), h('em')))
    }
    $pop.replaceChildren(...kids)
    $pop.hidden = false
    syncPop()
    // A dropdown: right under the field, as wide as it; above it only when there's no room below.
    const r = anchor.closest('.ctl').getBoundingClientRect()
    $pop.style.width = r.width + 'px'
    const h2 = $pop.offsetHeight
    $pop.style.left = Math.max(8, Math.min(r.left, innerWidth - r.width - 8)) + 'px'
    $pop.style.top = (r.bottom + 4 + h2 <= innerHeight - 8 ? r.bottom + 4 : Math.max(8, r.top - h2 - 4)) + 'px'
    ;($pop.querySelector('.find') || $pop.querySelector('[aria-selected="true"]') || $pop.querySelector('.opt'))?.focus()
  }

  function syncPop() {
    const k = S.pop.k
    const p = SPK[k]
    const v = cur(k)
    const t = tokenOf(k, v)
    let onList = false
    for (const o of $pop.querySelectorAll('.opt[data-v]')) {
      const on = p.t === 'col' ? o.dataset.v === t : Math.abs(Number(o.dataset.v) - v) < 0.01
      o.setAttribute('aria-selected', String(on))
      onList ||= on
    }
    const c = $pop.querySelector('[data-custom]')
    c.setAttribute('aria-selected', String(!onList))
    c.querySelector('em').textContent = onList ? '' : p.t === 'col' ? hexOf(v) : String(v)
    if (p.t === 'col') {
      c.querySelector('i').style.setProperty('--c', hexOf(v) || 'transparent')
      const hx = hexOf(v)
      if (/^#[0-9a-f]{6}$/.test(hx)) c.querySelector('input').value = hx
    }
  }

  $pop.addEventListener('click', e => {
    const o = e.target.closest('button.opt')
    if (!o || !S.pop) return
    const k = S.pop.k
    closePop()
    if (o.dataset.add) return addRow(o.dataset.add)
    if (o.dataset.v != null) setValue(k, SPK[k].t === 'col' ? o.dataset.v : Number(o.dataset.v))
    else if (o.hasAttribute('data-custom')) {
      const f = $sp.querySelector(`[data-k="${k}"] .ctl input`)
      f.focus()
      f.select()
    }
  })
  $sp.addEventListener('scroll', () => S.pop && closePop())
  addEventListener('resize', () => {
    if (S.pop) closePop()
    if (!$composer.hidden) placeComposer()
  })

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
    const comment = $ta.value.trim() || ($edits.hidden ? '' : 'Make the style edits below.')
    if (!comment) return $ta.focus()
    const els = S.selected.filter(el => el.isConnected)
    if (S.selected.length && !els.length) return toast('That element is no longer on the page. Pick it again.', { error: true })
    S.busy = true
    syncSend()
    try {
      // Describe the page as it really is; the edits go along as their own list.
      const elements = []
      suspendEdits(true)
      try {
        for (const el of els) elements.push(await describe(el))
      } finally {
        suspendEdits(false)
      }
      els.forEach((el, i) => {
        const ed = editPayload(ED.get(el))
        if (ed) elements[i].edits = ed
      })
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

      payload.screenshot = await screenshot(els) // the whole visible page when nothing is picked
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
      handOff(res.id)
      // A page comment has no element, so only its notification shows progress.
      const pin = addPin(
        {
          id: res.id,
          port: target.port,
          project: target.project,
          channelOff: target.channel === false,
          host: target.host || '',
          focus: !!target.focus, // its window can be brought to the front, to answer a question there
          selector: elements[0] ? elements[0].selector : null,
          page: !elements.length,
          comment,
          status: 'queued',
          reply: '',
        },
        els[0]
      )
      notify(pin)
      closeComposer()
    } finally {
      S.busy = false
      syncSend()
    }
  }
  $send.addEventListener('click', submit)

  // ----------------------------------------------------------------- pins

  const LABEL = { queued: 'Sent', working: 'Claude is working on it', done: 'Done', needs_input: 'Claude has a question', failed: 'Could not do it', lost: 'Session ended' }

  const BUSY = new Set(['queued', 'working'])
  function savePins() {
    try {
      sessionStorage.setItem(PIN_KEY, JSON.stringify(S.pins.map(({ el, node, prog, note, tm, pw, ph, fin, leaveDue, ...rest }) => rest)))
    } catch {}
  }
  function addPin(data, el) {
    const pin = { n: ++S.pinSeq, ...data, el: el || null }
    pin.node = h('button', { class: 'pin', type: 'button', hidden: true, onclick: () => openCard(pin) })
    pin.node.addEventListener('animationend', e => e.animationName === 'ripple' && pin.node.classList.remove('pop'))
    $pins.append(pin.node)
    if (!pin.page) {
      const ns = 'http://www.w3.org/2000/svg'
      const svg = document.createElementNS(ns, 'svg')
      svg.setAttribute('aria-hidden', 'true')
      svg.append(document.createElementNS(ns, 'rect'))
      pin.prog = h('div', { class: 'prog gone' }, svg, h('div', { class: 'run' }))
      $progs.append(pin.prog)
    }
    S.pins.push(pin)
    renderPin(pin)
    savePins()
    return pin
  }

  // One notification per comment, changed in place as Claude works on it: waiting, coding
  // (with a timer), then done. It stays up until it's done; a question stays until dismissed.
  function notify(pin) {
    const s = pin.status
    let text
    let o
    pin.tm = null // the running timer, while Claude codes
    if (s === 'queued') {
      // The comment box showed where it goes. With the channel off you have to go there, so it's named.
      text = pin.channelOff
        ? h('span', {}, 'Sent to Claude in ', h('b', { text: pin.project }), '. Type "check nudge" in that session to pick it up.')
        : 'Passing this to Claude'
      o = { icon: 'wait', sticky: true }
    } else if (s === 'working') {
      pin.tm = h('span', { class: 'tm', text: elapsed(pin) })
      text = h('span', {}, 'Claude is working on it', pin.tm)
      o = { icon: 'busy', sticky: true }
    } else if (s === 'done') [text, o] = [pin.reply || pin.comment, { title: 'Done.', ms: 7000 }]
    else if (s === 'needs_input') {
      text = pin.reply || 'Check your Claude Code session.'
      o = { title: 'Claude asks:', warn: true, sticky: true }
      if (pin.focus) o.action = { icon: OPEN, label: `Answer in ${pin.host || 'Claude Code'}`, run: () => focusSession(pin) }
    }
    else if (s === 'failed') [text, o] = [pin.reply || pin.comment, { title: 'Could not do it.', error: true, ms: 9000 }]
    else if (s === 'lost') [text, o] = ['The Claude Code session ended before this comment was handled.', { error: true, ms: 6000 }]
    else return
    if (!(pin.note && pin.note.update(text, o))) pin.note = toast(text, o)
    // The check on the element is only a moment's sign; the notification stays to be read.
    if (s === 'done') leaveSoon(pin, CHECK_MS)
  }
  async function focusSession(pin) {
    const res = await send({ type: 'nudge:focus', port: pin.port })
    if (!res || !res.ok) toast(`Couldn't bring ${pin.host || 'the Claude Code session'} to the front.`, { error: true })
  }
  const CHECK_MS = 2000 // from done until the check goes: it pops in at 0.15s and settles by 0.55s
  function leaveSoon(pin, ms) {
    setTimeout(() => {
      if (S.card === pin) pin.leaveDue = true // you're reading it: it goes when you close it
      else leavePin(pin)
    }, ms)
  }
  function leavePin(pin) {
    if (!S.pins.includes(pin) || pin.node.classList.contains('leave')) return
    if (pin.node.hidden) return removePin(pin)
    pin.node.classList.remove('pop')
    pin.node.classList.add('leave')
    // Gone once it has shrunk away; the timer is a fallback for when the animation doesn't run.
    const done = () => S.pins.includes(pin) && removePin(pin)
    pin.node.addEventListener('animationend', e => e.animationName === 'pinleave' && done())
    setTimeout(done, 1200)
  }
  const elapsed = pin => {
    const sec = Math.max(0, Math.floor((Date.now() - (pin.since || Date.now())) / 1000))
    return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`
  }

  function removePin(pin) {
    release(pin.id)
    if (pin.note && BUSY.has(pin.status)) pin.note.dismiss()
    if (pin.prog) pin.prog.remove()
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
    const pin = S.card
    S.card = null
    $card.hidden = true
    // Its time ran out while you were reading: the check goes now.
    if (pin && pin.leaveDue) leavePin(pin)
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
      if (pin.tm) {
        const t = elapsed(pin)
        if (pin.tm.textContent !== t) pin.tm.textContent = t
      }
      if (pin.page) continue // a page comment only has its notification
      if ((!pin.el || !pin.el.isConnected) && requery) {
        try {
          pin.el = document.querySelector(pin.selector)
        } catch {
          pin.el = null
        }
      }
      const busy = BUSY.has(pin.status)
      const now = Date.now()
      const finishing = pin.fin > now // the done animation is playing
      if (!pin.el || !pin.el.isConnected) {
        pin.node.hidden = true
        pin.prog.classList.add('gone')
        continue
      }
      const r = pin.el.getBoundingClientRect()
      const off = r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth
      // While it's in progress the outline shows it; the bubble only comes back when it's done,
      // as the outline flares.
      pin.node.hidden = off || busy || (finishing && now < pin.fin - 450)
      pin.prog.classList.toggle('gone', off || !(busy || finishing))
      pin.prog.classList.toggle('finish', finishing)
      if ((busy || finishing) && !off) drawProg(pin, r)
      if (pin.node.hidden) continue
      pin.node.style.left = Math.max(2, Math.min(r.right - 11, innerWidth - 24)) + 'px'
      pin.node.style.top = Math.max(2, Math.min(r.top - 11, innerHeight - 24)) + 'px'
    }
  }

  function drawProg(pin, r) {
    const box = pin.prog
    place(box, r, pin.el)
    box.classList.toggle('working', pin.status === 'working')
    const w = r.width + OUTSET * 2
    const hh = r.height + OUTSET * 2
    if (w === pin.pw && hh === pin.ph) return
    pin.pw = w
    pin.ph = hh
    const rect = box.querySelector('rect')
    const rx = Math.max(0, parseFloat(box.style.borderTopLeftRadius) - 0.75)
    for (const [k, v] of [['x', 0.75], ['y', 0.75], ['width', Math.max(0, w - 1.5)], ['height', Math.max(0, hh - 1.5)], ['rx', rx]]) rect.setAttribute(k, v)
    box.style.setProperty('--d', Math.ceil(Math.hypot(w, hh)) + 'px') // the running light turns inside a square this wide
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
        const moved = status !== pin.status
        const was = pin.status
        pin.status = status
        pin.reply = reply
        if (status === 'working' && !pin.since) pin.since = Date.now()
        renderPin(pin)
        if (moved && !BUSY.has(status)) {
          pin.node.classList.add('pop')
          if (status === 'done' && BUSY.has(was)) pin.fin = Date.now() + 600
          if (status === 'done') pin.doneAt = Date.now()
        }
        if (S.card === pin) {
          closeCard()
          openCard(pin)
        }
        if (moved || status === 'needs_input') notify(pin)
        // Previewed style edits give way to the real code once Claude is done (after a
        // moment for hot reload); if it couldn't do it, the page goes back as it was.
        if (status === 'done') setTimeout(() => release(pin.id), 1500)
        else if (status === 'failed' || status === 'lost') release(pin.id, true)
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
        if (BUSY.has(pin.status)) notify(pin) // the page reloaded (often Claude's own change): keep showing progress
        else if (pin.status === 'done') {
          // Reloaded right after it finished: show the notification again (the check goes after a moment,
          // as it does without a reload); later, the check just pops up and goes.
          pin.node.classList.add('pop')
          if (Date.now() - (pin.doneAt || 0) < 10000) notify(pin)
          else leaveSoon(pin, CHECK_MS)
        }
      }
    } catch {}
  }

  // -------------------------------------------------------------- targets

  async function refreshTargets() {
    const res = await send({ type: 'nudge:targets' })
    if (!res || !res.ok) return
    // Sessions that receive comments right away first, then the newest.
    S.targets = (res.targets || []).sort((a, b) => (a.channel === false) - (b.channel === false) || (b.startedAt || 0) - (a.startedAt || 0))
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
    if (S.target && S.target.channel === false)
      toast(h('span', {}, h('b', { text: S.target.project }), ' connected without the channel flag. Comments wait until you type "check nudge" there.', keys), { ms: 6000 })
    else if (S.target)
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
      if (S.prefs.openBox && !S.selected.length) return // writing about the page: you can still use it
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
      place(box, el.getBoundingClientRect(), el)
      box.firstChild.textContent = String(i + 1)
      box.firstChild.hidden = live.length < 2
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
        if (S.pop) closePop()
        else if (!$menu.hidden) closeMenu()
        else if (S.picking && S.adding && S.selected.length) {
          stopPicking()
          openComposer()
        } else if (S.picking) stopPicking()
        else if (composing) closeComposer()
        else closeCard()
        return
      }
      if (composing) {
        // Enter in the comment sends it; Shift+Enter starts a new line. With the style controls open, Enter
        // is a new line and only Cmd/Ctrl+Enter sends, which works from anywhere in the box. Not while an
        // input method is still composing a character. (The shadow root is closed, so the event's path
        // stops at the host out here: ask the root what has focus.)
        const inText = root.activeElement === $ta
        const plain = inText && !e.shiftKey && !e.altKey && !panelEl()
        if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229 && (plain || e.metaKey || e.ctrlKey)) {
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

  chrome.storage.local.get({ [originKey]: '', [PREFS_KEY]: {} }, v => {
    S.settings = { cwd: v[originKey] || '' }
    S.prefs = { ...S.prefs, ...v[PREFS_KEY] }
    applyTheme()
  })
  chrome.storage.onChanged?.addListener((ch, area) => {
    if (area === 'local' && ch[PREFS_KEY]) {
      S.prefs = { openBox: true, light: false, ...ch[PREFS_KEY].newValue }
      applyTheme()
    }
  })
  function applyTheme() {
    $layer.classList.toggle('light', !!S.prefs.light)
  }

  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (!msg || typeof msg.type !== 'string') return
    if (msg.type === 'nudge:ping') reply({ pong: true })
    else if (msg.type === 'nudge:show') {
      show()
      reply({ ok: true })
    } else if (msg.type === 'nudge:toggle') {
      show()
      if (S.prefs.openBox) {
        // The shortcut opens the box, and closes it again.
        if (S.picking || !$composer.hidden) closeAll()
        else begin()
      } else if (S.picking) stopPicking()
      else if ($composer.hidden) startPicking()
      reply({ ok: true })
    }
  })
})()
