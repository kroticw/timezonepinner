import { conflict, currentRule, registration, sitePattern, zoneOf } from './rules.js'

type Rule = chrome.scripting.RegisteredContentScript
const api = (globalThis as typeof globalThis & { browser?: typeof chrome }).browser ?? chrome
const editor = document.querySelector<HTMLFormElement>('#editor')!
const site = document.querySelector<HTMLElement>('#site')!
const zone = document.querySelector<HTMLSelectElement>('#zone')!
const children = document.querySelector<HTMLInputElement>('#subdomains')!
const save = document.querySelector<HTMLButtonElement>('#save')!
const status = document.querySelector<HTMLElement>('#status')!
const preview = document.querySelector<HTMLElement>('#preview')!
const list = document.querySelector<HTMLUListElement>('#rules')!
let url = ''
let saved: Rule[] = []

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

async function remove(rule: Rule, button: HTMLButtonElement) {
  button.disabled = true
  try {
    await api.scripting.unregisterContentScripts({ ids: [rule.id] })
    await api.permissions.remove({ origins: rule.matches! })
    report('Rule removed. Reload any open pages to clear the preview.')
  } catch (error) {
    fail(error)
  } finally {
    await refresh()
  }
}

async function refresh() {
  saved = await api.scripting.getRegisteredContentScripts()
  const current = currentRule(url, saved)
  const exact = sitePattern(url, false)
  editor.hidden = !exact
  if (exact) {
    site.textContent = (current?.matches?.[0] ?? exact).slice(0, -2)
    children.checked = current?.matches?.[0]?.includes('*.') ?? false
    children.disabled = !!current || !sitePattern(url, true)
    save.textContent = current ? 'Update rule' : 'Apply to site'
    zone.value = current ? zoneOf(current) : 'UTC'
    showPreview()
  }
  list.replaceChildren()
  for (const rule of saved) {
    const pattern = rule.matches![0]!
    const entry = document.createElement('li')
    const name = document.createElement('span')
    name.textContent = pattern.slice(0, -2)
    const detail = document.createElement('small')
    detail.textContent = zoneOf(rule)
    name.append(detail)
    const button = document.createElement('button')
    button.textContent = 'Remove'
    button.setAttribute('aria-label', 'Remove ' + name.firstChild!.textContent)
    button.onclick = () => remove(rule, button).catch(fail)
    entry.append(name, button)
    list.append(entry)
  }
  if (!saved.length) {
    const empty = document.createElement('li')
    empty.textContent = 'No sites added yet.'
    list.append(empty)
  }
}

editor.onsubmit = async event => {
  event.preventDefault()
  const existing = currentRule(url, saved)
  const pattern = existing?.matches?.[0] ?? sitePattern(url, children.checked)
  if (!pattern || !zone.value) return
  const other = conflict(pattern, saved)
  if (other) return report('Remove the overlapping rule for ' + other + ' first.', true)
  const rule = registration(pattern, zone.value)
  const access = { origins: [pattern] }
  save.disabled = true
  try {
    if (!await api.permissions.request(access)) {
      report('Site access was declined. No changes made.', true)
      return
    }
    if (existing) {
      await api.scripting.updateContentScripts([rule])
    } else {
      try {
        await api.scripting.registerContentScripts([rule])
      } catch (error) {
        await api.permissions.remove(access)
        throw error
      }
    }
    await refresh()
    report('Saved. Reload the page to see the preview.')
  } catch (error) {
    fail(error)
  } finally {
    save.disabled = false
  }
}

async function init() {
  const [tab] = await api.tabs.query({ active: true, currentWindow: true })
  url = tab?.url ?? ''
  const response = await fetch('zones.json')
  const zones: string[] = await response.json()
  for (const id of zones) {
    try {
      new Intl.DateTimeFormat(undefined, { timeZone: id })
      zone.add(new Option(id.replaceAll('_', ' '), id))
    } catch (error) {
      if (!(error instanceof RangeError)) throw error
    }
  }
  zone.onchange = showPreview
  await refresh()
  report(editor.hidden ? 'Open an HTTP or HTTPS site to add a rule.' : 'Site access covers every port on the selected scheme.')
}

init().catch(fail)
