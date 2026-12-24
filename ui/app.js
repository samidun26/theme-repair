import { STOCK } from '../data/stock-themes.js'
import { LOG_BLACK, LOG_WHITE, atLogLum, composite, formatColor, logLum, parseColor, toHex } from '../engine/color.js'
import { audit, repair } from '../engine/repair.js'
import { patchCss, printTheme, readTheme, tokensOf } from '../engine/theme-css.js'
import { paint } from './preview.js'

const $ = id => document.getElementById(id)
const MODES = ['light', 'dark']
const blankEdits = () => ({ light: { set: {}, locks: [] }, dark: { set: {}, locks: [] } })
let state = { theme: 'green', css: null, mode: 'light', level: 4.5, links: false, controls: false, edits: blankEdits() }
let undo = []
let dragging = null

// ---- derived data -------------------------------------------------------------------------------------

/** The theme being repaired: token maps for both modes, before any edits. */
let source
function loadSource() {
  if (state.css !== null) {
    const parsed = readTheme(state.css)
    source = { title: 'Your theme', parsed, light: tokensOf(parsed, 'light'), dark: tokensOf(parsed, 'dark') }
  } else source = STOCK.find(t => t.name === state.theme)
}
const options = () => ({ level: state.level, links: state.links, controls: state.controls })
function solve(mode) {
  const edits = state.edits[mode]
  return repair({ ...source[mode], ...edits.set }, { ...options(), locks: [...edits.locks, ...Object.keys(edits.set)] })
}
const shown = (tokens, name) => {
  const c = parseColor(tokens[name])
  return c.alpha < 1 ? composite(c.rgb, c.alpha, parseColor(tokens.background).rgb) : c.rgb
}
const place = u => ((u - LOG_BLACK) / (LOG_WHITE - LOG_BLACK)) * 100
const twoDigits = r => (Math.floor(r * 100 + 1e-6) / 100).toFixed(2)
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

// ---- edits --------------------------------------------------------------------------------------------

function remember() {
  undo.push(JSON.stringify(state))
  if (undo.length > 60) undo.shift()
}
function change(fn) {
  remember()
  fn()
  loadSource()
  render()
}
function setToken(name, u) {
  const { lch, format } = parseColor(source[state.mode][name])
  state.edits[state.mode].set[name] = formatColor(atLogLum(Math.min(LOG_WHITE, Math.max(LOG_BLACK, u)), lch), format)
}
function toggleLock(name) {
  change(() => {
    const e = state.edits[state.mode]
    if (name in e.set) delete e.set[name]
    else e.locks = e.locks.includes(name) ? e.locks.filter(n => n !== name) : [...e.locks, name]
  })
}
const isLocked = name => name in state.edits[state.mode].set || state.edits[state.mode].locks.includes(name)

// ---- ladder -------------------------------------------------------------------------------------------

const scale = Array.from({ length: 25 }, (_, i) => toHex(Array(3).fill(greyAt(i / 24))))
function greyAt(f) {
  const Y = Math.exp(LOG_BLACK + f * (LOG_WHITE - LOG_BLACK)) - 0.05
  return Y <= 0.0031308 ? Y * 12.92 : 1.055 * Y ** (1 / 2.4) - 0.055
}
const scaleCss = `linear-gradient(90deg, ${scale[0]} 18px, ${scale.slice(1, -1).map((c, i) => `${c} calc(18px + (100% - 36px) * ${((i + 1) / 24).toFixed(4)})`).join(', ')}, ${scale[24]} calc(100% - 18px))`
const lockIcon = '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M4 7V5a4 4 0 0 1 8 0v2h1v8H3V7zm2 0h4V5a2 2 0 0 0-4 0z"/></svg>'

