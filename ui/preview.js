// A small sprint screen built only from shadcn token pairs. data-p names the pair each text relies on.
const ISSUES = [
  ['WEB-412', 'Checkout drops the discount code', 'Done', 'done', 'primary-foreground/primary', 'Rina', '18 Dec'],
  ['WEB-418', 'Sticky header covers the filter bar', 'In progress', 'doing', 'secondary-foreground/secondary', 'Marco', '22 Dec'],
  ['WEB-421', 'Export keeps the wrong time zone', 'To do', 'todo', 'muted-foreground/muted', 'Aisha', '23 Dec'],
  ['WEB-425', 'Bulk edit loses the selection', 'To do', 'todo', 'muted-foreground/muted', 'Jonas', '29 Dec'],
]
const t = (pair, text, cls = '') => `<span class="${cls}" data-p="${pair}">${text}</span>`

export const previewHtml = `<div class="app">
  <div class="side">
    <div class="team">${t('sidebar-primary-foreground/sidebar-primary', 'N', 'logo')}<b data-p="sidebar-foreground/sidebar">Northwind</b></div>
    <a class="on" data-p="sidebar-accent-foreground/sidebar-accent">Sprint</a><a data-p="sidebar-foreground/sidebar">Backlog</a><a data-p="sidebar-foreground/sidebar">Reports</a>
  </div>
  <div class="view">
    <div class="top"><div><h4 data-p="foreground/background">Sprint 24</h4>${t('muted-foreground/background', '15 to 29 December', 'mut')}</div>
      <div>${t('secondary-foreground/secondary', 'Share', 'btn s')} ${t('primary-foreground/primary', 'New issue', 'btn p')}</div></div>
    <div class="kpis">
      <div class="kpi">${t('muted-foreground/card', 'Done', 'mut')}<strong>18 of 26</strong><div class="bar2"><i></i></div></div>
      <div class="kpi">${t('muted-foreground/card', 'Blocked', 'mut')}<strong>3</strong>${t('destructive/card', '2 overdue', 'red')}</div>
      <div class="kpi">${t('muted-foreground/card', 'Days left', 'mut')}<strong>5</strong>${t('muted-foreground/card', 'On track', 'mut')}</div>
    </div>
    <div class="tabs">${t('foreground/background', 'All', 'on')}${t('muted-foreground/muted', 'Mine')}${t('muted-foreground/muted', 'Blocked')}</div>
    <table><thead><tr><th>${t('muted-foreground/card', 'Issue')}</th><th>${t('muted-foreground/card', 'Status')}</th><th class="who">${t('muted-foreground/card', 'Owner')}</th><th>${t('muted-foreground/card', 'Due')}</th></tr></thead>
    <tbody>${ISSUES.map(([key, title, status, cls, pair, who, due], i) => `<tr class="${i === 1 ? 'on' : ''}"><td>${title}<br>${i === 1 ? key : t('muted-foreground/card', key, 'mut')}</td><td>${t(pair, status, 'chip ' + cls)}</td><td class="who">${who}</td><td>${due}</td></tr>`).join('')}</tbody></table>
  </div>
</div>`

/** Paint one layer with a token map, and outline the text whose pair is in `failing`. */
export function paint(layer, tokens, failing = new Set()) {
  if (!layer.firstElementChild) layer.innerHTML = previewHtml
  const app = layer.firstElementChild
  for (const [name, value] of Object.entries(tokens)) app.style.setProperty(`--${name}`, value)
  for (const el of app.querySelectorAll('[data-p]')) el.classList.toggle('fail', failing.has(el.dataset.p))
}
