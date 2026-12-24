// The smallest repair, solved exactly.
//
// Let u = ln(luminance + 0.05). WCAG contrast between two colours is exp(|u1 - u2|), so once we know which
// side of a pair is lighter, "at least 4.5:1" reads u_light - u_dark >= ln 4.5. That is a difference
// constraint. Minimising the weighted sum of |shift| under difference constraints is the dual of a
// minimum-cost circulation, so we cancel positive-gain cycles until none remain and read the shifts off
// the longest paths. Weights are integers, so this always stops, and at an optimum.
//
// A positive cycle made only of arcs that cannot saturate is a proof that no solution exists. Its nodes are
// the exact chain of tokens that cannot all be satisfied, which is what we show the person.

const EPS = 1e-9

/**
 * @param {{u:number, weight:number, locked?:boolean}[]} nodes
 * @param {{light:number, dark:number, need:number}[]} rules  need is ln(ratio)
 * @param {{min:number, max:number}} range
 * @param {number} giveUpAt  stop once the cost is certain to reach this; the circulation is a lower bound on it
 * @returns {{ok:true, shift:number[], cost:number} | {ok:false, chain:number[]|null}}  chain is null when it gave up
 */
export function solveShifts(nodes, rules, range, giveUpAt = Infinity) {
  const G = nodes.length
  const arcs = []
  const arc = (from, to, gain, cap) => arcs.push({ from, to, gain, cap, flow: 0 })
  nodes.forEach((n, i) => {
    const cap = n.locked ? Infinity : n.weight
    arc(G, i, 0, cap)
    arc(i, G, 0, cap)
    if (n.locked) return
    arc(G, i, range.min - n.u, Infinity)
    arc(i, G, n.u - range.max, Infinity)
  })
  for (const r of rules) arc(r.dark, r.light, r.need - (nodes[r.light].u - nodes[r.dark].u), Infinity)

  // Feasibility first: on an impossible system the circulation is unbounded and cancelling would never stop.
  const { cycle: proof } = longestPaths(arcs.filter(a => a.cap === Infinity), G + 1, G)
  if (proof) return { ok: false, chain: proof.map(s => s.arc.from).filter(i => i !== G) }

  for (let atLeast = 0; ;) {
    const { dist, cycle } = longestPaths(arcs, G + 1, G)
    if (!cycle) {
      const shift = dist.slice(0, G).map(d => (Math.abs(d) < 1e-7 ? 0 : d))
      return { ok: true, shift, cost: shift.reduce((sum, d, i) => sum + Math.abs(d) * nodes[i].weight, 0) }
    }
    const push = Math.min(...cycle.map(s => (s.back ? s.arc.flow : s.arc.cap - s.arc.flow)))
    for (const s of cycle) {
      s.arc.flow += s.back ? -push : push
      atLeast += (s.back ? -push : push) * s.arc.gain
    }
    if (atLeast >= giveUpAt) return { ok: false, chain: null }
  }
}

/** Bellman-Ford for longest paths over the residual graph. Returns the first positive cycle if there is one. */
function longestPaths(arcs, count, source) {
  const dist = Array(count).fill(-Infinity), via = Array(count).fill(null)
  dist[source] = 0
  for (;;) {
    let changed = false
    for (const a of arcs) {
      if (a.flow < a.cap && dist[a.from] + a.gain > dist[a.to] + EPS) {
        dist[a.to] = dist[a.from] + a.gain
        via[a.to] = { arc: a, back: false, prev: a.from }
        changed = true
      }
      if (a.flow > 0 && dist[a.to] - a.gain > dist[a.from] + EPS) {
        dist[a.from] = dist[a.to] - a.gain
        via[a.from] = { arc: a, back: true, prev: a.to }
        changed = true
      }
    }
    if (!changed) return { dist, cycle: null }
    const cycle = cycleIn(via)
    if (cycle) return { dist, cycle }
  }
}

/** A loop in the predecessor links is always a positive cycle. Looking every round finds it early. */
function cycleIn(via) {
  const seen = Array(via.length).fill(-1)
  for (let i = 0; i < via.length; i++) {
    let v = i
    while (via[v] && seen[v] < 0) { seen[v] = i; v = via[v].prev }
    if (!via[v] || seen[v] !== i) continue
    const cycle = []
    let w = v
    do { cycle.push(via[w]); w = via[w].prev } while (w !== v)
    return cycle.reverse()
  }
  return null
}
