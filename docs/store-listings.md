# Store listings and review answers

Everything the App Store and Google Play ask for, ready to paste, with the reasoning behind each answer. Field limits are in brackets. Keep this in step with the privacy page (`web/public/privacy.html`): if the two disagree, the code decides and both get fixed.

## Shared

- **Name:** Cairn Browser
- **Privacy policy:** https://cairnbrowser.com/privacy.html
- **Support and marketing URL:** https://cairnbrowser.com/
- **Support email:** contact@cairnbrowser.com
- **Price:** free, no in-app purchases, no ads.
- **Copyright / developer name:** the name on the developer account. Until Manu's own Apple account exists (Feb 2027), the App Store shows the enrolling parent's legal name.

## iPhone (App Store Connect)

**Subtitle** [30]: Your Cairn spaces, on the go

**Promotional text** [170]:
Swipe between the spaces you set up on your computer. Each space keeps its own logins, ads and trackers are blocked, and nothing about you leaves your phone.

**Keywords** [100]:
browser,spaces,tabs,ad blocker,private,reader,citation,school,sidebar,tracker,privacy,web

**Description** [4000]:

> Cairn Browser is the phone half of Cairn, a free and open-source browser for Mac, Windows and Linux. It brings the spaces you set up on your computer to your iPhone: the same favorites, pinned tabs and folders, with a separate login for each space. The School space signs in to your school account and the Personal space to yours, side by side.
>
> On the computer, turn on sync through iCloud Drive. On the phone, pick the Cairn folder once. Cairn reads your spaces from there and never writes to them. You can also start without a computer.
>
> What you get:
> • Spaces you swipe between, with favorites, pinned tabs and folders
> • Separate logins per space, and private tabs that save nothing
> • Ads and trackers blocked, with a switch per site
> • Reader mode, find on page, bigger or smaller text, and the desktop version of a site
> • Copy an APA or MLA citation of the page you're reading
> • Sites that belong to a space open there, and spaces can follow a timetable
> • History on your phone only, with suggestions as you type
> • English and Spanish
>
> No account, no Cairn server, no telemetry. The code is public at github.com/manavpurswani/cairn-browser.

**Category:** Utilities (primary), Productivity (secondary).

**Age rating:** answer Yes to *Unrestricted web access* and No to everything else. App Store Connect sets the tier from that; every browser gets the same.

**App Privacy:** *Data Not Collected*. Cairn has no server, and nothing the app does sends data to its makers. Sites the user visits, Apple's Safe Browsing check and the filter-list download from easylist.to aren't collection by the developer under Apple's definition, because the developer receives none of it.

**Export compliance:** already answered in the app (`ITSAppUsesNonExemptEncryption = NO`): it uses only the encryption built into iOS.

**Review notes:**

> No sign-in is needed. On the first screen, tap "Start without a Mac" to get one empty space. Type any address in the bar at the bottom.
>
> To see spaces from a computer, the desktop app (free, github.com/manavpurswani/cairn-browser) writes setup.json and library.json to iCloud Drive/Cairn when sync is on, and the phone reads that folder after you pick it in the Files picker. The phone never writes to it.
>
> Camera, microphone, location and photo-library access are only requested when a website asks for them, and the user decides each time.

**Default browser (optional, ask before launch):** Apple must grant `com.apple.developer.web-browser` before Cairn can be chosen as the default browser. It's requested with the *Default browser entitlement request* form linked from Apple's "Preparing your app to be the default web browser" page. Apple's conditions: the app declares the `http` and `https` schemes in its Info.plist, doesn't use `UIWebView`, and claims no Universal Links. If granted, Apple adds the browser app-installation entitlement too, and the same entitlement lets WebKit offer passkeys in Cairn. Add the entitlement and the scheme declaration in the same release.

**Screenshots:** 6.9-inch (1320 × 2868), at least 3. The `store-screenshots` workflow makes them (see below).

## Android (Google Play Console)

**App name** [30]: Cairn Browser

**Short description** [80]: Your Cairn spaces on your phone, with a login per space and ads blocked.

**Full description** [4000]:

