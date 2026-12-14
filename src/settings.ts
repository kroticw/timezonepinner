import { sitePattern, zoneOf } from './rules.js'

export interface Site {
  pattern: string
  zone: string
  enabled: boolean
  group: string
}

export interface Settings {
  version: 1
  enabled: boolean
  pausedGroups: string[]
  rules: Site[]
}

function parseSite(input: string, wildcard: boolean) {
  const match = /^(?:(https?):\/\/)?(\*\.)?([^:/?#@\\\s%*]+)(?::(\d+))?\/?$/i.exec(input)
  if (!match) return null
  const [, scheme = 'https', star, host, port] = match
  const url = scheme + '://' + host + (port ? ':' + port : '')
  const pattern = sitePattern(url, wildcard || !!star)
  if (!pattern) return null
  const name = new URL(url).hostname
  if (name.length > 253 || name.split('.').some(p => /^-|-$/.test(p) || p.length > 63)) return null
  // URL accepts abbreviated, octal and hex addresses. Require dotted decimal.
  if (/^[0-9.]+$/.test(name) && name !== host) return null
  return pattern
}

export function parseSites(text: string, wildcard: boolean): string[] {
  const result: string[] = []
  for (const [i, line] of text.split(/\r?\n/).entries()) {
    if (!line.trim()) continue
    const pattern = parseSite(line.trim(), wildcard)
    if (!pattern) throw new Error('Invalid domain on line ' + (i + 1) + '. Use a hostname without a path.')
    result.push(pattern)
  }
  if (!result.length) throw new Error('Enter at least one domain.')
  return result
}

export function activeRules(settings: Settings): Site[] {
  return settings.enabled
    ? settings.rules.filter(r => r.enabled && !settings.pausedGroups.includes(r.group))
    : []
}

export function matches(rule: Site, term: string) {
  const normalize = (text: string) => text.trim().toLowerCase().replaceAll('_', ' ')
  return [rule.pattern, rule.zone, rule.group].some(value => normalize(value).includes(normalize(term)))
}

export function fromRegistrations(scripts: chrome.scripting.RegisteredContentScript[]): Settings {
  const rules = scripts.map(script => {
    const pattern = script.matches?.[0]
    if (!pattern || script.matches?.length !== 1) throw new Error('Cannot migrate an unknown site rule.')
    return { pattern, zone: zoneOf(script), enabled: true, group: '' }
  })
  return { version: 1, enabled: true, pausedGroups: [], rules }
}

function fields(data: unknown, names: string[]): data is Record<string, unknown> {
  return !!data && typeof data === 'object' && !Array.isArray(data) &&
    Object.keys(data).length === names.length && names.every(key => Object.hasOwn(data, key))
}

function validateScope(pattern: unknown): pattern is string {
  return typeof pattern === 'string' && pattern.endsWith('/*') && parseSite(pattern.slice(0, -2), false) === pattern
}

export function validate(data: unknown, zones: readonly string[]): Settings {
  if (!fields(data, ['version', 'enabled', 'pausedGroups', 'rules']) || data.version !== 1 ||
      typeof data.enabled !== 'boolean' || !Array.isArray(data.pausedGroups) || !Array.isArray(data.rules)) {
    throw new Error('Expected a Timezone Pinner settings file, format version 1.')
  }
  const available = new Set(zones)
  const patterns = new Set<string>()
  const groups = new Set<string>()
  const rules = data.rules.map((row, i): Site => {
    if (!fields(row, ['pattern', 'zone', 'enabled', 'group']) || !validateScope(row.pattern) ||
        typeof row.zone !== 'string' || !available.has(row.zone) || typeof row.enabled !== 'boolean' ||
        typeof row.group !== 'string' || row.group.trim() !== row.group || /[\x00-\x1f\x7f]/.test(row.group) ||
        row.group.length > 64) throw new Error('Invalid site, time zone or group in rule ' + (i + 1) + '.')
    if (patterns.has(row.pattern)) throw new Error('Duplicate rule for ' + row.pattern)
    patterns.add(row.pattern)
    if (row.group) groups.add(row.group)
    return { pattern: row.pattern, zone: row.zone, enabled: row.enabled, group: row.group }
  })
  for (const pattern of patterns) {
    const { protocol, hostname } = new URL(pattern)
    const parts = hostname.replace(/^\*\./, '').split('.')
    while (parts.length > 1) {
      const parent = protocol + '//*.' + parts.join('.') + '/*'
      if (parent !== pattern && patterns.has(parent)) throw new Error('Overlapping rules for ' + pattern + ' and ' + parent)
      parts.shift()
    }
  }
  const pausedGroups = data.pausedGroups.map((g: unknown) => {
    if (typeof g !== 'string' || !groups.has(g)) throw new Error('Unknown paused group.')
    return g
  })
  return { version: 1, enabled: data.enabled, pausedGroups: [...new Set(pausedGroups)], rules }
}

export function merge(saved: Settings, incoming: Settings, zones: readonly string[]): Settings {
  if (!saved.rules.length) return incoming
  const groups = new Set(saved.rules.map(r => r.group))
  const added = incoming.pausedGroups.filter(name => !groups.has(name))
  return validate({
    ...saved, rules: [...saved.rules, ...incoming.rules], pausedGroups: [...saved.pausedGroups, ...added]
  }, zones)
}

export function withRules(settings: Settings, rules: Site[]): Settings {
  const groups = new Set(rules.map(rule => rule.group))
  return { ...settings, rules, pausedGroups: settings.pausedGroups.filter(name => groups.has(name)) }
}
