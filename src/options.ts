import { activeRules, matches, merge, parseSites, validate, withRules, type Settings, type Site } from './settings.js'
import { api, load, loadZones, save } from './store.js'

const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const main = document.querySelector('main')!
const master = get<HTMLButtonElement>('master')
const form = get<HTMLFormElement>('editor')
const domains = get<HTMLTextAreaElement>('sites')
const subdomains = get<HTMLInputElement>('subdomains')
const zone = get<HTMLSelectElement>('zone')
const group = get<HTMLInputElement>('group')
const search = get<HTMLInputElement>('search')
const file = get<HTMLInputElement>('file')
const review = document.querySelector('dialog')!
const status = get('status')
let saved: Settings
let zones: string[]
let editing: Site | string | undefined
let messageTimer: number

function report(message: string, error = false) {
  clearTimeout(messageTimer)
  status.textContent = message
  status.toggleAttribute('data-error', error)
  if (!error) messageTimer = window.setTimeout(() => { status.textContent = '' }, 5000)
}

function fail(error: unknown) {
  report(error instanceof Error ? error.message : 'Could not change the rules.', true)
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text: string, className = '') {
  const node = document.createElement(tag)
  node.className = className
  node.textContent = text
  return node
}

function action(text: string, label: string, run: () => void, className = 'link') {
  const button = element('button', text, className)
  button.setAttribute('aria-label', label)
  button.onclick = run
  return button
}

function updateTimes() {
  const now = new Date()
  const formatters = new Map<string, Intl.DateTimeFormat>()
  function time(timeZone: string) {
    if (!formatters.has(timeZone)) {
      formatters.set(timeZone, new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit' }))
    }
    return formatters.get(timeZone)!.format(now)
  }
  for (const clock of document.querySelectorAll('time')) clock.textContent = time(clock.dataset.zone!)
  const local = time(zone.value)
  const hour = Number(local.slice(0, 2))
  const minute = Number(local.slice(3))
  get('hour').setAttribute('transform', 'rotate(' + (hour * 30 + minute / 2) + ' 16 16)')
  get('minute').setAttribute('transform', 'rotate(' + minute * 6 + ' 16 16)')
  get('preview').textContent = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone.value, weekday: 'short', hour: '2-digit', minute: '2-digit', timeZoneName: 'shortOffset'
  }).format(now)
}

function edit(target?: Site | string) {
  editing = target
  const batch = typeof target === 'string'
  const rule = batch ? saved.rules.find(r => r.group === target) : target
  get('title').textContent = batch ? 'Set group time zone' : rule ? 'Edit site' : 'Add sites'
  get('cancel').hidden = !rule
  get('save').textContent = batch ? 'Apply to entire group' : rule ? 'Save changes' : 'Add rules'
  domains.hidden = domains.disabled = batch
  get('label').hidden = get('hint').hidden = subdomains.parentElement!.hidden = batch
  get('label').textContent = rule ? 'Domain' : 'Domains'
  domains.rows = rule ? 1 : 4
  domains.value = rule && !batch ? rule.pattern.slice(0, -2).replace('*.', '') : ''
  subdomains.checked = !!rule?.pattern.includes('*.')
  group.disabled = batch
  group.value = rule?.group ?? ''
  zone.value = rule?.zone ?? 'UTC'
  updateTimes()
  if (batch) zone.focus()
  else if (rule) domains.focus()
}

async function commit(next: Settings, reset = false) {
  if (main.inert) return
  main.inert = master.disabled = true
  try {
    const result = await save(api, zones, saved, next)
    saved = result.settings
    if (reset) {
      search.value = ''
      edit()
    }
    render()
    report(result.warning || 'Saved. Reload open pages to apply changes.', !!result.warning)
  } catch (error) {
    fail(error)
  } finally {
    main.inert = master.disabled = false
  }
}

function changeGroup(name: string) {
  const pausedGroups = saved.pausedGroups.includes(name)
    ? saved.pausedGroups.filter(g => g !== name) : [...saved.pausedGroups, name]
  void commit({ ...saved, pausedGroups })
}

