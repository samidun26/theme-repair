// Which shadcn/ui tokens are read against which, taken from the components in registry/new-york-v4/ui.

const TEXT = [
  ['foreground', 'background'], ['card-foreground', 'card'], ['popover-foreground', 'popover'],
  ['primary-foreground', 'primary'], ['secondary-foreground', 'secondary'], ['accent-foreground', 'accent'],
  ['muted-foreground', 'background'], ['muted-foreground', 'card'], ['muted-foreground', 'popover'], ['muted-foreground', 'muted'],
  ['destructive', 'background'], ['destructive', 'card'], ['destructive', 'popover'],
  ['destructive-foreground', 'destructive'],
  ['sidebar-foreground', 'sidebar'], ['sidebar-primary-foreground', 'sidebar-primary'], ['sidebar-accent-foreground', 'sidebar-accent'],
]
const LINKS = [['primary', 'background'], ['primary', 'card']]
const CONTROLS = [['input', 'background'], ['ring', 'background']]

/** 4.5 and 7 are WCAG 1.4.3 and 1.4.6 for normal-size text. 3 is 1.4.11 for control edges and focus rings. */
export function contracts(tokens, { level = 4.5, links = false, controls = false } = {}) {
  return [
    ...TEXT.map(p => [...p, level, 'text']),
    ...(links ? LINKS.map(p => [...p, level, 'link']) : []),
    ...(controls ? CONTROLS.map(p => [...p, 3, 'control']) : []),
  ].filter(([fg, bg]) => tokens[fg] && tokens[bg]).map(([fg, bg, need, kind]) => ({ fg, bg, need, kind }))
}

const SURFACES = new Set(['background', 'card', 'popover', 'sidebar'])
const TINTS = new Set(['secondary', 'muted', 'accent', 'sidebar-accent'])
const BRAND = new Set(['primary', 'sidebar-primary', 'destructive'])

/**
 * How much it costs to move a token: text is cheap, brand fills are dear, page surfaces dearest.
 * At 19 to 3, white text on a fill below about 3:1 turns dark instead of dragging the brand colour down.
 */
export const weightOf = name => (SURFACES.has(name) ? 61 : TINTS.has(name) ? 23 : BRAND.has(name) ? 19 : 3)

/** Only text may switch between light and dark. Flipping a surface would be a different theme. */
export const canFlip = name => !SURFACES.has(name) && !TINTS.has(name) && !BRAND.has(name)
