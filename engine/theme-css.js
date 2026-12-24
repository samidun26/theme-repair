// Read custom properties out of a globals.css and write changed values back without touching anything else.

const DARK = /\.dark\b|\[data-(theme|mode)=["']?dark|prefers-color-scheme:\s*dark/
const LIGHT = /:root|:host|\bhtml\b|\.light\b|\[data-(theme|mode)=["']?light/

/** @returns {{light:Record<string,Decl>, dark:Record<string,Decl>}} where Decl is {value, start, end} */
export function readTheme(css) {
  const found = { light: {}, dark: {} }, stack = []
  let start = 0
  const declare = end => {
    const text = css.slice(start, end)
    const m = blank(text).match(/^\s*--([\w-]+)\s*:\s*/)
    if (!m || !stack.length) return
    const context = stack.join(' ')
    const mode = DARK.test(context) ? 'dark' : LIGHT.test(context) && !/@theme/.test(context) ? 'light' : null
    if (!mode) return
    const value = text.slice(m[0].length).trimEnd(), from = start + m[0].length
    found[mode][m[1]] = { value: blank(value).trim(), start: from, end: from + value.length }
  }
  for (let i = 0; i < css.length; i++) {
    const c = css[i]
    if (c === '/' && css[i + 1] === '*') i = Math.max(i, css.indexOf('*/', i + 2) < 0 ? css.length : css.indexOf('*/', i + 2) + 1)
    else if (c === '"' || c === "'") { const e = css.indexOf(c, i + 1); if (e > 0) i = e }
    else if (c === '{') { stack.push(blank(css.slice(start, i)).trim()); start = i + 1 }
    else if (c === ';') { declare(i); start = i + 1 }
    else if (c === '}') { declare(i); stack.pop(); start = i + 1 }
  }
  return found
}

/** Replace comments with spaces so offsets stay true. */
const blank = s => s.replace(/\/\*[\s\S]*?\*\//g, c => ' '.repeat(c.length))

/** Flatten to name/value, following var(--other) references. Dark inherits whatever it does not override. */
export function tokensOf(theme, mode) {
  const decls = mode === 'dark' ? { ...theme.light, ...theme.dark } : theme.light
  const follow = (value, depth = 0) => {
    const ref = value.match(/^var\(\s*--([\w-]+)\s*\)$/)
    return ref && decls[ref[1]] && depth < 8 ? follow(decls[ref[1]].value, depth + 1) : value
  }
  return Object.fromEntries(Object.entries(decls).map(([k, d]) => [k, follow(d.value)]))
}

/** @param {{mode:'light'|'dark', name:string, to:string}[]} changes */
export function patchCss(css, theme, changes) {
  const edits = [], inherited = []
  for (const c of changes) {
    const d = theme[c.mode][c.name]
    if (d) edits.push({ ...d, to: c.to })
    else inherited.push(c)
  }
  let out = css
  for (const e of edits.sort((a, b) => b.start - a.start)) out = out.slice(0, e.start) + e.to + out.slice(e.end)
  if (inherited.length) out += `\n\n.dark {\n${inherited.map(c => `  --${c.name}: ${c.to};`).join('\n')}\n}\n`
  return out
}

export const printTheme = (light, dark) => {
  const block = (sel, t) => `${sel} {\n${Object.entries(t).map(([k, v]) => `  --${k}: ${v};`).join('\n')}\n}`
  return `${block(':root', light)}\n\n${block('.dark', dark)}\n`
}