function siteRow(rule: Site, active: boolean) {
  const row = element('div', '', 'row')
  const name = element('div', '', 'name')
  const scope = rule.pattern.slice(0, -2)
  name.append(element('strong', scope.replace(/^https:\/\//, '')),
    element('span', rule.zone.replaceAll('_', ' ') + (active ? '' : ' · Paused'), 'detail'))
  const clock = element('time', '')
  clock.dataset.zone = rule.zone
  const toggle = action('', 'Enable ' + scope, () => {
    void commit(withRules(saved, saved.rules.map(r => r === rule ? { ...r, enabled: !r.enabled } : r)))
  }, '')
  toggle.setAttribute('role', 'switch')
  toggle.setAttribute('aria-checked', String(rule.enabled))
  row.append(name, clock, toggle,
    action('Edit', 'Edit ' + scope, () => edit(rule)),
    action('Remove', 'Remove ' + scope, () => {
      if (confirm('Remove the rule for ' + scope + '?')) {
        void commit(withRules(saved, saved.rules.filter(r => r !== rule)), true)
      }
    }, 'link remove'))
  return row
}

function render() {
  master.textContent = saved.enabled ? 'Previews on' : 'Previews off'
  master.setAttribute('aria-checked', String(saved.enabled))
  const active = new Set(activeRules(saved))
  const groups = new Map<string, Site[]>()
  const list = get('list')
  list.replaceChildren()
  for (const rule of saved.rules) {
    if (!groups.has(rule.group)) groups.set(rule.group, [])
    groups.get(rule.group)!.push(rule)
  }
  get('groups').replaceChildren(...[...groups.keys()].filter(Boolean).map(name => new Option(name)))
  let count = 0
  for (const [name, rules] of groups) {
    const visible = rules.filter(rule => matches(rule, search.value))
    if (!visible.length) continue
    count += visible.length
    if (name) {
      const header = element('div', '', 'bar group')
      const verb = saved.pausedGroups.includes(name) ? 'Resume' : 'Pause'
      header.append(element('h3', name + ' · ' + rules.length),
        action('Set zone', 'Set time zone for ' + name, () => edit(name)),
        action(verb, verb + ' ' + name, () => changeGroup(name)))
      list.append(header)
    }
    for (const rule of visible) list.append(siteRow(rule, active.has(rule)))
  }
  get('count').textContent = search.value ? count + ' of ' + saved.rules.length : active.size + ' active'
  if (!count) {
    const empty = element('div', '', 'empty')
    empty.append(element('strong', saved.rules.length ? 'No matching rules' : 'No sites yet'),
      element('p', saved.rules.length ? 'Try another domain, group or time zone.' : 'Enter a domain to preview its local time here.'))
    list.append(empty)
  }
  updateTimes()
}

form.onsubmit = event => {
  event.preventDefault()
  try {
    const target = editing
    const changes = { group: group.value.trim(), zone: zone.value }
    let rules: Site[]
    if (typeof target === 'string') {
      rules = saved.rules.map(r => r.group === target ? { ...r, zone: zone.value } : r)
    } else {
      const patterns = parseSites(domains.value, subdomains.checked)
      if (target && patterns.length !== 1) throw new Error('Edit one domain at a time.')
      rules = target
        ? saved.rules.map(r => r.pattern === target.pattern ? { ...r, ...changes, pattern: patterns[0]! } : r)
        : [...saved.rules, ...patterns.map(pattern => ({ pattern, ...changes, enabled: true }))]
    }
    void commit(withRules(saved, rules), true)
  } catch (error) {
    fail(error)
  }
}

get('cancel').onclick = () => edit()
zone.onchange = updateTimes
search.oninput = render
master.onclick = () => commit({ ...saved, enabled: !saved.enabled })
get('export').onclick = () => {
  const link = document.createElement('a')
  link.download = 'timezonepinner.json'
  link.href = URL.createObjectURL(new Blob([JSON.stringify(saved, null, 2)], { type: 'application/json' }))
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
get('import').onclick = () => file.click()
get('dismiss').onclick = () => review.close()
file.onchange = async () => {
  const input = file.files?.[0]
  if (!input) return
  file.value = ''
  try {
    if (input.size > 2 ** 20) throw new Error('Select a JSON file up to 1 MiB.')
    const text = await input.text()
    if (main.inert) throw new Error('A save is in progress. Try importing again.')
    const incoming = validate(JSON.parse(text), zones)
    const next = merge(saved, incoming, zones)
    const active = new Set(activeRules(next).map(rule => rule.pattern))
    get('summary').textContent = (saved.rules.length
      ? 'Existing rules and switches stay in place. '
      : 'The file will set all switches. ') + 'Only active sites need access.'
    get('incoming').replaceChildren(...incoming.rules.map(r => element('li',
      r.pattern.slice(0, -2) + ' · ' + r.zone + (r.group ? ' · ' + r.group : '') + (active.has(r.pattern) ? '' : ' · Paused'))))
    get('confirm').onclick = () => {
      review.close()
      void commit(next, true)
    }
    review.showModal()
  } catch (error) {
    fail(error)
  }
}

async function init() {
  zones = await loadZones(zone)
  saved = await load(api, zones)
  edit()
  render()
  main.inert = master.disabled = false
  status.textContent = ''
  setInterval(updateTimes, 10000)
}

init().catch(fail)
