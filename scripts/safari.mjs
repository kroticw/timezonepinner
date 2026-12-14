import { execFileSync } from 'node:child_process'
import { copyFile, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { checkSafari } from './check-safari.mjs'

if (process.platform !== 'darwin') throw new Error('Safari packaging requires macOS and Xcode.')

const source = resolve('dist/safari')
const { name, version } = JSON.parse(await readFile(join(source, 'manifest.json'), 'utf8'))
// Never overwrite signing settings or other edits in an existing Xcode project.
const output = await mkdtemp(resolve('dist/apple-' + version + '-'))
const app = join(output, name)
const project = join(app, name + '.xcodeproj')
execFileSync('xcrun', [
  'safari-web-extension-packager', source, '--app-name', name,
  '--bundle-identifier', 'io.github.kroticw.timezonepinner', '--swift',
  '--project-location', output, '--copy-resources', '--no-open', '--no-prompt'
], { stdio: 'inherit' })

// The packager defaults to version 1.0 and may target Safari releases without
// dynamic content scripts. Keep the two host apps and extensions in sync.
const modern = (await readdir(project)).includes('project.xcproj')
const file = join(project, modern ? 'project.xcproj' : 'project.pbxproj')
let config = await readFile(file, 'utf8')
function setting(key, value) {
  const pattern = modern ? new RegExp('"' + key + '":\\s*"[^"]+"', 'g') : new RegExp(key + ' = [^;]+;', 'g')
  if (!pattern.test(config)) throw new Error('Unexpected Xcode template, missing ' + key)
  config = config.replace(pattern, modern ? '"' + key + '": "' + value + '"' : key + ' = ' + value + ';')
}
setting('MARKETING_VERSION', version)
setting('MACOSX_DEPLOYMENT_TARGET', '14.0')
setting('IPHONEOS_DEPLOYMENT_TARGET', '17.0')
await writeFile(file, config)

// The packager can re-encode the opaque iOS icon with an alpha channel.
const catalog = join(app, 'Shared (App)/Assets.xcassets/AppIcon.appiconset')
const { images } = JSON.parse(await readFile(join(catalog, 'Contents.json'), 'utf8'))
const icon = images.find(image => image.platform === 'ios' && image.size === '1024x1024' && !image.appearances)
if (!icon?.filename) throw new Error('Missing iOS app icon in the Xcode template.')
await copyFile(join(source, 'icon-1024.png'), join(catalog, icon.filename))

console.log('Xcode project: ' + project)
if (process.argv.includes('--check')) await checkSafari(project, resolve('.build/apple-derived'))
