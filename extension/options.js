// Nudge settings page. Settings live in chrome.storage.local under "nudge:prefs";
// open pages pick up a change right away.
const KEY = 'nudge:prefs'
const DEFAULTS = { openBox: true, light: false }
const $ = id => document.getElementById(id)

chrome.storage.local.get({ [KEY]: {} }, v => {
  const prefs = { ...DEFAULTS, ...v[KEY] }
  $('openBox').checked = prefs.openBox
  $('light').checked = prefs.light
  document.documentElement.classList.toggle('light', prefs.light)
})

function save(change, note) {
  chrome.storage.local.get({ [KEY]: {} }, v => {
    chrome.storage.local.set({ [KEY]: { ...DEFAULTS, ...v[KEY], ...change } }, () => { $('saved').textContent = note })
  })
}
$('openBox').addEventListener('change', e => save({ openBox: e.target.checked }, 'Saved. Pages with Nudge open use it from the next comment.'))
$('light').addEventListener('change', e => {
  document.documentElement.classList.toggle('light', e.target.checked)
  save({ light: e.target.checked }, 'Saved. Pages with Nudge open switch right away.')
})

chrome.commands.getAll(cmds => {
  const sc = (cmds.find(c => c.name === 'toggle') || {}).shortcut
  const p = $('shortcut')
  p.textContent = ''
  if (sc) p.append(Object.assign(document.createElement('kbd'), { textContent: sc }), ' opens and closes Nudge on the page.')
  else p.textContent = 'No shortcut set. Chrome skips it when another extension already uses Alt+C.'
})

$('keys').addEventListener('click', () => chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }))
