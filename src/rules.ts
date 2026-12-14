import type { Site } from './settings.js'

type Rule = chrome.scripting.RegisteredContentScript

export function sitePattern(url: string, subdomains: boolean): string | null {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return null
  }
  const { hostname, protocol } = parsed
  if (protocol !== 'https:' && protocol !== 'http:') return null
  if (!/^[a-z0-9.-]+$/.test(hostname) || hostname.split('.').some(part => !part)) return null
  if (subdomains && (!hostname.includes('.') || /^[0-9.]+$/.test(hostname))) return null
  return protocol + '//' + (subdomains ? '*.' : '') + hostname + '/*'
}

export function overlap(first: string, second: string): boolean {
  const a = new URL(first)
  const b = new URL(second)
  if (a.protocol !== b.protocol) return false
  const root = (url: URL) => url.hostname.replace(/^\*\./, '')
  const includes = (parent: URL, other: URL) =>
    parent.hostname.startsWith('*.') && root(other).endsWith('.' + root(parent))
  return root(a) === root(b) || includes(a, b) || includes(b, a)
}

export function registration(pattern: string, zone: string): Rule {
  if (!/^[A-Za-z0-9_+-]+(?:\/[A-Za-z0-9_+-]+)*$/.test(zone)) throw new Error('Invalid zone')
  return {
    id: 'timezonepinner-' + encodeURIComponent(pattern),
    matches: [pattern],
    js: ['zones/' + zone.replaceAll('/', '~') + '.js'],
    persistAcrossSessions: true,
    world: 'MAIN',
    runAt: 'document_start',
    allFrames: false
  }
}

export function zoneOf(rule: Rule): string {
  const path = rule.js?.[0]
  if (!path?.startsWith('zones/') || !path.endsWith('.js')) throw new Error('Unknown formatter')
  return path.slice(6, -3).replaceAll('~', '/')
}

export function conflict(pattern: string, rules: Site[]): string | null {
  for (const rule of rules) {
    const other = rule.pattern
    if (other && other !== pattern && overlap(pattern, other)) return other
  }
  return null
}

export function currentRule(url: string, rules: Site[]): Site | null {
  const pattern = sitePattern(url, false)
  if (!pattern) return null
  return rules.find(rule => overlap(pattern, rule.pattern)) ?? null
}
