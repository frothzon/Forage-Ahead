# Forage Ahead mobile builds

Both apps use `com.forageahead.arpg`. The shop opens from the coin button in the in-game HUD. The desktop and browser versions hide it.

| Product | Store ID | Effect |
| --- | --- | --- |
| Heart Elixir | `forage_heart` | +10 maximum health for all adventures |
| Spring Elixir | `forage_spring` | +10 maximum energy for all adventures |

Both products are non-consumable. Localized prices come from the platform store. If pricing is missing, the affected purchase button stays disabled and Retry store is available. The game checks ownership on startup, when the shop opens, on app resume and after purchases. Restore purchases requests a fresh store sync. Ownership is separate from save data. A completed optional video adds 25 gold to the active adventure and saves it.

## Build modes

Use Node 24 with the locked npm dependencies and install the project's normal assets before building. Use JDK 21 and Android SDK 36 on Windows, and the Drunk Yeti Limited team in Xcode on VM 112.

- `npm run build` and `npm run test:shop` select the ad SDK's test mode. Use this mode for local play. Run `npx cap copy android` or `npx cap copy ios` to copy that output into a native project.
- `npm run build:store` selects the studio's real ad units. Run `node tests/e2e/shop.mjs --store` against this output to check the store configuration with simulated native responses. This harness makes no billing or ad requests.
- For store builds, follow the store build command with `npx cap copy android` and `npx cap copy ios`. Run Capacitor sync after native dependency changes. The Android manifest reads the app ID from `src/core/mobileAds.json`. Keep the corresponding iOS app ID in `ios/App/App/Info.plist` aligned with that file.
- Increment Android versionCode and both Xcode CURRENT_PROJECT_VERSION entries before uploading another build. Keep the store version and product IDs stable for updates.

## Windows signing

In `android`, run `./gradlew.bat :app:bundleRelease --no-daemon --max-workers=1`. Run `./scripts/Sign-Android.ps1 -Output <new-aab-path>` in PowerShell 7 from the project root. Use the original signing workstation account, JAVA_HOME and the existing protected upload key. The initialization flag is only for a brand new application. Keep all signing files outside the checkout.

## VM 112

Use the iOS project with the matching Swift package lockfile and copied web assets. The prepared VM staging folder contains `ios`, the required native modules, package checkouts and `apple-release.sh`. The script's iOS action produces an unsigned archive, then requests automatic App Store signing using the VM's ExportStore.plist. If export reports No Accounts, check Apple Accounts in Xcode, open the archive in Organizer and select the Drunk Yeti Limited team. Verify the build number, bundle ID and device families before distribution. App Review is a separate action.

During the unsigned archive step, Xcode can add linker-signed placeholders to the Google Mobile Ads and User Messaging Platform privacy bundles. The iOS release script prepares those arm64 placeholders for Apple distribution signing and keeps both privacy manifests. For a local export, unpack the IPA into a fresh directory and run `codesign --verify --deep --strict --all-architectures Payload/App.app` from that directory. Confirm the app and each framework have the correct bundle identifier and Apple Distribution team. Upload the same verified IPA and check the Build Uploads status in TestFlight.

## Verification

Run `npm test -- --maxWorkers=3 --minWorkers=1`. While dist still contains the exact store build, use Python 3.11 or newer to run `python scripts/verify-mobile.py <signed.aab> <archive.xcarchive.zip>`. It checks the native configuration, plugin registration, shop assets and the packaged HTML and JavaScript against dist. Check signing and store processing separately.

For device acceptance, use test accounts and authorized test placements. Check localized prices, cancellation, deferred approval, purchase, relaunch, reinstall, restore and refund. Check consent and privacy options, loss of connectivity, early video close, and a single 25-gold payout on completion. Verify the saved balance after relaunch. Keep the products inactive until a separate decision to enable them. The two AdMob app records must be linked to the correct store listings when those become available. Check AdMob readiness and the studio's privacy messaging before release.

## Android 1.0 (5)

Settings links to https://www.drunkyetistudio.com/privacy/forage-ahead/. Open the Island shop and tap Free preview to try Heart Elixir and Spring Elixir in play for two minutes. Reopen the shop to end the preview early. It is repeatable without billing, sign-in or an ad. Purchased benefits never stack with the preview. Temporary capacity is excluded from saves and expires on reset or loading an adventure. The iOS build 4 already in TestFlight predates these changes.

Use the store build for release and the native mocks for automated testing. A completed optional video grants 25 gold to the active adventure. Verify the app on a physical test device with Google test ads and Play license testing before relying on live ad delivery or purchase confirmations.
