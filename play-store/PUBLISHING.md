# Publishing StegoVault on Google Play

What is already done in the repo:
- Targets Android 16 (API level 36), which Google Play requires for new apps.
- Real launcher icon (adaptive, with a themed/monochrome layer), not the stock Android lock.
- Release signing reads an upload key from `android/keystore.properties` (local) or CI secrets.
- `.github/workflows/release-aab.yml` builds a signed Android App Bundle (AAB, the file Play wants).
- Privacy policy page: `public/privacy-policy.html` (published by the Pages workflow).
- Store text: `play-store/store-listing.md`; graphics: `play-store/graphics/`.

## 1. Create your upload key (once, keep it forever)

Run in PowerShell (it asks you for the passwords; choose strong ones):

```powershell
& "C:\Program Files\Java\jdk-21\bin\keytool.exe" -genkeypair -v -keystore D:\stego\stegovault-upload.jks -alias upload -keyalg RSA -keysize 4096 -validity 10000 -dname "CN=StegoVault"
```

Back the `.jks` file and its passwords up somewhere safe (not in git). With Play App Signing
Google holds the real signing key, so a lost upload key can be reset, but it takes days.

## 2. Give the key to GitHub Actions

Encode the keystore:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("D:\stego\stegovault-upload.jks")) | Set-Clipboard
```

In GitHub: repo -> Settings -> Secrets and variables -> Actions -> New repository secret:

| Secret | Value |
|---|---|
| `STEGOVAULT_KEYSTORE_BASE64` | paste the clipboard |
| `STEGOVAULT_KEYSTORE_PASSWORD` | keystore password |
| `STEGOVAULT_KEY_ALIAS` | `upload` |
| `STEGOVAULT_KEY_PASSWORD` | key password |

Then Actions -> "Build StegoVault Play Store bundle (AAB)" -> Run workflow. Download the
artifact: `app-release.aab` (upload this) and `mapping.txt` (upload as the deobfuscation file).
Each run gets a higher version code automatically (the run number).

## 3. Google Play Console account

1. Sign up at https://play.google.com/console (one-time USD 25 fee, identity verification).
2. Personal accounts created after November 2023 must run a **closed test with at least
   12 testers for 14 days in a row** before they can apply for production. Organisation
   accounts (needs a D-U-N-S number) skip this.

## 4. Create the app

Create app -> name "StegoVault", default language, App, Free. Then fill in "Set up your app":

| Section | Answer |
|---|---|
| Privacy policy | https://sivaeee786.github.io/Privacy-with-images/privacy-policy.html (fill in `CONTACT_EMAIL` in the page first) |
| App access | All functionality available without special access |
| Ads | No ads |
| Content rating | Questionnaire, category "Utility, Productivity, Communication or Other"; answer No to everything -> rated Everyone |
| Target audience | 18+ (keeps you out of the Families policy) |
| Data safety | Does the app collect or share user data? **No**. (No internet permission, everything stays on the device.) |
| Government app / Financial features / Health | No / None / None |
| News app | No |
| Store listing | Text from `store-listing.md`, icon + feature graphic from `graphics/`, 2–8 phone screenshots |

Screenshots: take them on a phone (Power + Volume down) showing the hide screen, capacity,
and extracted-file preview. 1080 x 1920 or similar portrait works.

## 5. Release

1. Testing -> Internal testing -> Create release -> accept **Play App Signing** -> upload
   `app-release.aab` -> add your own Google account as a tester -> roll out. Install from the
   opt-in link and check the app works.
2. Testing -> Closed testing -> same bundle -> add 12+ testers (email list or Google Group) ->
   keep it running 14 days (personal accounts only).
3. Dashboard -> Apply for production -> answer the questions -> Production -> Create release
   -> roll out. Review usually takes a few days.

## Updating later

Run the AAB workflow again with a new version name; upload the new bundle to the track.
