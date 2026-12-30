# iOS App Store subscriptions

New iOS subscriptions use StoreKit through `expo-iap`. Apple processes payment, renewal and cancellation. Web/Android continue to use Stripe. This implementation does not migrate or cancel an existing Stripe subscription, reset its billing date, or change its price. The standard US price is **USD 3.99 per month**, shared with the web account pricing code in `shared/subscriptionPricing.mjs`. Apple supplies localized display prices and exact paid-through dates; the app never calculates a new billing cycle.

## Required configuration

1. In App Store Connect, open GoodLang (`app.goodlang`, Apple ID `6853754993`). Create a subscription group and a **one-month auto-renewable subscription** with product ID `app.goodlang.monthly`. Set the US storefront base price to **USD 3.99**, complete its localization/review information and availability, and accept the Paid Apps agreement and banking/tax requirements. If using another product ID, set `APPLE_IAP_PRODUCT_ID` on the backend. The app reads this ID from the authenticated product endpoint. A wrong US catalog price or non-monthly product blocks purchase rather than silently charging a different price.
2. Obtain an App Store Connect **In-App Purchase key**, its Key ID and Issuer ID. Store the downloaded `.p8` outside the repository. Set the backend variables in `.env.example`, including the explicit path in `APPLE_IAP_PRIVATE_KEY_PATH`, then `APPLE_IAP_ENABLED=1`. No Apple private credentials belong in the app. Public Apple trust-root certificates are bundled in `integrations/apple-roots/`; their source is [Apple PKI](https://www.apple.com/certificateauthority/).
3. Use a separate staging/local backend and database with `APPLE_IAP_ENVIRONMENT=Sandbox` for sandbox testing. Production uses `Production` and never falls back to sandbox. A backend with `NODE_ENV=production` rejects Sandbox configuration. Configure App Store Server Notifications **V2** for each environment at its public HTTPS `/payments/apple/notifications` URL. The endpoint validates Apple's signature; it requires no GoodLang bearer token. No endpoint or App Store settings have been changed by this code work.
4. Apply the `account_log_purchase_source_event` migration if not already present, then `apple_app_store_subscriptions`, before deploying the backend. The migrations retain existing account status and Stripe customer IDs, backfill Stripe provider information, and add account provider/status metadata plus `apple_purchase_intents` and `apple_subscriptions`. Apple-specific values live in those tables, keyed by environment/original transaction ID; Stripe customer data remains in its existing column. These migrations have only been exercised against isolated test databases.
5. Rebuild the native iOS app (`cd frontend/react && npm run ios`). Native StoreKit is not available in Expo Go. Register/enable In-App Purchase for the App ID as needed and use a signed device development/TestFlight build with a sandbox tester. A local Xcode StoreKit configuration isn't accepted by this server's real Apple verification endpoints. Submit the first subscription with the required app version for Apple review. The feature remains unavailable until the product and server credentials are configured; it never falls back to Stripe on iOS.

## Verification and account behavior

The app gets the monthly catalog price from Apple. A signed-in user requests a server-created purchase intent; its UUID is passed to Apple as `appAccountToken`. It permanently binds that purchase and its entry-sentence attribution to the GoodLang account. The app sends the signed StoreKit transaction to `/payments/apple/verify`. The backend uses [Apple's App Store Server Library](https://github.com/apple/app-store-server-library-node), with signature, bundle, product, environment and app checks, then requests the **latest** subscription status from Apple. Replaying a historical signed transaction cannot restore expired or refunded access. Transactions are finished only after successful backend verification.

| Apple state | Existing account status / access |
| --- | --- |
| Active, auto-renew on | `paid` through Apple's expiration date |
| Active, auto-renew off | `attention`, retaining access through that same date |
| Billing grace period | `attention` through Apple's grace-period end |
| Expired or billing retry without grace | `free` |
| Refunded/revoked | `free` immediately |

The existing free-account-to-attention restrictions for Stripe remain in place. Both providers project onto the same account status; a late Stripe cancellation cannot remove an active Apple entitlement. Existing live Stripe billing stays primary and is managed through its existing portal. A new purchase is blocked for an account already holding paid/attention access. Apple original transaction IDs cannot be moved to another GoodLang account by restoring purchases. Family Sharing/account transfer is not implemented.

Notifications reconcile the latest state instead of applying stale notification history. Database updates use account locks and observation ordering to prevent old verification responses from undoing a refund. Authenticated API access also reconciles expired Apple entitlements, so access expires even if the notification was missed. Notifications and restore remain necessary for changes such as refunds before the paid-through date. Expiration/renewal dates come from Apple, without hardcoded 30-day arithmetic.

The paywall includes Restore purchases, native App Store management for Apple accounts, renewal disclosure and links to the existing native Privacy Policy and Terms. Stripe promotions are unchanged; Stripe coupons are not translated into Apple promotional offers. Apple prices/currency come from the user's storefront, so localized amounts may differ from US pricing.

## Analytics

Initial paid Apple purchases write action **700** plus the existing sentence action **710–726** in PostgreSQL, in the same transaction as the entitlement update. The deduplication key is `apple_transaction:<environment>:<transaction ID>`. Renewals extend access without creating another initial-subscription purchase action. The existing reporting query includes both providers.

Meta SDK 18 supports automatic StoreKit purchase events. Keep Meta's automatic in-app purchase logging enabled; the app does **not** manually send a second generic Apple Purchase event. After server confirmation it queues the count-only per-sentence companion event, with a durable local marker. Stripe purchases keep their existing manual revenue event. Meta initialization and sentence events remain tracking-consent gated. Actual Meta capture of StoreKit purchases needs a device test, particularly around timing of consent; neither SDK enqueue nor server recording proves delivery to Meta. Restore does not enqueue a new purchase conversion. Server-side PostgreSQL logging is independent of Meta consent.

## Validation

`cd backend && npm run test:billing` runs verification, ownership, webhook, expiry, provider compatibility, migration and PostgreSQL-engine tests with no real payment or existing database access. `cd frontend/react && npm test` exercises UI, monthly catalog validation, user cancellation, pending approval, receipt verification, restore and transaction completion ordering. A real Sandbox/TestFlight purchase, renewal, cancellation, restore, grace period and refund must still be tested with App Store Connect configuration before release. No production EC2 changes are authorized by this implementation.
