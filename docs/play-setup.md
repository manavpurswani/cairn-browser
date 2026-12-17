# Google Play: account, upload key and closed test

What only the account holder can do, in order. The listing text, review answers and graphics are already in [store-listings.md](store-listings.md) (Android section) and `docs/store/`; this page is the clicks around them.

Do Google sign-in first (the Google Cloud project with the Drive API and the desktop client). Step 7 adds an Android client to that same project.

**The long wait here is the closed test:** a new personal account must have at least 12 testers opted in for 14 days in a row before it can publish. Everything before step 6 is only there to get that clock started, so do it in one go.

## 1. The developer account (about 20 minutes, then a few days of checks)

1. Go to **play.google.com/console/signup**, signed in with the Google account that will own Cairn on Play. Google requires the account holder to be 18, so for now this is the same adult who holds the Apple account.
2. Choose **Yourself** (a personal account). Pay the one-time 25 USD.
3. Complete **identity verification** with that person's ID. The name shown on Play is the account's name.
4. Play also asks to verify an **Android phone** through the Play Console app, and a contact phone and email. Do these straight away: the console stays limited until they're done.

## 2. The upload key (5 minutes, on your Mac)

This key signs the bundles you upload. Google then re-signs the app with its own key (Play App Signing), so if this key is ever lost, Play support can reset it.

1. In Terminal, in a folder you'll remember (not inside the repo):
   ```
   keytool -genkeypair -v -keystore cairn-upload.jks -alias cairn-upload -keyalg RSA -keysize 4096 -validity 10000 -dname "CN=Cairn Browser"
   ```
   It asks for a password twice. Make a long one and save it in your password manager, together with a copy of `cairn-upload.jks`.
2. Copy the key file as text: `base64 -i cairn-upload.jks | pbcopy`.
3. Add four GitHub secrets (github.com/manavpurswani/cairn-browser → Settings → Secrets and variables → Actions → New repository secret):

| Secret | Value |
|---|---|
| `CAIRN_ANDROID_KEYSTORE_BASE64` | paste (what step 2 copied) |
| `CAIRN_ANDROID_KEYSTORE_PASSWORD` | the password |
| `CAIRN_ANDROID_KEY_ALIAS` | `cairn-upload` |
| `CAIRN_ANDROID_KEY_PASSWORD` | the same password (this key format uses one password for both) |

## 3. Build the bundle (2 minutes, in GitHub)

1. github.com/manavpurswani/cairn-browser → **Actions** → **android-bundle** → **Run workflow** on `main`.
2. When it's green, open the run, download **cairn-android-bundle** at the bottom and unzip it: `app-release.aab`.
3. The run's "Signed store bundle" step also prints the upload key's **SHA1** line. Keep it for step 7.

## 4. Create the app (30 minutes)

1. Play Console → **Create app**. Name `Cairn Browser`, language English (United States), **App**, **Free**. Tick the declarations.
2. **Grow → Store presence → Main store listing:** paste the short and full description from store-listings.md. Graphics: `docs/store/play-icon.png`, `docs/store/feature-graphic.png`, and 2 to 8 phone screenshots (`docs/store/android-*.png`).
3. **Policy → App content:** go through each card with store-listings.md open. Privacy policy `https://cairnbrowser.com/privacy.html`; Ads: No; App access; Content rating; Target audience **18 and over**; Data safety: **No** data collected or shared.
4. **Store settings:** category and contact details as in store-listings.md.

## 5. The testers (as long as it takes to find 12)

You need at least 12 people with an Android phone, each using a Google account. Friends, family and classmates all count. They must stay opted in for the full 14 days, so ask a few more than 12.

1. **Testing → Closed testing → Create track** (or use the default "Closed testing" track) → **Testers** → **Create email list**, and add their Gmail addresses.
2. After step 6, copy the **opt-in link** from the same page and send it to them. Each tester opens it, taps **Become a tester**, then installs Cairn from the Play link on the same page.

## 6. First release to the closed test (10 minutes)

1. **Closed testing → Create new release.** Accept **Play App Signing** when asked.
2. Upload `app-release.aab` from step 3. Release name `0.1.0`. Release notes: "First test version."
3. **Review release → Start rollout.** Google reviews it (hours to a few days). The 14 days count from when your testers are opted in on a reviewed release.

## 7. Drive sign-in on Android (5 minutes)

In **console.cloud.google.com**, in Cairn's project → **Google Auth Platform → Clients → Create client → Android**:

1. Package name `com.cairnbrowser.android`, SHA-1: from Play Console → **Test and release → App integrity → App signing** → *App signing key certificate* → SHA-1. Without this one, sign-in fails for everyone who installs from Play.
2. Create a second Android client the same way with the **upload key's** SHA-1 from step 3 (for bundles tested outside Play).

Android clients have no secret; nothing goes into GitHub for this step.

## 8. After 14 days

Play Console shows **Apply for production** once the test has run long enough. Answer its questions about the test (how testers used it, what changed). After approval: **Production → Create new release**, using the same bundle or a newer one from step 3.

For each new version, bump `versionCode` in `android/app/build.gradle.kts` (I do this) and run step 3 again.
