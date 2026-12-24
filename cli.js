#!/usr/bin/env node
// theme-repair <globals.css> [--fix] [--aaa] [--links] [--controls] [--lock=primary,ring]
// Exits 1 when a pair fails, so it can guard a pull request.
import { readFileSync, writeFileSync } from 'node:fs'
import { repair } from './engine/repair.js'
import { patchCss, readTheme, tokensOf } from './engine/theme-css.js'

const args = process.argv.slice(2), has = f => args.includes(`--${f}`), file = args.find(a => !a.startsWith('--'))
if (!file) {
  console.error('Usage: theme-repair <globals.css> [--fix] [--aaa] [--links] [--controls] [--lock=token,token]')
  process.exit(2)
}
const css = readFileSync(file, 'utf8'), theme = readTheme(css)
const locks = (args.find(a => a.startsWith('--lock=')) ?? '').slice(7).split(',').filter(Boolean)
const options = { level: has('aaa') ? 7 : 4.5, links: has('links'), controls: has('controls'), locks }
const ratio = r => (Math.floor(r * 100) / 100).toFixed(2)
const changes = []
const lineOf = (mode, name) => {
  const d = theme[mode][name] ?? theme.light[name]
  return d ? css.slice(0, d.start).split('\n').length : 1
}
let failing = 0, stuck = 0, checked = 0

for (const mode of ['light', 'dark']) {
  if (!Object.keys(theme[mode]).length) continue
  const r = repair(tokensOf(theme, mode), options)
  checked += r.pairs.length
  for (const p of r.pairs.filter(p => !p.pass)) {
    failing++
    if (!p.fixed) stuck++
    console.log(`${mode.padEnd(6)}${p.fg} on ${p.bg}  ${ratio(p.ratio)}:1, needs ${p.need}:1  ${p.fixed ? `fix gives ${ratio(p.after)}:1` : 'no fix with these locks'}`)
  }
  for (const m of r.moved) changes.push({ mode, ...m })
  // On GitHub, mark the line in the pull request. Under --fix the file is being rewritten, so there is nothing to mark.
  if (process.env.GITHUB_ACTIONS && !has('fix')) {
    for (const p of r.pairs.filter(p => !p.pass)) {
      const own = r.moved.filter(m => m.name === p.fg || m.name === p.bg), at = own[0]?.name ?? p.fg
      const advice = p.fixed ? own.map(m => `Set --${m.name} to ${m.to}`).join('. ') : 'No fix with these locks'
      console.log(`::error file=${file},line=${lineOf(mode, at)},title=Contrast ${ratio(p.ratio)} to 1 in ${mode} mode::${p.fg} on ${p.bg} needs ${p.need}. ${advice}.`)
    }
  }
}
if (!checked) {
  console.error(`No shadcn colour tokens found in ${file}. Expected --background, --foreground and so on inside :root or .dark.`)
  process.exit(2)
}
console.log(failing ? `\n${failing} of ${checked} pairs fail.` : `All ${checked} pairs pass.`)
for (const c of changes) console.log(`  ${c.mode.padEnd(6)}--${c.name}: ${c.from}  ->  ${c.to}`)
if (has('fix') && changes.length) {
  writeFileSync(file, patchCss(css, theme, changes))
  console.log(`\nWrote ${changes.length} changes to ${file}.`)
}
process.exit(has('fix') ? (stuck ? 1 : 0) : failing ? 1 : 0)
