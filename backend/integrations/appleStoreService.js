import {readFileSync} from 'node:fs';
import {AppStoreServerAPIClient, Environment, SignedDataVerifier} from '@apple/app-store-server-library';
import {appleBillingError, appleProductId, appleBundleId, assertAppleTransaction} from '../core/appleSubscription.js';

let cached;
export function createAppleStoreGateway({client, verifier, productId, bundleId, environment, now = Date.now}) {
    async function verify(signed) {
        let tx;
        try {tx = await verifier.verifyAndDecodeTransaction(signed);} catch {
            throw appleBillingError('APPLE_SIGNATURE_INVALID', 'Apple could not verify this transaction.');
        }
        assertAppleTransaction(tx, {productId, bundleId, environment}); return tx;
    }
    return {productId, environment, verify,
        async notification(signed) {
            try {return await verifier.verifyAndDecodeNotification(signed);} catch {
                throw appleBillingError('APPLE_SIGNATURE_INVALID', 'Apple could not verify this notification.');
            }
        },
        async current(tx) {
            // Query Apple every time; an old valid signed purchase cannot restore
            // access after expiration/refund. Never trust a client-supplied status.
            const observedAt = now();
            const response = await client.getAllSubscriptionStatuses(tx.transactionId);
            const item = response.data?.flatMap(group => group.lastTransactions || [])
                .find(item => item.originalTransactionId === tx.originalTransactionId);
            if (!item?.signedTransactionInfo || !item.signedRenewalInfo) {
                throw appleBillingError('APPLE_STATUS_UNAVAILABLE', 'Subscription verification is temporarily unavailable.', 502);
            }
            const transaction = await verify(item.signedTransactionInfo);
            const renewal = await verifier.verifyAndDecodeRenewalInfo(item.signedRenewalInfo);
            if (transaction.originalTransactionId !== tx.originalTransactionId
                || renewal.originalTransactionId !== tx.originalTransactionId
                || ![1,2,3,4,5].includes(item.status)) {
                throw appleBillingError('APPLE_TRANSACTION_INVALID', 'Subscription verification did not match the purchase.');
            }
            if (item.status !== 5 && !transaction.revocationDate
                && (transaction.purchaseDate < tx.purchaseDate || transaction.expiresDate < tx.expiresDate)) {
                throw appleBillingError('APPLE_STATUS_UNAVAILABLE', 'Apple is still updating the subscription. Please try restoring purchases shortly.', 502);
            }
            return {transaction, renewal, status: item.status, observedAt};
        },
    };
}
export function getAppleStoreGateway() {
    if (cached) return cached;
    const env = process.env;
    if (env.APPLE_IAP_ENABLED !== '1' || !env.APPLE_IAP_ISSUER_ID || !env.APPLE_IAP_KEY_ID
        || !env.APPLE_IAP_PRIVATE_KEY_PATH?.endsWith('.p8')) {
        throw appleBillingError('APPLE_BILLING_NOT_CONFIGURED', 'App Store subscriptions are not available yet.', 503);
    }
    const environment = env.APPLE_IAP_ENVIRONMENT || Environment.PRODUCTION;
    if (![Environment.PRODUCTION, Environment.SANDBOX].includes(environment)) {
        throw appleBillingError('APPLE_BILLING_NOT_CONFIGURED', 'Invalid App Store environment configuration.', 503);
    }
    if (env.NODE_ENV === 'production' && environment !== Environment.PRODUCTION) {
        throw appleBillingError('APPLE_BILLING_NOT_CONFIGURED', 'Sandbox purchases require a separate non-production backend.', 503);
    }
    const roots = ['AppleIncRootCertificate.cer','AppleRootCA-G2.cer','AppleRootCA-G3.cer']
        .map(name => readFileSync(new URL(`./apple-roots/${name}`, import.meta.url)));
    const bundleId = appleBundleId(), appAppleId = Number(env.APPLE_IAP_APP_ID || '6853754993');
    const verifier = new SignedDataVerifier(roots, true, environment, bundleId, appAppleId);
    const client = new AppStoreServerAPIClient(readFileSync(env.APPLE_IAP_PRIVATE_KEY_PATH, 'utf8'),
        env.APPLE_IAP_KEY_ID, env.APPLE_IAP_ISSUER_ID, bundleId, environment);
    cached = createAppleStoreGateway({client, verifier, productId: appleProductId(), bundleId, environment});
    return cached;
}
