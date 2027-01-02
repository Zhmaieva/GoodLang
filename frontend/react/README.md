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

Open the project in an Expo Go client compatible with **Expo SDK 57**, or use a development build. The iOS bundle identifier is `app.goodlang`, matching its Apple app record. Android retains `com.beampie.goodlang`.

```sh
npm run ios      # Requires Xcode and an iOS simulator or device
npm run android  # Requires Android Studio / SDK and an emulator or device
```

iOS builds enable the UIKit scene lifecycle through `expo-build-properties` (`ios.enableSceneSupport` in `app.config.js`). This requires Expo 57.0.23 or newer and prevents the immediate “UIScene life cycle is required” launch failure when building with the iOS 27 SDK. Keep this setting enabled while using SDK 57. A native rebuild is required after changing it; an existing TestFlight binary cannot be repaired with a JavaScript update.

## Voice answers

The optional **Speak answer** button uses `expo-speech-recognition` to transcribe English into the existing editable answer. Access to the microphone and speech recognition is requested only after tapping it. Sessions stop on completion, after 30 seconds, on manual editing, on leaving Practice, or when the app enters the background. Checking remains a separate action. GoodLang does not send audio to its backend or persist recordings; the device speech service may require a network connection.

Install dependencies and make a new iOS/Android development or release build to include the native module and permission descriptions. Expo Go and older binaries keep typing available and hide the voice button. A JavaScript-only update cannot add the module. Validate actual recognition and grant/deny flows on physical iOS and Android devices before release.

## Meta analytics on iOS

The SDK configuration uses Meta App ID `1806840787342154`. Copy `.env.example` to `.env` in this directory and set `GOODLANG_META_CLIENT_TOKEN` to that app's **Client Token** from Meta's advanced app settings. Set `GOODLANG_META_ENABLED=1` for an analytics build so a missing token fails configuration. `GOODLANG_META_ENABLED=0` disables analytics; without a token it is disabled by default. Never put a Meta App Secret or account access token in these fields. The client token is embedded in the binary by the native config plugin.

Build with `npm run ios` after configuring the token; adding or changing native SDK configuration requires a fresh native build. Expo Go continues to run with analytics disabled. The Store ID (`6853754993`) and Meta's iOS platform dashboard validation are not inputs to the SDK build. Platform validation is currently pending public App Store availability. Event acceptance must be verified in Meta Events Manager on an installed development build; it has not been confirmed while the platform entry is unsaved.

After the splash screen closes, GoodLang requests iOS tracking permission. Meta initialization, advertiser identifier collection, and automatic install/launch/session events are enabled only when permission is granted. Returning to the foreground rechecks permission without prompting again. Declining permission leaves Meta uninitialized. This implementation deliberately limits Meta analytics to authorized iOS users; Android Meta analytics and custom learning/registration events are not enabled. Analytics failures do not block the app.

### Subscription purchase and sentence attribution

Stripe checkout logs Meta's standard **Purchase** through `logPurchase`, using its actual total and currency. New iOS subscriptions use StoreKit: Meta's native SDK records the generic App Store Purchase automatically, while the app queues only the sentence companion after backend verification, avoiding duplicate revenue. It also includes `campaign_sentence_id` when attributed. A separate count-only event is emitted for the corresponding pre-made sentence, for example `purchase_sentence_phone_battery` or `purchase_sentence_kettle`. All event names are defined from the curated exercises in `src/services/campaignAttribution.mjs`; these companion events do not include another revenue value.

Attribution uses the latest direct `/try/<sentence-id>` or `/practice/<sentence-id>` app-link entry within 30 days. Advancing to the next pre-made sentence does not replace the entry attribution. The entry survives restarts and guest-to-account sign-in; the chosen sentence ID is frozen into Stripe Checkout metadata when checkout is created. This measures the recorded entry associated with a purchase, not proof that the sentence caused it, and does not transfer a web visit's attribution across a new App Store installation.

For Stripe checkout (web/Android), deploy the backend checkout changes together: native session creation returns `sessionId` and records the campaign metadata; authenticated `GET /payments/checkout-status?session_id=...` retrieves the session directly from Stripe, checks account ownership and native subscription mode, and returns a minimal receipt only for a completed, paid, nonzero checkout. Opening checkout, dismissing the browser, trial/zero-price checkouts, failed/pending payments, and merely having paid account access do not generate Purchase. Web checkout behavior is unchanged.

The app persists pending sessions per API/account, checks them after account refresh, startup and foregrounding, and records generic/sentence events independently to prevent repeats during normal retries and restarts. A network or SDK failure can retry later; SDK enqueue is not proof of Meta delivery, and a crash between enqueue and saving the local marker can still cause a duplicate. Subscription renewals, purchases made outside this app checkout, uninstall/reinstall recovery, and purchases whose checkout was never saved on the device require server-side conversion reporting and are not covered here. Device storage and an app return are required for these client events. Consent must be granted before events are queued. Actual delivery still needs an iPhone/Stripe test-mode end-to-end check.

Separately, the signed Stripe webhook records confirmed subscription purchases in PostgreSQL `account_log`: `SUBSCRIPTION_PURCHASE` = **700**, plus one of **710–726** for the entry sentence when checkout metadata contains a known campaign ID. Codes are stable and explicit in `backend/core/constants.js`. Generic server records cover paid web and native subscription checkouts; sentence attribution uses the saved checkout metadata. These internal records do not depend on Meta, device consent, or the purchaser returning to the app. They represent initial paid checkouts, not automatic subscription renewals or no-payment trials. Verified Apple initial purchases use the same action codes and an `apple_transaction:<environment>:<transaction ID>` deduplication key.

Apply migration `account_log_purchase_source_event` from `backend/database/migrations.sql` **before deploying** this backend. It adds nullable `source_event_id` and a partial unique index on `(source_event_id, action_type)`. Both action rows are inserted atomically using `stripe_checkout:<session ID>` as their source, so repeated completed/asynchronous-payment webhooks do not inflate counts. Database failures reject the webhook for Stripe to retry. Enable `checkout.session.async_payment_succeeded` in the Stripe webhook subscription if delayed payment methods are used. Existing event history remains intact, and client telemetry cannot submit these reserved purchase codes. Use `backend/database/analyticsQueries/subscription_purchases.sql` for total/per-sentence counts and the updated `activity_by_email.sql` for named individual actions.

Before release, verify launch/session events and grant/deny/revoke behavior on an iPhone, update the privacy disclosures for the actual integration, and update the website's Apple association file to use your Apple Team ID with `app.goodlang` for universal links. Changing the bundle identifier creates a different installed app from `com.beampie.goodlang`; its local app storage and credentials do not automatically migrate.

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

Plan selection and pricing are native. New iOS subscriptions use StoreKit through `expo-iap`, with monthly (USD 5.99) and yearly (USD 39.99) products matching web/Android US base prices. Apple supplies localized prices and renewal dates. The backend verifies signed transactions and current Apple subscription status before granting access; the app finishes the transaction only after verification. Restore purchases and native App Store management are included. Existing Stripe subscribers keep their current provider and cycle; new web/Android purchases use separate monthly and yearly Stripe Price IDs. See [App Store setup and verification](../../backend/APPLE_SUBSCRIPTIONS.md) for product creation, server key/notifications configuration, migrations, tests and remaining device validation. The feature fails closed until those settings are ready; it does not fall back to Stripe on iOS.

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
