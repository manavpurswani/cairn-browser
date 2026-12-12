// Third-party notices shipped inside every build (Cairn menu → Open-Source Licences).
// Chromium and Electron bring their own licence files; the npm packages bundled into the app
// (everything under "dependencies") are collected here with their licence texts and source links,
// which also covers MPL-2.0's requirement to say where the source of Ghostery's engine lives.
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.join(__dirname, '..')
const LICENCE_FILE = /^(licen[cs]e|copying|notice)(\.(md|txt|markdown))?$/i

/** git+ssh://git@github.com/a/b.git → https://github.com/a/b */
function httpsUrl(repo) {
  return repo.replace(/^git\+/, '').replace(/^(ssh:\/\/)?git@([^:/]+)[:/]/, 'https://$2/').replace(/^git:\/\//, 'https://').replace(/\.git$/, '')
}

function npmNotices() {
  const args = ['ls', '--omit=dev', '--all', '--parseable']
  const opts = { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
  // Under `npm run`, npm says where its own script is; running that with this Node works everywhere.
  // On Windows "npm" is npm.cmd, which Node only starts through a shell.
  const out = process.env.npm_execpath && /\.c?js$/.test(process.env.npm_execpath)
    ? execFileSync(process.execPath, [process.env.npm_execpath, ...args], opts)
    : execFileSync('npm', args, { ...opts, shell: process.platform === 'win32' })
  const dirs = [...new Set(out.split('\n').map((l) => l.trim()).filter((l) => l && l !== ROOT))].sort()
  const parts = []
  for (const dir of dirs) {
    let pkg
    try { pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')) } catch { continue }
    const repo = typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url
    const files = fs.readdirSync(dir).filter((f) => LICENCE_FILE.test(f))
    const text = files.map((f) => fs.readFileSync(path.join(dir, f), 'utf8').trim()).join('\n\n')
    parts.push([
      `${pkg.name} ${pkg.version}`,
      `Licence: ${typeof pkg.license === 'string' ? pkg.license : JSON.stringify(pkg.license ?? 'see below')}`,
      repo ? `Source: ${httpsUrl(repo)}` : `Source: https://www.npmjs.com/package/${pkg.name}`,
      '',
      text || '(No licence file in the package; the licence named above applies.)',
    ].join('\n'))
  }
  return parts
}

/** Writes the notices into `dir` (created if needed). */
exports.writeNotices = function writeNotices(dir) {
  fs.mkdirSync(dir, { recursive: true })
  const electronDist = path.join(ROOT, 'node_modules/electron/dist')
  fs.copyFileSync(path.join(electronDist, 'LICENSE'), path.join(dir, 'LICENSE.electron.txt'))
  fs.copyFileSync(path.join(electronDist, 'LICENSES.chromium.html'), path.join(dir, 'LICENSES.chromium.html'))
  fs.copyFileSync(path.join(ROOT, 'LICENSE'), path.join(dir, 'LICENSE.cairn.txt'))
  const parts = npmNotices()
  const head = [
    'Cairn: open-source licences',
    '',
    'Cairn itself is MIT-licensed (LICENSE.cairn.txt). It is built on castLabs Electron for Content Security',
    '(MIT, https://github.com/castlabs/electron-releases; LICENSE.electron.txt) and Chromium (LICENSES.chromium.html).',
    'The Widevine module is downloaded from Google at runtime and is not part of this package.',
    'Ad and tracker filter lists are downloaded from Ghostery at runtime and are not part of this package.',
    '',
    `The ${parts.length} packages below are bundled into the app.`,
  ].join('\n')
  fs.writeFileSync(path.join(dir, 'THIRD_PARTY_NOTICES.txt'), [head, ...parts].join('\n\n' + '-'.repeat(72) + '\n\n') + '\n')
  return parts.length
}
