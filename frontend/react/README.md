# GoodLang native wrapper

This Expo app embeds a self-contained production build of `../web` in a native WebView. It preserves the website's local storage, cookie-consent UI, Google Analytics, and Meta Pixel behavior.

The status-bar inset stays outside the WebView on every route so tab changes do not resize its frame. The embedded document uses a zero top safe-area inset to avoid double padding. The mobile practice page owns a bounded exercise screen with separate prompt and answer scrollers. It sends `goodlang:practice-screen` messages to the wrapper: iOS keyboard avoidance resizes the WebView, and native WebView scrolling is disabled for this screen to prevent focus from panning the whole page. The visible frame height is exposed as `--native-viewport-height`. The full KeyboardAvoidingView frame, minus the top inset, is exposed as `--native-full-viewport-height`: practice content fits the visible frame while tab navigation stays anchored to the full screen behind the keyboard. Other pages keep ordinary native scrolling.

Use the web `reloadApp()` service for document refreshes (including language changes). Its `goodlang:reload` message remounts the bundled HTML while restoring the current route, query, and hash. Calling `window.location.reload()` inside the HTML-backed WebView can load the hosted website instead. Retries and iOS content-process recovery also remount the bundle. Local storage and account cookies remain in the shared WebView data store.

Run the embedded reload regression checks with `node --test test/embeddedReload.test.mjs` from this directory.

It targets Expo SDK 57, matching the current Expo Go client, and requires Node.js 22.13 or newer.

On iOS, App Tracking Transparency is requested before the WebView loads. If tracking is denied, the embedded website will not initialize Meta Pixel. Its regular cookie-consent choice is still required before any web analytics initialize.

## Run

```sh
npm install
npm start
```

`npm start`, `npm run ios`, and `npm run android` rebuild `src/generated/webBundle.js` automatically. To refresh only the embedded website, run:

```sh
npm run sync:web
```

The native build targets `https://api.goodlang.app` for API requests. Override it for a test build with `GOODLANG_API_BASE_URL` when running `npm run sync:web`.

To test local backend changes on a phone, keep the phone and Mac on the same Wi-Fi, start the backend on port 3000, and run `npm run start:local`. This builds the embedded app with the Mac's LAN API address before starting Expo. If Expo is already running, use `npm run sync:web:local` and reload the app in Expo. Ordinary `npm start` rebuilds against the production API again; local prompt edits require the local command. Use `GOODLANG_API_BASE_URL` to override the detected address when needed.

The bundle identifiers are `com.beampie.goodlang`. Add an EAS project ID to `app.json` after creating the GoodLang project in the Expo account.

Local HTTP API requests in Expo development builds use React Native networking through the WebView message bridge. This avoids browser mixed-content/local-network blocking while retaining the embedded document's HTTPS origin and existing local storage. The bridge only accepts the API address embedded by the build and forwards HTTP statuses, response bodies, authorization headers and cancellation. Production HTTPS requests continue through the WebView's regular fetch. Run `node --test test/*.test.mjs` for native reload, API target and transport checks.

`sync:web` also generates `src/generated/webViewApiBridge.mjs` in Node. The WebView bootstrap uses that source string because Hermes returns `[bytecode]` from `Function.prototype.toString()` on the phone. After editing the bridge installer, rebuild it with the same `sync:web` command as the embedded website.