> Cairn Browser is the phone half of Cairn, a free and open-source browser for Mac, Windows and Linux. It brings the spaces you set up on your computer to your phone: the same favorites, pinned tabs and folders, with a separate login for each space. The School space signs in to your school account and the Personal space to yours, side by side.
>
> On the computer, turn on Sync through Google Drive. On the phone, choose Google Drive and the same account. Cairn keeps two small files in a hidden folder that only it can see; it never sees the rest of your Drive. You can also read the files from a folder you already sync, or start without a computer.
>
> What you get:
> • Spaces with favorites, pinned tabs and folders
> • Separate logins per space, and private tabs that save nothing
> • Ads and trackers blocked with Ghostery's open-source engine, with a switch per site
> • Reader mode, find on page, text size, and the desktop version of a site
> • Copy an APA or MLA citation of the page you're reading
> • Sites that belong to a space open there, and spaces can follow a timetable
> • History on your phone only, with suggestions as you type
> • English and Spanish
>
> Pages run on GeckoView, the engine of Firefox for Android. No account, no Cairn server, no telemetry. The code is public at github.com/manavpurswani/cairn-browser.

**Category:** Communication (where Play lists browsers). Tags: Browser, Privacy.

**Contact details:** contact@cairnbrowser.com and https://cairnbrowser.com/.

**Ads:** No.

**App access:** all functionality is available without special access. Add the same note as the App Store review notes, with "Start without a computer" as the button name.

**Content rating (IARC):** category *All other app types*. Answer No to violence, sexuality, language, controlled substances and gambling. Answer Yes to *users can access unrestricted internet content*, which Play notes on the listing as "Unrestricted internet". The questionnaire sets the rating.

**Target audience:** 18 and over. A lower band brings in Play's Families rules, which a general-purpose browser doesn't fit, even though Cairn collects nothing from anyone.

**Data safety:**
- *Does your app collect or share any of the required user data types?* **No.**
- Why: nothing reaches the developer. Google Drive sign-in runs in Google Play services, and the two files go to the user's own Drive at the user's request, which Play doesn't count as sharing. Filter lists, Mozilla's security lists and Safe Browsing are downloads that carry nothing about the user.
- *Is all data encrypted in transit?* Yes (HTTPS only for Drive and the lists).
- *Can users request deletion?* There's no account and nothing held by the developer. Uninstalling removes everything; Drive's "Manage apps" removes the hidden folder.

**Permissions:** camera, microphone and location are runtime permissions requested only when a page asks; none of them needs a Play declaration form. No background location, no SMS, no call log, no all-files access, no `QUERY_ALL_PACKAGES`.

**Releases:**
1. A new personal developer account must run a **closed test with at least 12 testers for 14 days** before it can publish. Start this as early as possible; it's the longest wait.
2. Upload the bundle from `./gradlew :app:bundleRelease` signed with the upload key (`CAIRN_ANDROID_*`). Use Play App Signing.
3. Add the SHA-1 of **Play's app signing key** (Play Console, App integrity) to the Android OAuth client in Google Cloud too, or Drive sign-in fails for store installs.

**Graphics:** in `docs/store/`, made by `node scripts/store-graphics.mjs` (a headless browser, no window): `play-icon.png` (512 × 512, 32-bit, the iPhone's full-bleed icon; Play rounds the corners itself) and `feature-graphic.png` (1024 × 500, opaque, from `feature-graphic.html` with real screenshots). Phone screenshots, 2 to 8, come from the `store-screenshots` workflow. When the app's look changes, run the workflow, copy its `1-spaces.png` and `2-page.png` over `docs/store/android-*.png`, and render again.

## Google Cloud (Drive sync)

- One project, OAuth consent screen *External*, app name "Cairn Browser", logo, home page and privacy URL as above, authorized domain `cairnbrowser.com`.
- Scopes: `drive.appdata` (non-sensitive, Google's recommended scope for app folders), plus `openid` and `email` for the desktop's "signed in as". Non-sensitive scopes need only brand verification, no security assessment.
- Until the consent screen is published and verified, only the test users listed on it can sign in. Publish it before the store releases.
- Clients: *Desktop app* (id and secret into the `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` repo secrets) and *Android* (package `com.cairnbrowser.android` with the debug, upload and Play signing SHA-1s, one client each).

## Desktop

The desktop apps don't go through a store. What's left before launch:
- **Mac:** Developer ID signing and notarization once the Apple account exists. Until then each build asks for the keychain password once.
- **Windows:** code signing, so SmartScreen stops warning. Azure Trusted Signing is the cheapest route for an individual. After that, a winget manifest is a small step.
- **Linux:** nothing required. Flathub is optional later.

## Screenshots

The `store-screenshots` workflow (run it by hand from the Actions tab) runs the UI tests on a 6.9-inch iPhone simulator and a Pixel-sized emulator with real pages, and uploads the screenshots as an artifact. Check each one before uploading: nothing personal, nothing that implies a site endorses Cairn.
