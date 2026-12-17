# Signing and sign-in secrets

The release workflow (`.github/workflows/release.yml`) builds unsigned when these secrets are missing, so forks build without any of them. Each one is a GitHub Actions repository secret.

## macOS: Developer ID signing and notarization

| Secret | What it is |
|---|---|
| `MAC_CSC_LINK` | The "Developer ID Application" certificate and its private key, exported from Keychain Access as a `.p12`, then base64-encoded (`base64 -i cert.p12`). |
| `MAC_CSC_KEY_PASSWORD` | The password set when exporting the `.p12`. |
| `APPLE_API_KEY_P8` | The full text of an App Store Connect API key (`AuthKey_XXXXXXXXXX.p8`), including its BEGIN and END lines. Access: Developer. |
| `APPLE_API_KEY_ID` | That key's ID. |
| `APPLE_API_ISSUER` | The Issuer ID shown above the list of keys. |

With `MAC_CSC_LINK` set, electron-builder signs with the hardened runtime and `resources/entitlements.mac.plist`. With the API key set too, it notarizes and staples the app. CI checks the signing authority, the library-validation entitlement (Widevine is a Google-signed library downloaded after install) and Gatekeeper's verdict.

Notarization uses an API key rather than an Apple ID and app-specific password, because an app-specific password also opens that account's iCloud data.

The Widevine VMP signature (`EVS_ACCOUNT_NAME`, `EVS_PASSWD`) is applied in `scripts/adhoc-sign.cjs` before Apple's signature, as castLabs requires.

**Changing the signing team** (a different Developer ID) changes the app's designated requirement. macOS then asks once for keychain access ("Cairn Safe Storage"), camera and microphone, and Squirrel.Mac refuses an update signed by a different team, so Mac auto-updates stay off until the long-term team is in place.

## Google Drive sync

| Secret | What it is |
|---|---|
| `GOOGLE_CLIENT_ID` | The OAuth client ID of a "Desktop app" client in Google Cloud. |
| `GOOGLE_CLIENT_SECRET` | Its client secret. For installed apps Google doesn't treat this as secret; the flow also uses PKCE and a loopback redirect. |

Scopes: `https://www.googleapis.com/auth/drive.appdata`, `openid`, `email` (`src/main/drive.ts`). The Android app (package `com.cairnbrowser.android`) needs its own "Android" client, tied to the SHA-1 of its signing key.

## Windows

Not set up yet. The NSIS installer is unsigned, and Windows SmartScreen warns on first run. A signed installer still builds SmartScreen reputation over time; it doesn't skip the warning on day one.

## Android (Google Play)

| Secret | What it is |
|---|---|
| `CAIRN_ANDROID_KEYSTORE_BASE64` | The upload keystore (`cairn-upload.jks`), base64-encoded. |
| `CAIRN_ANDROID_KEYSTORE_PASSWORD` | Its password. |
| `CAIRN_ANDROID_KEY_ALIAS` | `cairn-upload`. |
| `CAIRN_ANDROID_KEY_PASSWORD` | The same password (PKCS12 keystores use one). |

The `android-bundle` workflow (run by hand) signs the store bundle with them. How to make the key and set up Play: [play-setup.md](play-setup.md).
