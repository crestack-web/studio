# Busmo Crew — iOS app

A native iOS shell (Capacitor 7, Swift Package Manager) that opens https://busmo.io/crew.
The web app is the product; this wraps it so it can ship on TestFlight and the App Store.

- App ID: `io.busmo.crew` · Name: **Busmo Crew**
- Loads `https://busmo.io/crew?source=ios` (see `capacitor.config.json`)
- Microphone permission text is set for Talk; portrait only
- Adds `BusmoCrewApp` to the user agent so the web app hides its "Get the app" card
- `www/index.html` is the offline fallback screen

## Today, without an Apple Developer account

Customers install Busmo Crew from Safari: open busmo.io/crew → Share → **Add to Home Screen**.
The Crew home shows a "Get the Busmo Crew app" card that walks them through it.

## When you have an Apple Developer account ($99/year)

You can build in the cloud without a Mac using Capawesome Cloud (Ionic's recommended Appflow replacement):

1. Enroll at developer.apple.com/programs and create the App ID `io.busmo.crew`.
2. Create a Distribution certificate (.p12) and an App Store provisioning profile for that App ID.
3. In Capawesome Cloud: create an app, connect `crestack-web/studio`, set the app root to `mobile/`,
   upload the certificate + profile, and run an iOS **App Store** build.
4. Upload the build to App Store Connect (Capawesome can do this) and invite testers in TestFlight.

On a Mac instead: `cd mobile && npm install && npx cap sync ios && npx cap open ios`, then Archive in Xcode.

## Before App Store review

- Google sign-in does not work inside an app web view (Google blocks it). Use email sign-in in the app,
  or add native Sign in with Apple / Google before submitting. Apple also requires Sign in with Apple
  if the app offers other social sign-ins.
- Apple can reject apps that are "just a website" (guideline 4.2). Plan native touches before review:
  push notifications, offline screen (included), haptics, share sheet.
- You need a privacy policy URL (busmo.io/privacy) and an account-deletion option in the app.
