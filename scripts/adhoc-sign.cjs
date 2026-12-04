// Until Cairn has an Apple Developer ID, seal the whole app bundle with an
// ad-hoc signature. Without this, a downloaded unsigned Electron app only has
// the linker's signature on its main binary, and macOS reports it as "damaged"
// with no way to open it. With it, macOS shows the normal "could not verify"
// warning, which users can pass via System Settings → Privacy & Security → Open Anyway.
// Skipped automatically when a real signing identity is configured (CSC_LINK).
const { execFileSync } = require('node:child_process')
const path = require('node:path')

exports.default = async function adhocSign(context) {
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