let order = []
function drawLadder(original, result) {
  const key = p => `${p.fg}/${p.bg}`
  const first = Object.fromEntries(original.map(p => [key(p), p]))
  const now = Object.fromEntries(result.pairs.map(p => [key(p), p]))
  const list = $('ladder')
  const wanted = [...original].sort((a, b) => a.pass - b.pass || (a.pass ? 0 : a.ratio - b.ratio)).map(key)
  const same = wanted.length === order.length && wanted.every(k => order.includes(k))
  if (!(dragging && same) && wanted.join() !== order.join()) {
    order = wanted
    const seen = new Set()
    const stop = name => (seen.has(name) ? 'tabindex="-1"' : (seen.add(name), ''))
    list.innerHTML = order.map(k => {
      const [fg, bg] = k.split('/')
      const a = stop(fg), b = stop(bg)
      return `<li data-k="${k}"><div class="pair"><button type="button" data-lock="${fg}" ${a}></button><span>on</span><button type="button" data-lock="${bg}" ${b}></button></div>
        <div class="track" style="background:${scaleCss}"><div class="scale"><div class="bar"></div><div class="need"></div><div class="ghost"></div><div class="ghost surface"></div>
        <button type="button" role="slider" aria-valuemin="0" aria-valuemax="100" class="dot surface" data-token="${bg}" ${b}></button><button type="button" role="slider" aria-valuemin="0" aria-valuemax="100" class="dot" data-token="${fg}" ${a}></button></div></div>
        <div class="ratio"></div></li>`
    }).join('')
  }
  const from = source[state.mode], to = result.fixed
  for (const li of list.children) {
    const p = first[li.dataset.k], q = now[li.dataset.k]
    const at = (tokens, n) => place(logLum(shown(tokens, n)))
    const f = at(to, p.fg), b = at(to, p.bg), needed = (Math.log(p.need) / (LOG_WHITE - LOG_BLACK)) * 100
    const [bar, need, ghostF, ghostB, dotB, dotF] = li.querySelector('.scale').children
    bar.style.left = `${Math.min(f, b)}%`
    bar.style.right = `${100 - Math.max(f, b)}%`
    const tick = b + (f >= b ? needed : -needed)
    need.style.left = `${tick}%`
    need.hidden = tick < -0.5 || tick > 100.5
    for (const [ghost, name, x] of [[ghostF, p.fg, f], [ghostB, p.bg, b]]) {
      const start = at(from, name)
      ghost.style.left = `${start}%`
      ghost.hidden = Math.abs(start - x) < 0.35
    }
    for (const [dot, name, x] of [[dotB, p.bg, b], [dotF, p.fg, f]]) {
      dot.style.left = `${x}%`
      dot.style.setProperty('--c', toHex(shown(to, name)))
      dot.setAttribute('aria-label', `${name} brightness`)
      dot.setAttribute('aria-valuenow', Math.round(x))
      dot.setAttribute('aria-valuetext', `${to[name]}, ${twoDigits(q.after)} to 1 on this pair`)
    }
    for (const btn of li.querySelectorAll('[data-lock]')) {
      const locked = isLocked(btn.dataset.lock)
      btn.innerHTML = btn.dataset.lock + (locked ? lockIcon : '')
      btn.setAttribute('aria-pressed', locked)
      btn.setAttribute('aria-label', `Lock ${btn.dataset.lock}`)
    }
    const old = twoDigits(p.ratio), fresh = twoDigits(q.after)
    li.querySelector('.ratio').innerHTML = (p.pass ? '' : `<del>${old}</del>`) + (q.fixed ? fresh : `<span class="bad">${p.pass || old !== fresh ? fresh + ' ' : ''}fails</span>`)
  }
}

const uAt = (track, x) => {
  const r = track.getBoundingClientRect()
  return LOG_BLACK + ((x - r.left) / r.width) * (LOG_WHITE - LOG_BLACK)
}
let frame = 0
const ladder = $('ladder')
ladder.addEventListener('pointerdown', e => {
  const dot = e.target.closest('.dot')
  if (!dot || e.button) return
  dragging = { name: dot.dataset.token, scale: dot.parentElement, startX: e.clientX, moved: false }
  dot.setPointerCapture(e.pointerId)
})
ladder.addEventListener('pointermove', e => {
  if (!dragging || (!dragging.moved && Math.abs(e.clientX - dragging.startX) < 3)) return
  if (!dragging.moved) { remember(); dragging.moved = true; ladder.classList.add('live') }
  setToken(dragging.name, uAt(dragging.scale, e.clientX))
  frame ||= requestAnimationFrame(() => { frame = 0; render() })
})
function endDrag() {
  if (!dragging) return
  dragging = null
  ladder.classList.remove('live')
  render()
}
ladder.addEventListener('pointerup', endDrag)
ladder.addEventListener('pointercancel', endDrag)
ladder.addEventListener('keydown', e => {
  const dot = e.target.closest('.dot')
  const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 8, PageDown: -8 }[e.key]
  if (!dot || !step) return
  e.preventDefault()
  const name = dot.dataset.token, u = logLum(shown(current.fixed, name))
  change(() => setToken(name, u + step * 0.03))
})
ladder.addEventListener('click', e => {
  const b = e.target.closest('[data-lock]')
  if (b) toggleLock(b.dataset.lock)
})

