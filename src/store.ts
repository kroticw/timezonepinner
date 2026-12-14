import { registration } from './rules.js'
import { activeRules, fromRegistrations, validate, type Settings } from './settings.js'

type Api = typeof chrome
type Script = chrome.scripting.RegisteredContentScript
export const api = (globalThis as typeof globalThis & { browser?: Api }).browser ?? globalThis.chrome

export async function load(browser: Api, zones: string[]): Promise<Settings> {
  const { settings } = await browser.storage.local.get('settings')
  const data = settings ?? fromRegistrations(await browser.scripting.getRegisteredContentScripts())
  return validate(data, zones)
}

async function synchronize(browser: Api, wanted: Script[]) {
  const scripts = browser.scripting
  const current = new Map((await scripts.getRegisteredContentScripts()).map(s => [s.id, s]))
  const ids = new Set(wanted.map(s => s.id))
  const remove = [...current.keys()].filter(id => !ids.has(id))
  const insert = wanted.filter(s => !current.has(s.id))
  const update = wanted.filter(s => current.has(s.id) && current.get(s.id)?.js?.[0] !== s.js?.[0])
  if (insert.length) await scripts.registerContentScripts(insert)
  if (update.length) await scripts.updateContentScripts(update)
  if (remove.length) await scripts.unregisterContentScripts({ ids: remove })
}

export async function save(browser: Api, zones: string[], previous: Settings, candidate: Settings) {
  const next = validate(candidate, zones)
  const old = new Map(activeRules(previous).map(r => [r.pattern, r.zone]))
  const active = activeRules(next)
  const origins = active.filter(r => old.get(r.pattern) !== r.zone).map(r => r.pattern)
  // Firefox requires this call directly in the user gesture, before any async work.
  if (origins.length && !await browser.permissions.request({ origins })) {
    throw new Error('Site access declined. No rules changed.')
  }

  return navigator.locks.request('timezonepinner-settings', async () => {
    const saved = await load(browser, zones)
    const retained = new Set(saved.rules.map(r => r.pattern))
    const unused = origins.filter(pattern => !retained.has(pattern))
    let original: Script[] | undefined
    try {
      if (JSON.stringify(saved) !== JSON.stringify(previous)) {
        throw new Error('Another tab changed these rules. Reload before editing.')
      }
      original = await browser.scripting.getRegisteredContentScripts()
      await synchronize(browser, active.map(r => registration(r.pattern, r.zone)))
      await browser.storage.local.set({ settings: next })
    } catch (error) {
      try {
        if (original) await synchronize(browser, original)
      } finally {
        if (unused.length) await browser.permissions.remove({ origins: unused })
      }
      throw error
    }
    const remaining = new Set(next.rules.map(r => r.pattern))
    const removed = [...retained].filter(pattern => !remaining.has(pattern))
    let warning = ''
    if (removed.length) {
      try {
        await browser.permissions.remove({ origins: removed })
      } catch {
        warning = 'Rules saved. Review remaining site access in the browser.'
      }
    }
    return { settings: next, warning }
  })
}

export async function loadZones(select: HTMLSelectElement) {
  const response = await fetch('zones.json')
  const names: string[] = await response.json()
  const supported = names.filter(id => {
    try {
      new Intl.DateTimeFormat(undefined, { timeZone: id })
      return true
    } catch (error) {
      if (!(error instanceof RangeError)) throw error
      return false
    }
  })
  for (const id of supported) select.add(new Option(id.replaceAll('_', ' '), id))
  return supported
}
