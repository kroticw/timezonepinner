import { conflict, currentRule, sitePattern } from './rules.js'
import { activeRules, withRules, type Settings, type Site } from './settings.js'
import { api, load, loadZones, save } from './store.js'

const editor = document.querySelector<HTMLFormElement>('#editor')!
const site = document.querySelector<HTMLElement>('#site')!
const zone = document.querySelector<HTMLSelectElement>('#zone')!
const children = document.querySelector<HTMLInputElement>('#subdomains')!
const submit = document.querySelector<HTMLButtonElement>('#save')!
const status = document.querySelector<HTMLElement>('#status')!
const preview = document.querySelector<HTMLElement>('#preview')!
const list = document.querySelector<HTMLUListElement>('#rules')!
let url = ''
let saved: Settings
let zones: string[]

function report(message: string, error = false) {
  status.textContent = message
  status.toggleAttribute('data-error', error)
}

function fail(error: unknown) {
  report(error instanceof Error ? error.message : 'Browser rejected the change.', true)
}

function showPreview() {
  preview.textContent = new Intl.DateTimeFormat(undefined, {
    timeZone: zone.value, month: 'short', day: 'numeric',
    hour: 'numeric', minute: '2-digit', timeZoneName: 'shortOffset'
  }).format()
}

async function commit(rules: Site[]) {
  editor.inert = list.inert = true
  try {
    const result = await save(api, zones, saved, withRules(saved, rules))
    saved = result.settings
    render()
    report(result.warning || 'Saved. Reload open pages to apply changes.', !!result.warning)
  } catch (error) {
    fail(error)
  } finally {
    editor.inert = list.inert = false
  }
}

function render() {
  const active = new Set(activeRules(saved))
  const current = currentRule(url, saved.rules)
  const exact = sitePattern(url, false)
  editor.hidden = !exact
  if (exact) {
    site.textContent = (current?.pattern ?? exact).slice(0, -2)
    children.checked = current?.pattern?.includes('*.') ?? false
    children.disabled = !!current || !sitePattern(url, true)
    submit.textContent = current ? 'Update rule' : 'Apply to site'
    zone.value = current?.zone ?? 'UTC'
    showPreview()
  }
  list.replaceChildren()
  for (const rule of saved.rules) {
    const pattern = rule.pattern
    const entry = document.createElement('li')
    const name = document.createElement('span')
    name.textContent = pattern.slice(0, -2)
    const detail = document.createElement('small')
    detail.textContent = rule.zone + (active.has(rule) ? '' : ' · Paused')
    name.append(detail)
    const button = document.createElement('button')
    button.textContent = 'Remove'
    button.setAttribute('aria-label', 'Remove ' + name.firstChild!.textContent)
    button.onclick = () => commit(saved.rules.filter(r => r !== rule))
    entry.append(name, button)
    list.append(entry)
  }
  if (!saved.rules.length) {
    const empty = document.createElement('li')
    empty.textContent = 'No sites added yet.'
    list.append(empty)
  }
}

document.querySelector<HTMLButtonElement>('#options')!.onclick = () => api.runtime.openOptionsPage().catch(fail)

editor.onsubmit = event => {
  event.preventDefault()
  const existing = currentRule(url, saved.rules)
  const pattern = existing?.pattern ?? sitePattern(url, children.checked)
  if (!pattern || !zone.value) return
  const other = conflict(pattern, saved.rules)
  if (other) return report('Edit the overlapping rule for ' + other + ' in settings.', true)
  const updated = existing
    ? saved.rules.map(r => r === existing ? { ...r, zone: zone.value } : r)
    : [...saved.rules, { pattern, zone: zone.value, group: '', enabled: true }]
  void commit(updated)
}

async function init() {
  const [tab] = await api.tabs.query({ active: true, currentWindow: true })
  url = tab?.url ?? ''
  zones = await loadZones(zone)
  saved = await load(api, zones)
  zone.onchange = showPreview
  render()
  if (!saved.enabled) report('All previews are paused. Resume them in settings.')
  else report(editor.hidden ? 'Use ⚙ to add sites without opening them.' : 'Site access covers every port on the selected scheme.')
}

init().catch(fail)