// ---- the rest of the page -----------------------------------------------------------------------------

function drawThemes() {
  const button = (name, title, chip, note) =>
    `<button type="button" data-theme-name="${name}" aria-pressed="${state.css === null && state.theme === name}"><i style="background:${chip}"></i><span>${title}</span><small>${note}</small></button>`
  $('themes').innerHTML = `<button type="button" class="paste" id="paste-open" aria-pressed="${state.css !== null}">${state.css === null ? 'Paste yours' : 'Your theme'}</button>` + STOCK.map(t => {
    const n = MODES.map(m => audit(t[m], options()).filter(p => !p.pass).length), total = n[0] + n[1]
    return button(t.name, t.title, t.light['sidebar-primary'], total ? `${total} fail` : 'passes')
  }).join('')
}

let current
let results
function render() {
  results = Object.fromEntries(MODES.map(m => [m, solve(m)]))
  current = results[state.mode]
  const original = audit(source[state.mode], options()), failing = original.filter(p => !p.pass), stuck = current.pairs.filter(p => !p.fixed)
  const edited = Object.keys(state.edits[state.mode].set).length

  $('verdict').textContent = `${source.title}, ${state.mode}: ` + (
    stuck.length ? `${plural(stuck.length, 'pair')} can’t pass with your locks`
      : failing.length ? `${failing.length} of ${original.length} pairs fail, ${plural(current.moved.length + edited, 'colour')} fix${current.moved.length + edited === 1 ? 'es' : ''} ${failing.length === 1 ? 'it' : 'them'}`
        : `all ${original.length} pairs pass`)
  const c = current.conflicts[0]
  $('conflict').hidden = !c
  if (c) {
    const held = c.chain.filter(isLocked), and = l => l.join(', ').replace(/, ([^,]*)$/, ' and $1')
    $('conflict').textContent = held.length === c.chain.length
      ? `${and(held)} are locked too close together. Unlock one or lower the target.`
      : `${and(c.chain)} need more room than there is between black and white. ` + (held.length ? `Unlock ${held.length > 1 ? 'one of ' : ''}${and(held)}, or lower the target.` : 'Lower the target or uncheck a rule.')
  }
  drawLadder(original, current)
  paint($('before'), source[state.mode], new Set(failing.map(p => `${p.fg}/${p.bg}`)))
  paint($('after'), current.fixed)
  drawChanges()

  $(`mode-${state.mode}`).checked = true
  $(state.level === 7 ? 'level-aaa' : 'level-aa').checked = true
  $('links').checked = state.links
  $('controls').checked = state.controls
  $('undo').disabled = !undo.length
  $('reset').disabled = MODES.every(m => !Object.keys(state.edits[m].set).length && !state.edits[m].locks.length)
}

function allChanges() {
  return MODES.flatMap(mode => {
    if (state.css !== null && !Object.keys(source.parsed[mode]).length) return []
    const to = results[mode].fixed
    return Object.keys(to).filter(n => to[n] !== source[mode][n]).map(name => ({ mode, name, from: source[mode][name], to: to[name] }))
  })
}
function drawChanges() {
  const list = allChanges()
  $('changes-title').textContent = list.length ? `${plural(list.length, 'line')} to change, light and dark together` : 'Nothing to change'
  $('copy-changes').disabled = !list.length
  $('changes').replaceChildren(...list.map(c => {
    const li = document.createElement('li')
    li.innerHTML = '<i><span></span><span></span></i><code></code><code class="old"></code><code></code>'
    const [a, b] = li.querySelectorAll('i span'), [name, old, now] = li.querySelectorAll('code')
    a.style.background = toHex(shown(source[c.mode], c.name))
    b.style.background = toHex(shown(results[c.mode].fixed, c.name))
    name.textContent = `${c.mode === 'dark' ? '.dark' : ':root'} --${c.name}`
    old.textContent = c.from
    now.textContent = c.to
    return li
  }))
}

