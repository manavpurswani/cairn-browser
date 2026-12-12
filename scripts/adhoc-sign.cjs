// afterPack: harden the Electron binary, then (on macOS, until Cairn has an Apple
// Developer ID) seal the whole bundle with an ad-hoc signature.
//
// Fuses are flipped here rather than through electron-builder's `electronFuses`
// option, because electron-builder flips those *after* afterPack, which would break
// the ad-hoc seal made below. With a real signing identity (CSC_LINK), signing runs
// after this hook, so the order is right either way.
//
// Ad-hoc seal: without it, a downloaded unsigned Electron app only has the linker's
// signature on its main binary, and macOS reports it as "damaged" with no way to open
// it. With it, macOS shows the normal "could not verify" warning, which users can pass
// via System Settings → Privacy & Security → Open Anyway.
const { execFileSync } = require('node:child_process')
const path = require('node:path')
const { writeNotices } = require('./notices.cjs')

/** What the shipped binary may do. See https://www.electronjs.org/docs/latest/tutorial/fuses */
const FUSES = {
  // Others can't run Cairn's binary as plain Node (and so borrow its camera, microphone or keychain access).
  runAsNode: false,
  // Cookies on disk are encrypted with a key kept in the OS keychain, as in Chrome.
  enableCookieEncryption: true,
  // No NODE_OPTIONS and no --inspect: nothing can inject code into the main process at launch.
  enableNodeOptionsEnvironmentVariable: false,
  enableNodeCliInspectArguments: false,
  // The app's code is checked against the hash recorded at build time and only loaded from app.asar.
  enableEmbeddedAsarIntegrityValidation: true,
  onlyLoadAppFromAsar: true,
  // Left at Electron's default (on): castLabs' free VMP signing, which Netflix needs, refuses any
  // other value. Local pages still can't read other local files: src/shared/file-guard.ts blocks it.
  grantFileProtocolExtraPrivileges: true,
}

exports.default = async function afterPack(context) {
  await context.packager.addElectronFuses(context, await context.packager.generateFuseConfig(FUSES))
  console.log('  • fuses set: no RunAsNode, no NODE_OPTIONS/--inspect, cookie encryption, asar integrity, file:// guarded in-app')

  // Licence notices for Chromium, Electron and every bundled package, inside the app (before any signing).
  const resources = context.electronPlatformName === 'darwin'
    ? path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`, 'Contents', 'Resources')
    : path.join(context.appOutDir, 'resources')
  const n = writeNotices(path.join(resources, 'licenses'))
  console.log(`  • licence notices written (${n} bundled packages)`)

  // Widevine VMP signature from castLabs EVS, without which streaming services such as Netflix
  // refuse to send keys. It has to come after the fuses (they rewrite the binary) and, on macOS,
  // before code signing. The release workflow sets CAIRN_EVS_PYTHON once it has signed in to EVS.
  const evs = process.env.CAIRN_EVS_PYTHON
  if (evs && context.electronPlatformName !== 'linux') {
    const env = { ...process.env, EVS_NO_ASK: '1' }
    execFileSync(evs, ['-m', 'castlabs_evs.vmp', 'sign-pkg', context.appOutDir], { stdio: 'inherit', env })
    execFileSync(evs, ['-m', 'castlabs_evs.vmp', 'verify-pkg', context.appOutDir], { stdio: 'inherit', env })
    console.log('  • VMP signed for Widevine streaming')
  }

  if (context.electronPlatformName !== 'darwin') return
  if (process.env.CSC_LINK || process.env.CSC_NAME) return
  const app = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`)
  // Finder metadata (e.g. from an iCloud-synced Desktop) makes codesign refuse the bundle.
  execFileSync('xattr', ['-cr', app], { stdio: 'inherit' })
  try {
    execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' })
    execFileSync('codesign', ['--verify', '--deep', '--strict', app], { stdio: 'inherit' })
  } catch (e) {
    throw new Error(
      'Ad-hoc signing failed. If this folder is synced by iCloud Drive (e.g. ~/Desktop), macOS keeps adding Finder metadata ' +
        'that codesign rejects: build from a non-synced folder, or let the GitHub release workflow build it. ' + e.message,
    )
  }
  console.log(`  • ad-hoc sealed ${path.basename(app)}`)
}
