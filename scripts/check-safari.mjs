import assert from 'node:assert/strict'
import { execFile, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { promisify } from 'node:util'
import { readFile, readdir } from 'node:fs/promises'
import { join, relative } from 'node:path'

const manifest = JSON.parse(await readFile('dist/safari/manifest.json', 'utf8'))
const { name, version } = manifest

function plist(file, key) {
  return execFileSync('plutil', ['-extract', key, 'raw', '-o', '-', file], { encoding: 'utf8' }).trim()
}

export async function checkSafari(project, derivedData) {
  for (const [platform, destination, suffix] of [
    ['macOS', 'macOS', ''],
    ['iOS', 'iOS Simulator', '-iphonesimulator'],
    ['iOS', 'iOS', '-iphoneos']
  ]) {
    console.log('Checking ' + destination)
    execFileSync('xcodebuild', [
      '-quiet', '-project', project, '-scheme', name + ' (' + platform + ')',
      '-destination', 'generic/platform=' + destination, '-configuration', 'Release',
      '-derivedDataPath', derivedData, 'CODE_SIGNING_ALLOWED=NO', 'build'
    ], { stdio: 'inherit' })

    const mac = platform === 'macOS'
    const contents = mac ? 'Contents' : ''
    const app = join(derivedData, 'Build/Products', 'Release' + suffix, name + '.app', contents)
    const extension = join(app, 'PlugIns', name + ' Extension.appex', contents)
    const resources = join(extension, mac ? 'Resources' : '')
    for (const bundle of [app, extension]) {
      assert.equal(plist(join(bundle, 'Info.plist'), 'CFBundleShortVersionString'), version)
    }
    assert.equal(plist(join(extension, 'Info.plist'), 'NSExtension.NSExtensionPointIdentifier'),
      'com.apple.Safari.web-extension')
    for (const entry of await readdir('dist/safari', { recursive: true, withFileTypes: true })) {
      if (!entry.isFile()) continue
      const source = join(entry.parentPath, entry.name)
      const path = relative('dist/safari', source)
      const bundled = join(resources, path)
      const expected = await bytes(source, derivedData)
      assert.ok(expected.equals(await bytes(bundled, derivedData)), path + ' changed during packaging')
    }
    if (mac) await checkWebKit(resources)
    console.log('Verified ' + destination + ' app, embedded extension and web resources.')
  }
}

// Xcode recompresses PNGs for iOS. Compare decoded pixels for those files.
async function bytes(file, derivedData) {
  if (!file.endsWith('.png')) return readFile(file)
  const bitmap = join(derivedData, 'icon-check.bmp')
  execFileSync('sips', ['--setProperty', 'format', 'bmp', file, '--out', bitmap])
  return readFile(bitmap)
}

async function checkWebKit(resources) {
  const test = '.build/webkit-check'
  execFileSync('xcrun', ['swiftc', '-parse-as-library', 'tests/WebKitCheck.swift', '-o', test], { stdio: 'inherit' })
  const fixture = await readFile('tests/fixture/index.html')
  const server = createServer((request, response) => {
    response.setHeader('Content-Type', 'text/html')
    response.end(fixture)
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const url = 'http://127.0.0.1:' + server.address().port + '/'
    const { stdout } = await promisify(execFile)(test, [resources, url], { timeout: 30000 })
    console.log(stdout.trim())
  } finally {
    server.close()
  }
}
