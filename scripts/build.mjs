import { mkdir, writeFile, readFile, copyFile } from 'node:fs/promises'
import { installFormatting } from '../.build/format.js'

const { version, description } = JSON.parse(await readFile('package.json', 'utf8'))
const zones = [...new Set(['UTC', ...Intl.supportedValuesOf('timeZone'), 'Asia/Kathmandu'])].sort()
for (const target of ['chrome', 'firefox', 'safari']) {
  const dir = 'dist/' + target
  await mkdir(dir + '/zones', { recursive: true })
  for (const zone of zones) {
    const name = zone.replaceAll('/', '~')
    const script = '(' + installFormatting.toString() + ')(' + JSON.stringify(zone) + ')\n'
    await writeFile(dir + '/zones/' + name + '.js', script)
  }
  await writeFile(dir + '/zones.json', JSON.stringify(zones))
  const safari = target === 'safari'
  const platform = safari ? {
    icons: { 128: 'icon-128.png', 1024: 'icon-1024.png' }
  } : target === 'firefox' ? {
    browser_specific_settings: {
      gecko: {
        id: 'timezonepinner@kroticw.github.io',
        strict_min_version: '142.0',
        data_collection_permissions: { required: ['none'] }
      }
    }
  } : { minimum_chrome_version: '102' }
  const manifest = {
    manifest_version: 3, name: 'Timezone Pinner', version, description, ...platform,
    permissions: ['activeTab', 'scripting', 'storage'],
    options_ui: { page: 'options.html', open_in_tab: safari ? undefined : true },
    optional_host_permissions: ['https://*/*', 'http://*/*'],
    action: {
      default_popup: 'popup.html', default_title: 'Timezone Pinner',
      default_icon: safari ? 'toolbar.svg' : undefined
    }
  }
  await writeFile(dir + '/manifest.json', JSON.stringify(manifest, null, 2))
  for (const file of ['popup.html', 'popup.css', 'popup.js', 'options.html', 'options.css', 'options.js', 'rules.js', 'settings.js', 'store.js']) {
    await copyFile((file.endsWith('.js') ? '.build/' : 'src/') + file, dir + '/' + file)
  }
  if (safari) {
    for (const asset of [...Object.values(manifest.icons), manifest.action.default_icon]) {
      await copyFile('src/safari/' + asset, dir + '/' + asset)
    }
  }
  await copyFile('LICENSE', dir + '/LICENSE')
}
