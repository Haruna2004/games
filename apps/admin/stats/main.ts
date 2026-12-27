// The owner's stats page: a passcode, then the counts from /api/admin/stats. Not linked from anywhere, and never counted itself.
import '@kit/styles/fonts.css'
import '@kit/styles/base.css'
import '@kit/styles/controls.css'
import '@kit/ui/Sheet.css'
import './admin.css'
import { h } from '@kit/lib/dom'
import { MODES, PLATFORMS, country, num, time } from '@kit/shared/statLabels'
import { growth, niceMax, summarize, type Data, type MetricId, type Summary } from '../summary'

const app = document.getElementById('app')!
const RANGES = [
  { days: 1, label: 'Today' },
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
  { days: 0, label: 'All' },
]
let days = 7
let metric: MetricId = 'visits'
let data: Data | null = null
let problem = ''
let latest = 0 // only the newest request may draw

const post = (path: string, body?: unknown) => fetch(`/api/admin/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) })
const date = (day: number, weekday = false) => new Date(day * 86_400_000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC', ...(weekday && { weekday: 'short' }) })
const span = (from: number, to: number) => (from === to ? date(from, true) : `${date(from)} to ${date(to)}`)
const show = (id: MetricId, n: number) => (id === 'time' ? time(n) : num(n))

async function load() {
  const mine = ++latest
  app.classList.add('is-loading')
  try {
    const res = await fetch(`/api/admin/stats?days=${days}`)
    if (mine !== latest) return
    if (res.status === 401) return askPasscode()
    if (!res.ok) throw new Error(String(res.status))
    data = await res.json()
    problem = ''
  } catch {
    if (mine !== latest) return
    problem = "Couldn't load the numbers."
  }
  app.classList.remove('is-loading')
  draw()
}

// ---------- passcode ----------

function askPasscode(message = '') {
  data = null
  app.className = 'gate'
  const input = h('input', { class: 'text-input', type: 'password', inputMode: 'numeric', autocomplete: 'current-password', id: 'passcode', required: true, maxLength: 64 })
  const note = h('p', { class: 'gate-note', role: 'alert' }, message)
  const go = h('button', { type: 'submit', class: 'btn is-primary is-wide' }, 'Open')
  app.replaceChildren(
    h('form', {
      class: 'panel linen-panel',
      onsubmit: async (e: Event) => {
        e.preventDefault()
        go.disabled = true
        note.textContent = ''
        const status = await post('login', { passcode: input.value.trim() }).then((r) => r.status, () => 0)
        if (status === 204) return void load()
        go.disabled = false
        input.select()
        note.textContent = status === 401 ? 'Wrong passcode.' : status === 429 ? 'Too many tries. Wait a minute. If it still says this, try again tomorrow.' : "Couldn't connect. Try again."
      },
    }, h('h1', {}, 'Stats'), h('label', { class: 'field' }, h('span', { class: 'section-title' }, 'Passcode'), input), note, go),
  )
  input.focus()
}

// ---------- the page ----------

function draw() {
  app.className = 'page'
  const s = data && summarize(data, days)
  const head = h('header', { class: 'top' },
    h('div', {}, h('h1', {}, 'Stats'), h('p', { class: 'dates' }, s ? span(s.from, s.to) : '')),
    h('button', { type: 'button', class: 'plain', onclick: async () => {
      await post('logout').catch(() => null)
      askPasscode()
    } }, 'Sign out'),
  )
  const range = h('div', { class: 'segmented', role: 'radiogroup', ariaLabel: 'Dates' }, ...RANGES.map((r) =>
    h('button', {
      type: 'button', role: 'radio', ariaChecked: String(r.days === days), class: `seg${r.days === days ? ' is-on' : ''}`,
      onclick: () => {
        days = r.days
        void load()
      },
    }, r.label)))
  const trouble = problem ? h('p', { class: 'panel linen-panel', role: 'alert' }, `${problem} `, h('button', { type: 'button', class: 'plain', onclick: load }, 'Try again')) : null
  app.replaceChildren(...[head, range, trouble, ...(s ? [tiles(s), chart(s), games(s), h('div', { class: 'pair' }, playing(s), audience(s)), footnote()] : [])].filter((e) => e !== null))
}

const panel = (title: string, ...children: (Node | null)[]) => h('section', { class: 'panel linen-panel', ariaLabel: title }, h('h2', {}, title), ...children)

function tiles(s: Summary) {
  return h('div', { class: 'tiles', role: 'radiogroup', ariaLabel: 'What the chart shows' }, ...s.metrics.map((m) => {
    const g = growth(m.total, m.before)
    return h('button', {
      type: 'button', role: 'radio', ariaChecked: String(m.id === metric), class: `tile${m.id === metric ? ' is-on' : ''}`,
      onclick: () => {
        metric = m.id
        draw()
        app.querySelector<HTMLElement>('.tile.is-on')?.focus()
      },
    }, h('span', { class: 'tile-label' }, m.label), h('strong', {}, show(m.id, m.total)), g && h('span', { class: `delta${g.up === null ? '' : g.up ? ' is-up' : ' is-down'}` }, g.text))
  }))
}

function chart(s: Summary) {
  const m = s.metrics.find((x) => x.id === metric)!
  if (m.series.length < 2) return null
  const unit = metric !== 'time' ? 1 : Math.max(...m.series.map((b) => b.n)) >= 7200 ? 3600 : 60
  const max = niceMax(Math.max(...m.series.map((b) => b.n)), unit)
  const tick = (n: number) => (metric === 'time' && unit === 3600 ? `${n / 3600}h` : show(metric, n))
  const weekly = m.series.some((b) => b.to > b.from)
  const idle = weekly ? 'By week' : 'By day'
  const readout = h('p', { class: 'readout' }, idle)
  const every = Math.ceil(m.series.length / 5) // dates that fit on a phone
  const last = m.series.length - 1
  const cols = m.series.map((b, i) => {
    const point = () => readout.replaceChildren(h('strong', {}, show(metric, b.n)), ` ${span(b.from, b.to)}`)
    const rest = () => (readout.textContent = idle)
    return h('button', { type: 'button', class: 'col', ariaLabel: `${span(b.from, b.to)}: ${show(metric, b.n)}`, onpointerenter: point, onfocus: point, onclick: point, onpointerleave: rest, onblur: rest },
      bar(b.n / max, 'height'), (last - i) % every === 0 ? h('span', { class: 'day' }, date(b.to)) : null)
  })
  return panel(m.label, readout,
    h('div', { class: 'plot' }, ...[1, 0.5, 0].map((k) => {
      const line = h('span', { class: 'grid' }, h('span', {}, tick(max * k)))
      line.style.bottom = `${k * 100}%`
      return line
    }), h('div', { class: 'cols' }, ...cols)),
    h('details', {}, h('summary', {}, 'See as a table'),
      h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, weekly ? 'Week' : 'Day'), h('th', {}, m.label))),
        h('tbody', {}, ...m.series.toReversed().map((b) => h('tr', {}, h('td', {}, span(b.from, b.to)), h('td', {}, show(metric, b.n))))))),
  )
}

function bar(share: number, side: 'width' | 'height') {
  const el = h('span', { class: 'bar' })
  el.style[side] = `${share * 100}%`
  return el
}

function games(s: Summary) {
  const most = Math.max(1, ...s.games.map((g) => g.played))
  return panel('Games', h('table', { class: 'games' },
    h('thead', {}, h('tr', {}, ...['Game', 'Opened', 'Played', 'Finished', 'Time'].map((t) => h('th', {}, t)))),
    h('tbody', {}, ...s.games.map((g) => h('tr', {},
      h('td', {}, g.name, h('span', { class: 'track' }, bar(g.played / most, 'width'))),
      h('td', {}, num(g.opened)), h('td', {}, h('strong', {}, num(g.played))),
      h('td', {}, g.finished === null ? '–' : `${Math.round(g.finished * 100)}%`), h('td', {}, time(g.time)))))))
}

const rows = (list: [label: string, n: number][]) => h('dl', {}, ...list.map(([label, n]) => h('div', {}, h('dt', {}, label), h('dd', {}, num(n)))))
/** Parts of a whole, each with its share. */
function shares(title: string, list: { key: string; n: number }[], name: (key: string) => string) {
  const all = list.reduce((t, x) => t + x.n, 0)
  return h('div', { class: 'shares' }, h('h3', {}, title), ...(all ? list.map((x) =>
    h('div', { class: 'share' }, h('span', {}, name(x.key)), h('span', {}, `${num(x.n)} · ${Math.round((x.n / all) * 100)}%`), h('span', { class: 'track' }, bar(x.n / all, 'width')))) : [h('p', { class: 'none' }, 'Nothing yet')]))
}
const capital = (t: string) => t[0].toUpperCase() + t.slice(1)

const playing = (s: Summary) => panel('Playing together', shares('How games are played', s.modes, (k) => capital(MODES[k] ?? k)),
  rows([['Groups started', s.groups], ['Looked for a stranger', s.seek], ['Found one', s.found], ['Rematches', s.rematches]]))
const audience = (s: Summary) => panel('Audience', shares('Devices, by visits', s.platforms, (k) => PLATFORMS[k] ?? k), shares('Countries, by people', s.countries, country),
  rows([['Added to home screen', s.installs], ['Notes from players', s.notes]]))
const footnote = () => h('p', { class: 'foot' }, `Counting since ${date(data!.start)}. Days start at 1am in Lagos. Only people who tap or scroll are counted. New and returning people are counted once per browser every 3 days, so someone who keeps coming back adds to “Came back” again.`)

// ---------- start ----------

void load()
// fresh whenever it's looked at
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && data && void load())
