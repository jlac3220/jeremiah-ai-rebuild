# Jeremiah on iPhone: TestFlight only (owner, Dec 13 2026)

"I'm def not ready for full release… can it be updated easy?" This sets up a real iPhone app for the owner and invited testers through Apple's TestFlight. Nothing is released on the App Store.

## How it works

- `app/ios/` is a Capacitor shell (Capacitor 9, Swift Package Manager). Bundle ID `app.jeremiah.mobile`, name "Jeremiah", icon and splash from the brand flame.
- The app opens a website (`server.url` in `app/capacitor.config.json`), chosen each time the build runs. Point it at the preview link and every push to the preview shows up in the app with no new build and no Apple review.
- A new build is needed only for native changes: the icon, permissions, the app name, new phone features.
- The microphone prompt reads: "Jeremiah listens when you tap the flame, so you can talk with him and practice Scripture out loud."

## Owner steps, once (all in a browser)

1. Join the Apple Developer Program at developer.apple.com/programs (about $99 a year). Note your **Team ID** (Membership details).
2. In App Store Connect, under Apps, use + then New App: platform iOS, name "Jeremiah", bundle ID `app.jeremiah.mobile` (register it under Certificates, Identifiers & Profiles, then Identifiers, if it isn't offered), SKU `jeremiah-ios`.
3. In App Store Connect, under Users and Access, then Integrations, then App Store Connect API, create a key with the **App Manager** role. Download the `.p8` file (it can be downloaded only once) and note the **Key ID** and **Issuer ID**.
4. In GitHub, open the repo, then Settings, then Secrets and variables, then Actions, and add four repository secrets:
   - `APPLE_TEAM_ID`: the Team ID
   - `APP_STORE_CONNECT_KEY_ID`: the Key ID
   - `APP_STORE_CONNECT_ISSUER_ID`: the Issuer ID
   - `APP_STORE_CONNECT_KEY_P8`: the whole text of the `.p8` file, including the BEGIN and END lines

## Making a build

1. Claude starts a build by pushing a tag named `ios-build-N` (GitHub's Run workflow button only appears for workflows on the default branch). The app opens the site in `app/capacitor.config.json` (`server.url`), set to the preview link the owner gives.
2. When it finishes (about 15 to 25 minutes), Apple processes the build (5 to 30 minutes).
3. Install the TestFlight app on the iPhone. In App Store Connect, open the app, then TestFlight, add yourself under Internal Testing, and accept the email invite.

Each run uses GitHub's macOS minutes. On a private repo these count ten times against the monthly free minutes, so build only for native changes.

## Known before the first build

- **Owner passkey inside the app:** WebAuthn inside an app's web view needs the app and the website linked (an Associated Domains entitlement plus an `apple-app-site-association` file on the site). Both need the Team ID, so they come after step 1. Until then, owner-only Live features (the flame call, Live Practice) may ask for verification that the app can't complete. Use Safari for those.
- **Live voice:** the microphone and WebRTC work in iOS web views; this still needs a real test on the phone.