async function copy(button, text) {
  const label = button.dataset.label ??= button.textContent
  try {
    await navigator.clipboard.writeText(text)
    button.textContent = 'Copied'
  } catch {
    button.textContent = 'Copy was blocked'
  }
  setTimeout(() => { button.textContent = label }, 1600)
}
$('copy-changes').addEventListener('click', e => {
  const list = allChanges()
  copy(e.currentTarget, MODES.map(m => list.filter(c => c.mode === m)).filter(l => l.length)
    .map(l => `${l[0].mode === 'dark' ? '.dark' : ':root'} {\n${l.map(c => `  --${c.name}: ${c.to};`).join('\n')}\n}`).join('\n\n') + '\n')
})
$('copy-file').addEventListener('click', e => copy(e.currentTarget,
  state.css !== null ? patchCss(state.css, source.parsed, allChanges()) : printTheme(results.light.fixed, results.dark.fixed)))

$('themes').addEventListener('click', e => {
  const b = e.target.closest('button')
  if (!b) return
  if (b.id === 'paste-open') {
    $('paste').hidden = false
    $('css').focus()
    return
  }
  const left = document.querySelector('.themes').scrollLeft
  change(() => { state.css = null; state.theme = b.dataset.themeName; state.edits = blankEdits() })
  $('paste').hidden = true
  drawThemes()
  document.querySelector('.themes').scrollLeft = left
  document.querySelector(`[data-theme-name="${state.theme}"]`).focus({ preventScroll: true })
})
$('paste-close').addEventListener('click', () => { $('paste').hidden = true })
$('paste').addEventListener('submit', e => {
  e.preventDefault()
  const css = $('css').value, tokens = tokensOf(readTheme(css), 'light'), dark = tokensOf(readTheme(css), 'dark')
  const usable = MODES.filter(m => audit(m === 'light' ? tokens : dark, options()).length)
  $('paste-error').hidden = usable.length > 0
  if (!usable.length) {
    $('paste-error').textContent = 'No shadcn colours found. Include the :root block, with lines such as --background and --foreground.'
    return
  }
  change(() => { state.css = css; state.edits = blankEdits(); if (!usable.includes(state.mode)) state.mode = usable[0] })
  $('paste').hidden = true
  drawThemes()
})

for (const m of MODES) $(`mode-${m}`).addEventListener('change', () => change(() => { state.mode = m }))
$('level-aa').addEventListener('change', () => { change(() => { state.level = 4.5 }); drawThemes() })
$('level-aaa').addEventListener('change', () => { change(() => { state.level = 7 }); drawThemes() })
for (const id of ['links', 'controls']) $(id).addEventListener('change', e => { change(() => { state[id] = e.target.checked }); drawThemes() })
$('reset').addEventListener('click', () => change(() => { state.edits = blankEdits() }))
$('undo').addEventListener('click', () => {
  if (!undo.length) return
  state = JSON.parse(undo.pop())
  loadSource()
  drawThemes()
  render()
})

const stage = $('stage'), split = $('split')
const setSplit = v => { stage.style.setProperty('--split', `${v}%`); split.value = v }
split.addEventListener('input', () => setSplit(split.value))
const follow = e => { const r = stage.getBoundingClientRect(); setSplit(Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100))) }
stage.addEventListener('pointerdown', e => { stage.setPointerCapture(e.pointerId); follow(e) })
stage.addEventListener('pointermove', e => { if (stage.hasPointerCapture(e.pointerId)) follow(e) })

// ---- start --------------------------------------------------------------------------------------------

function start(saved) {
  if (saved?.state?.edits) state = saved.state
  if (saved?.draft) $('css').value = saved.draft
  loadSource()
  drawThemes()
  render()
  const strip = document.querySelector('.themes'), on = strip.querySelector('[aria-pressed="true"]')
  strip.scrollLeft = on.offsetLeft - (strip.clientWidth - on.offsetWidth) / 2
}
const hot = window.claude?.hot
hot?.snapshot?.(() => ({ state, draft: $('css').value }))
if (hot?.ready) hot.ready(start)
else start(hot?.data)
