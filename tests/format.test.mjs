import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFileSync } from 'node:fs'

function page(zone) {
  const realm = vm.createContext({})
  // Use native formatting for the control page.
  if (zone) {
    const file = 'dist/chrome/zones/' + zone.replaceAll('/', '~') + '.js'
    vm.runInContext(readFileSync(file, 'utf8'), realm)
  }
  return expression => vm.runInContext(expression, realm)
}

test('formatter defaults to the chosen zone only in the registered page', () => {
  const original = page()
  const zone = original('Intl.DateTimeFormat().resolvedOptions().timeZone') === 'Asia/Tokyo'
    ? 'America/Los_Angeles' : 'Asia/Tokyo'
  const read = page(zone)
  assert.equal(read('Intl.DateTimeFormat().resolvedOptions().timeZone'), zone)
  assert.notEqual(original('Intl.DateTimeFormat().resolvedOptions().timeZone'), zone)
})

test('calendar rollover and daylight saving use the zone at the supplied instant', () => {
  const read = page('America/New_York')
  assert.equal(read('new Date("2026-01-01T04:30:00Z").toLocaleDateString("en-US")'), '12/31/2025')
  assert.equal(read('new Date("2026-03-08T06:59:00Z").toLocaleTimeString("en-GB")'), '01:59:00')
  assert.equal(read('new Date("2026-03-08T07:00:00Z").toLocaleTimeString("en-GB")'), '03:00:00')
})

test('explicit zones win, including inherited options and frozen objects', () => {
  const read = page('Asia/Kathmandu')
  assert.equal(read('new Intl.DateTimeFormat("en", Object.freeze({timeZone:"UTC"})).resolvedOptions().timeZone'), 'UTC')
  assert.equal(read('Intl.DateTimeFormat("fr", Object.create({timeZone:"Europe/Paris"})).resolvedOptions().timeZone'), 'Europe/Paris')
  assert.equal(read('new Date(0).toLocaleString("en-GB", {timeZone:"UTC"})'), '01/01/1970, 00:00:00')
  assert.equal(read('new Date(0).toLocaleTimeString("en-GB")'), '05:30:00')
  assert.equal(read('new Date("2026-01-01T00:00:00Z").toLocaleTimeString("en-GB")'), '05:45:00')
})

test('preserves ISO, language, native errors and static APIs', () => {
  const read = page('UTC')
  assert.equal(read('new Date(0).toISOString()'), '1970-01-01T00:00:00.000Z')
  assert.equal(read('Intl.DateTimeFormat("fr-FR").resolvedOptions().locale'), 'fr-FR')
  assert.equal(read('Intl.DateTimeFormat.supportedLocalesOf("en-US")[0]'), 'en-US')
  assert.throws(() => read('new Intl.DateTimeFormat("en", {timeZone:"No/Such"})'), {name:'RangeError'})
  assert.throws(() => read('new Date().toLocaleString("en", null)'), {name:'TypeError'})
})
