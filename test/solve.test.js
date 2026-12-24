import assert from 'node:assert/strict'
import test from 'node:test'
import { STOCK } from '../data/stock-themes.js'
import { atLogLum, contrast, formatColor, logLum, oklchToRgb, parseColor, rgbToOklch, toHex } from '../engine/color.js'
import { audit, repair } from '../engine/repair.js'
import { solveShifts } from '../engine/solve.js'
import { patchCss, printTheme, readTheme, tokensOf } from '../engine/theme-css.js'

function random(seed) {
  return () => { // mulberry32
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

test('known contrast values', () => {
  const c = (a, b) => contrast(parseColor(a).rgb, parseColor(b).rgb)
  assert.equal(c('#000', '#fff').toFixed(2), '21.00')
  assert.equal(c('#777', '#fff').toFixed(2), '4.48')
  assert.equal(c('#767676', '#fff').toFixed(2), '4.54')
})

test('oklch agrees with the CSS Color 4 sample values', () => {
  assert.equal(toHex(oklchToRgb({ L: 0.627955, C: 0.257683, h: 29.2339 })), '#ff0000')
  assert.equal(toHex(parseColor('oklch(0.556 0 0)').rgb), '#737373')
  assert.equal(toHex(parseColor('hsl(240 10% 3.9%)').rgb), toHex(parseColor('240 10% 3.9%').rgb))
  for (const hex of ['#1e40af', '#facc15', '#0a0a0a', '#e11d48']) assert.equal(toHex(oklchToRgb(rgbToOklch(parseColor(hex).rgb))), hex)
})

test('every notation survives a round trip', () => {
  const r = random(4)
  for (let i = 0; i < 2000; i++) {
    const hex = '#' + Math.floor(r() * 0xffffff).toString(16).padStart(6, '0'), { lch } = parseColor(hex)
    for (const f of ['hex', 'rgb']) assert.equal(toHex(parseColor(formatColor(lch, f)).rgb), hex)
    for (const f of ['oklch', 'hsl', 'hsl-bare']) assert.ok(Math.abs(logLum(parseColor(formatColor(lch, f)).rgb) - logLum(parseColor(hex).rgb)) < 0.03)
  }
})

test('atLogLum hits its target for any hue and chroma', () => {
  const r = random(9)
  for (let i = 0; i < 3000; i++) {
    const t = Math.log(0.05) + r() * Math.log(21), c = atLogLum(t, { C: r() * 0.35, h: r() * 360 })
    assert.ok(Math.abs(logLum(oklchToRgb(c)) - t) < 0.02, `${t} gave ${logLum(oklchToRgb(c))}`)
  }
})

test('impossible chains are reported, with the tokens that form them', () => {
  const nodes = [{ u: 0, weight: 3 }, { u: -1, weight: 5 }, { u: -2, weight: 7 }], n = Math.log(7)
  const r = solveShifts(nodes, [{ light: 0, dark: 1, need: n }, { light: 1, dark: 2, need: n }], { min: Math.log(0.05), max: Math.log(1.05) })
  assert.equal(r.ok, false)
  assert.deepEqual([...r.chain].sort(), [0, 1, 2])
})

const settings = [{}, { level: 7 }, { links: true }, { controls: true }, { level: 7, links: true, controls: true }]

test('every stock theme is repaired at every setting, or says why not', () => {
  for (const t of STOCK) for (const mode of ['light', 'dark']) for (const s of settings) {
    const r = repair(t[mode], s), stuck = new Set(r.conflicts.flatMap(c => c.pairs.map(p => p.fg + p.bg)))
    for (const p of r.pairs) assert.ok(p.fixed || stuck.has(p.fg + p.bg), `${t.name} ${mode} ${JSON.stringify(s)} ${p.fg}/${p.bg} ${p.after}`)
  }
})

test('a theme that already passes is returned untouched, and repairing twice changes nothing', () => {
  for (const t of STOCK) for (const mode of ['light', 'dark']) {
    const once = repair(t[mode])
    if (audit(t[mode]).every(p => p.pass)) assert.equal(once.moved.length, 0)
    assert.equal(repair(once.fixed).moved.length, 0)
  }
})

test('1,500 damaged themes: nothing fails silently, locked tokens never move', () => {
  const r = random(77), names = Object.keys(STOCK[0].light), formats = ['oklch', 'hsl', 'hex', 'rgb', 'hsl-bare']
  let solved = 0, impossible = 0
  for (let i = 0; i < 1500; i++) {
    const stock = STOCK[i % 24][i % 2 ? 'dark' : 'light'], noise = i % 5 === 0, tokens = {}
    for (const n of names) {
      const { lch } = parseColor(stock[n]), jitter = (r() - 0.5) * 0.3
      tokens[n] = formatColor(noise ? { L: r(), C: r() * 0.2, h: r() * 360 } : { ...lch, L: Math.min(1, Math.max(0, lch.L + jitter)) }, formats[i % 7 % 5])
    }
    const locks = names.filter(() => r() < 0.05), out = repair(tokens, { ...settings[(i >> 2) % settings.length], locks })
    for (const n of locks) assert.equal(out.fixed[n], tokens[n])
    const stuck = new Set(out.conflicts.flatMap(c => c.pairs.map(p => p.fg + p.bg)))
    for (const p of out.pairs) assert.ok(p.fixed || stuck.has(p.fg + p.bg), `#${i} ${p.fg}/${p.bg} ${p.after} need ${p.need}`)
    if (out.conflicts.length) impossible++
    else solved++
  }
  assert.ok(solved > 400 && impossible > 100, `${solved} solved, ${impossible} impossible`)
})

test('css is patched in place, comments and spacing kept', () => {
  const css = `@import "tailwindcss";\n@theme inline { --color-muted: var(--muted); }\n:root {\n  /* page; { */\n  --background: #fff;\n  --muted:   hsl(0 0% 96%) ;\n  --muted-foreground: #777; /* grey */\n  --card: var(--background);\n  --radius: 0.5rem\n}\n@media (prefers-color-scheme: dark) { :root { --background: #000 } }`
  const theme = readTheme(css), light = tokensOf(theme, 'light')
  assert.equal(light.card, '#fff')
  assert.equal(tokensOf(theme, 'dark').background, '#000')
  const { moved } = repair(light)
  assert.deepEqual(moved.map(m => m.name), ['muted-foreground'])
  const out = patchCss(css, theme, moved.map(m => ({ ...m, mode: 'light' })))
  assert.equal(out, css.replace('#777', moved[0].to))
  const again = readTheme(printTheme(STOCK[0].light, STOCK[0].dark))
  assert.deepEqual(tokensOf(again, 'light'), STOCK[0].light)
})

test('the headline on the page is true', async () => {
  const { readFileSync } = await import('node:fs')
  const failing = STOCK.filter(t => ['light', 'dark'].some(m => audit(t[m]).some(p => !p.pass))).length
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  assert.ok(html.includes(`<h1>${failing} of ${STOCK.length} stock shadcn themes fail contrast</h1>`), `${failing} of ${STOCK.length}`)
})
