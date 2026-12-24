// Colour parsing, conversion and WCAG 2 contrast. No DOM, no dependencies.

const clamp01 = x => Math.min(1, Math.max(0, x))
const toLinear = v => (Math.abs(v) <= 0.04045 ? v / 12.92 : Math.sign(v) * ((Math.abs(v) + 0.055) / 1.055) ** 2.4)
const toGamma = v => (Math.abs(v) <= 0.0031308 ? v * 12.92 : Math.sign(v) * (1.055 * Math.abs(v) ** (1 / 2.4) - 0.055))

/** OKLCH to gamma-encoded sRGB. Channels fall outside 0..1 when the colour is out of gamut. */
export function oklchToRgb({ L, C, h }) {
  const a = C * Math.cos((h * Math.PI) / 180), b = C * Math.sin((h * Math.PI) / 180)
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map(toGamma)
}

export function rgbToOklch(rgb) {
  const [r, g, b] = rgb.map(toLinear)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  const C = Math.hypot(A, B)
  return { L, C: C < 1e-4 ? 0 : C, h: C < 1e-4 ? 0 : ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360 }
}

const hslToRgb = (h, s, l) => [0, 8, 4].map(n => {
  const k = (n + h / 30) % 12
  return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))
})

function rgbToHsl([r, g, b]) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2
  if (d < 1e-9) return [0, 0, l]
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, d / (1 - Math.abs(2 * l - 1)), l]
}

const num = (s, percentOf = 1) => (s === 'none' ? 0 : s.endsWith('%') ? (parseFloat(s) / 100) * percentOf : parseFloat(s))

/**
 * Parse oklch(), hsl(), rgb(), hex, white/black and the bare "240 10% 4%" triplets of older shadcn themes.
 * Returns null for anything else, so callers can skip tokens such as --radius.
 */
export function parseColor(text) {
  const src = text.trim().toLowerCase()
  const named = { white: '#ffffff', black: '#000000' }[src]
  if (named) return { ...parseColor(named), format: 'hex' }

  const hex = src.match(/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/)
  if (hex) {
    const full = hex[1].length < 6 ? [...hex[1]].map(c => c + c).join('') : hex[1]
    const [r, g, b, a = 255] = full.match(/../g).map(x => parseInt(x, 16))
    return build([r, g, b].map(v => v / 255), a / 255, 'hex')
  }
  const fn = src.match(/^(oklch|hsla?|rgba?)\((.+)\)$/)
  const bare = !fn && /^[\d.]+(deg)?\s+[\d.]+%\s+[\d.]+%$/.test(src)
  if (!fn && !bare) return null
  const parts = (fn ? fn[2] : src).split(/[\s,/]+/).filter(Boolean)
  if (parts.length < 3 || parts.length > 4 || parts.some(p => p !== 'none' && !/^[-+]?[\d.]+(e-?\d+)?(%|deg)?$/.test(p))) return null
  const alpha = parts[3] ? clamp01(num(parts[3])) : 1
  const kind = bare ? 'hsl-bare' : fn[1].replace(/a$/, '')
  if (kind === 'oklch') {
    const lch = { L: clamp01(num(parts[0])), C: Math.max(0, num(parts[1], 0.4)), h: num(parts[2]) }
    return { lch, rgb: oklchToRgb(lch), alpha, format: 'oklch' }
  }
  if (kind === 'rgb') return build(parts.slice(0, 3).map(p => num(p, 255) / 255), alpha, 'rgb')
  return build(hslToRgb(((num(parts[0]) % 360) + 360) % 360, num(parts[1]), num(parts[2])), alpha, kind)
}

const build = (rgb, alpha, format) => ({ lch: rgbToOklch(rgb), rgb, alpha, format })

/** What an sRGB screen shows: clip, then round to 8 bits per channel. */
export const to8bit = rgb => rgb.map(v => Math.round(clamp01(v) * 255))
export const toHex = rgb => '#' + to8bit(rgb).map(v => v.toString(16).padStart(2, '0')).join('')
export const composite = (top, alpha, under) => top.map((v, i) => clamp01(v) * alpha + clamp01(under[i]) * (1 - alpha))

export function luminance(rgb) {
  const [r, g, b] = to8bit(rgb).map(v => toLinear(v / 255))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** WCAG contrast is (Ya + .05) / (Yb + .05), so on this scale it is plain subtraction. */
export const LOG_BLACK = Math.log(0.05)
export const LOG_WHITE = Math.log(1.05)
export const logLum = rgb => Math.log(luminance(rgb) + 0.05)
export const contrast = (a, b) => Math.exp(Math.abs(logLum(a) - logLum(b)))

const inGamut = rgb => rgb.every(v => v >= -1e-4 && v <= 1 + 1e-4)

function fitChroma(L, C, h) {
  if (inGamut(oklchToRgb({ L, C, h }))) return C
  let lo = 0, hi = C
  for (let i = 0; i < 22; i++) {
    const mid = (lo + hi) / 2
    if (inGamut(oklchToRgb({ L, C: mid, h }))) lo = mid
    else hi = mid
  }
  return lo
}

/** The colour with this hue, and as much of this chroma as sRGB allows, whose log luminance is `target`. */
export function atLogLum(target, { C, h }) {
  const exact = L => {
    const [r, g, b] = oklchToRgb({ L, C: fitChroma(L, C, h), h }).map(v => toLinear(clamp01(v)))
    return Math.log(0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05)
  }
  let lo = 0, hi = 1
  for (let i = 0; i < 26; i++) {
    const mid = (lo + hi) / 2
    if (exact(mid) < target) lo = mid
    else hi = mid
  }
  const L = (lo + hi) / 2
  return { L, C: fitChroma(L, C, h), h }
}

const trim = (v, digits) => String(+v.toFixed(digits))

/** Write a colour in the notation the author used. */
export function formatColor(lch, format, alpha = 1) {
  const rgb = oklchToRgb(lch), a = alpha < 1 ? ` / ${trim(alpha * 100, 1)}%` : ''
  if (format === 'oklch') return `oklch(${trim(lch.L, 3)} ${trim(lch.C, 3)} ${trim(lch.h, 3)}${a})`
  if (format === 'rgb') return `rgb(${to8bit(rgb).join(' ')}${a})`
  if (format === 'hex') return toHex(rgb) + (alpha < 1 ? Math.round(alpha * 255).toString(16).padStart(2, '0') : '')
  const [h, s, l] = rgbToHsl(rgb.map(clamp01))
  const body = `${trim(h, 1)} ${trim(s * 100, 1)}% ${trim(l * 100, 1)}%`
  return format === 'hsl' ? `hsl(${body}${a})` : body
}
