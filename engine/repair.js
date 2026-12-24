import { LOG_BLACK, LOG_WHITE, atLogLum, composite, contrast, formatColor, logLum, parseColor } from './color.js'
import { canFlip, contracts, weightOf } from './contracts.js'
import { solveShifts } from './solve.js'

/** Resolve a token map to colours. Translucent tokens are measured as they land on the page background. */
function resolve(tokens) {
  const out = {}
  for (const [name, text] of Object.entries(tokens)) {
    const c = parseColor(text)
    if (c) out[name] = c
  }
  const page = out.background?.rgb ?? [1, 1, 1]
  for (const c of Object.values(out)) c.shown = c.alpha < 1 ? composite(c.rgb, c.alpha, page) : c.rgb
  return out
}

export function audit(tokens, options) {
  const colors = resolve(tokens)
  return contracts(colors, options).map(p => {
    const ratio = contrast(colors[p.fg].shown, colors[p.bg].shown)
    return { ...p, ratio, pass: ratio >= p.need }
  })
}

/**
 * Repair one mode of a theme.
 * @param {Record<string,string>} tokens  name to CSS colour
 * @param {{level?:number, links?:boolean, controls?:boolean, locks?:Iterable<string>}} options
 */
export function repair(tokens, options = {}) {
  const locks = new Set(options.locks), colors = resolve(tokens), before = audit(tokens, options)
  const targets = {}, conflicts = []
  for (const ids of independentGroups(before, locks)) {
    if (ids.every(i => before[i].pass)) continue
    const result = solveAndRound(ids)
    if (result.targets) Object.assign(targets, result.targets)
    else conflicts.push({ chain: result.chain, pairs: ids.filter(i => !before[i].pass).map(i => before[i]) })
  }
  const fixed = write(tokens, colors, targets), after = audit(fixed, options)
  return {
    fixed,
    conflicts,
    pairs: before.map((p, i) => ({ ...p, after: after[i].ratio, fixed: after[i].pass })),
    moved: Object.keys(tokens).filter(k => fixed[k] !== tokens[k]).map(name => ({ name, from: tokens[name], to: fixed[name] })),
  }

  // Browsers round to 8 bits and we round what we write, so ask for a hair more until the written values pass.
  function solveAndRound(ids) {
    const pairs = ids.map(i => before[i])
    let chain = null
    for (const margin of [0.001, 0.002, 0.004, 0.007, 0.012, 0.02, 0.03]) {
      const r = solveGroup(colors, pairs, locks, margin)
      if (!r.ok) { chain ??= r.chain; break }
      const after = audit(write(tokens, colors, { ...targets, ...r.targets }), options)
      if (ids.every(i => after[i].pass)) return { targets: r.targets }
    }
    return { chain: chain ?? [...new Set(pairs.flatMap(p => [p.fg, p.bg]))] }
  }
}

/** Tokens that share no movable neighbour cannot affect each other, so each group is solved by itself. */
function independentGroups(pairs, locks) {
  const parent = {}
  const find = x => (parent[x] === undefined || parent[x] === x ? x : (parent[x] = find(parent[x])))
  for (const p of pairs) if (!locks.has(p.fg) && !locks.has(p.bg)) parent[find(p.fg)] = find(p.bg)
  const groups = new Map()
  pairs.forEach((p, i) => {
    const key = locks.has(p.fg) ? (locks.has(p.bg) ? `${p.fg}|${p.bg}` : find(p.bg)) : find(p.fg)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(i)
  })
  return groups.values()
}

function solveGroup(colors, pairs, locks, margin) {
  const names = [...new Set(pairs.flatMap(p => [p.fg, p.bg]))], index = Object.fromEntries(names.map((n, i) => [n, i]))
  const nodes = names.map(n => ({ u: logLum(colors[n].shown), weight: weightOf(n), locked: locks.has(n) }))
  const lighter = p => nodes[index[p.fg]].u > nodes[index[p.bg]].u

  // Text that fails may be cheaper to fix by switching it from light to dark. Try every combination.
  const flippable = [...new Set(pairs.filter(p => !p.pass && canFlip(p.fg) && !locks.has(p.fg)).map(p => p.fg))].slice(0, 7)
  let best = null, firstFailure = null
  for (let mask = 0; mask < 1 << flippable.length; mask++) {
    const flipped = new Set(flippable.filter((_, i) => mask & (1 << i)))
    const rules = pairs.map(p => {
      const up = lighter(p) !== flipped.has(p.fg)
      const [light, dark] = up ? [p.fg, p.bg] : [p.bg, p.fg]
      // A pair that passes by less than the margin is left where it is, not nudged for its own sake.
      const slack = p.pass && !flipped.has(p.fg) && margin < 0.003 ? Math.log(p.ratio / p.need) : Infinity
      return { light: index[light], dark: index[dark], need: Math.log(p.need) + Math.min(margin, slack) }
    })
    const r = solveShifts(nodes, rules, { min: LOG_BLACK, max: LOG_WHITE }, best ? best.cost - 1e-9 : Infinity)
    if (r.ok) best = r
    else firstFailure ??= r.chain
  }
  if (!best) return { ok: false, chain: [...new Set(firstFailure.map(i => names[i]))] }
  const targets = {}
  best.shift.forEach((d, i) => { if (d) targets[names[i]] = nodes[i].u + d })
  return { ok: true, targets }
}

function write(tokens, colors, targets) {
  const out = { ...tokens }
  const opaque = Object.keys(targets).filter(n => colors[n].alpha === 1)
  for (const n of opaque) out[n] = formatColor(atLogLum(targets[n], colors[n].lch), colors[n].format)
  const page = parseColor(out.background ?? '#fff').rgb
  for (const n of Object.keys(targets)) {
    const c = colors[n]
    if (c.alpha === 1) continue
    // Keep a translucent token translucent: raise or lower its opacity until it lands on the target.
    const at = a => logLum(composite(c.rgb, a, page)), up = at(1) > at(0)
    let lo = 0, hi = 1
    for (let i = 0; i < 20; i++) {
      const mid = (lo + hi) / 2
      if (at(mid) < targets[n] === up) lo = mid
      else hi = mid
    }
    const reached = up ? at(1) >= targets[n] : at(1) <= targets[n]
    out[n] = reached ? formatColor(c.lch, c.format, Math.min(1, Math.ceil(hi * 100) / 100)) : formatColor(atLogLum(targets[n], c.lch), c.format)
  }
  return out
}
