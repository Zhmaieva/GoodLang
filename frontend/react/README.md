# GoodLang for iOS and Android

An Expo / React Native application built with native `View`, `Text`, `TextInput`, `Pressable`, `FlatList`, `ScrollView`, and `Modal` components. There is no embedded website, WebView, browser message bridge, HTML renderer, or web bundle in the application.

## Run

Use Node 22.13 or newer (the project `.nvmrc` pins Node 22.22):

```sh
cd frontend/react
nvm install
nvm use
npm ci
npm start
```

Open the project in an Expo Go client compatible with **Expo SDK 57**, or use a development build. This migration retains the existing SDK and bundle identifiers (`com.beampie.goodlang`).

```sh
npm run ios      # Requires Xcode and an iOS simulator or device
npm run android  # Requires Android Studio / SDK and an emulator or device
```

`npm start` regenerates only the shared learning logic and bundled teaching content; it does not build the website. `npx expo start` can also run the checked-in generated files directly. After editing shared rules or web learning services, run `npm run generate` before starting Expo directly.

## API configuration

Mobile builds temporarily use `http://192.168.0.15:3000` in both development and release. Keep the phone on the same local network as that server. This explicit target takes precedence over the Metro host. Native networking calls the existing authenticated endpoints directly. An explicit API override takes precedence over the default; to use production, set `GOODLANG_API_BASE_URL=https://api.goodlang.app` when starting or building.

For a phone and Mac on the same Wi-Fi, start the backend on port 3000 and run:

```sh
npm run start:local
```

This selects the Mac's private LAN address. To select an API explicitly:

```sh
GOODLANG_API_BASE_URL=http://192.168.0.15:3000 npm start
# Android emulator → host Mac:
GOODLANG_API_BASE_URL=http://10.0.2.2:3000 npm start
```

`EXPO_PUBLIC_API_BASE_URL` is also supported. API addresses are public configuration; API keys belong on the backend. The temporary server has an explicit HTTP exception in native configuration and the release API check; other release endpoints require HTTPS. Rebuild the native app after changing its native networking configuration. A phone cannot reach the Mac through `localhost`.

## Screens and behavior

- Native language onboarding, including all 27 supported source languages and search.
- Practice, hints, animated skeletons, checking, highlighted corrections, natural alternatives, and native pronunciation.
- Native Grammar and Vocabulary catalogues, CEFR filters, weak filters, search, rule previews, word details, and full grammar explanations with native text and horizontally scrolling tables.
- Profile, language, plan, email code sign-in, two-step email change, legal documents, and font/icon licenses.
- Existing Source Serif 4 / Inter typography, green accents, neutral surfaces, and Ionicons. Fonts and content are bundled for offline display.
- Safe-area and keyboard handling, Android hardware back, reduced-motion support, and accessible native controls.
- `goodlang://rule/PAST_SIMPLE`, `goodlang://vocabulary`, and advertising links such as `goodlang://practice/phone-battery`. HTTPS app links additionally require the website's Apple/Android domain-association files to match the signed application.

Drafts, the current result, review history, and vocabulary persist in native storage. Navigating away during a check does not cancel it or request another exercise. One next exercise can be prepared after feedback; errors do not trigger repeated AI requests. Returning to a checked exercise or reopening the app does not score it a second time.

Account tokens use Expo SecureStore (iOS Keychain / Android secure storage), separate from progress. Native data is partitioned by API and account. Signed-in subscriptions and cloud progress use the existing server synchronization rules. Unsaved-device-storage failures remain visible and can be retried.

### Existing installations and billing

The former wrapper used WebView-local storage. The new native app cannot read that browser store. It does not erase it, but local-only guest history and drafts are not automatically imported. Sign in with the same GoodLang email to restore cloud-synchronized progress; do not uninstall an existing installation if its local-only data is still needed.

Plan selection and pricing are native. Existing subscription management opens the server's secure billing portal in the OS browser (Safari / Android Custom Tabs). New subscriptions use authenticated POST /payments/create-checkout-session with client=native, then open the returned Stripe hosted checkout URL without a GoodLang website sign-in. Restart/redeploy the backend to enable the native checkout response; web requests retain embedded checkout. The app refreshes account status after checkout closes and when returning to the foreground. This does not add StoreKit / Google Play Billing. No tracking SDK or web analytics is initialized by the native app.

## Shared learning logic

`npm run generate` bundles the existing pure learning services and shared modules into `src/generated/learning.mjs`. It adapts their synchronous storage calls to a hydrated native store and binds server synchronization to the native API client. Mastery, scheduling, phrasal-verb policy, evidence handling, scoring, and catalogue levels therefore use the existing algorithms.

The same command converts the trusted teaching material into `src/generated/content.json`: text runs, lists, examples, and table cells. These render as native components. Generated files are committed so Expo/Metro can start without bundling the web application. There are no runtime imports from `frontend/web`.

## Checks

```sh
npm test
npm run check
npm run export:ios
npm run export:android
```

The tests stub network requests and use native host components for UI interactions on both platform paths. They cover storage ordering/recovery, session initialization, POST payloads, cancellation/timeouts, result/draft restoration, duplicate submissions, stale responses, tab navigation, rule/profile dialogs, and accepted-feedback suppression. Tests do not call AI or modify production accounts.

Platform exports validate Metro resolution, native JS/Hermes bundles, and font assets. They do not replace testing an installed app on iOS and Android, especially keyboard behavior, SecureStore, email authentication, billing redirects, deep links, and upgrades from the previous wrapper.

### Native frog animation

The checking overlay uses one transparent atlas with native-driver transforms. It retains the original 69-frame timing at 22 fps, starts after image loading, and stops in the background or with Reduce Motion enabled. Rebuild the atlas after changing the shared source PNGs with `npm run generate:frog`. The generated PNG and metadata are committed; startup does not regenerate them. The web animation still uses its existing source assets.
