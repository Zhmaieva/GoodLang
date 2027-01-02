import {subscriptionPlan} from './subscriptionPlan.js';
export const appleProductId = (plan = 'monthly') => subscriptionPlan(plan) === 'yearly'
    ? process.env.APPLE_IAP_YEARLY_PRODUCT_ID || 'app.goodlang.yearly'
    : process.env.APPLE_IAP_MONTHLY_PRODUCT_ID || process.env.APPLE_IAP_PRODUCT_ID || 'app.goodlang.monthly';
export const appleProductIds = () => [...new Set([appleProductId('monthly'), appleProductId('yearly'), process.env.APPLE_IAP_PRODUCT_ID].filter(Boolean))];
export const appleBundleId = () => process.env.APPLE_IAP_BUNDLE_ID || 'app.goodlang';
export const appleBillingError = (code, message, status = 400) => Object.assign(new Error(message), {code, status});

export function appleEntitlement(snapshot, now = Date.now()) {
    const {transaction: tx, renewal = {}, status} = snapshot;
    if (tx.revocationDate || status === 5) return {status: 'free', until: tx.expiresDate};
    if (status === 4 && renewal.gracePeriodExpiresDate > now) return {status: 'attention', until: renewal.gracePeriodExpiresDate};
    if (status === 1 && tx.expiresDate > now) return {status: renewal.autoRenewStatus === 0 ? 'attention' : 'paid', until: tx.expiresDate};
    return {status: 'free', until: tx.expiresDate};
}
export function assertAppleTransaction(tx, {productId, productIds = [productId], bundleId, environment}) {
    if (tx.bundleId !== bundleId || !productIds.includes(tx.productId) || tx.environment !== environment
        || tx.type !== 'Auto-Renewable Subscription' || !/^\d+$/.test(tx.transactionId || '')
        || !/^\d+$/.test(tx.originalTransactionId || '') || !Number.isSafeInteger(tx.expiresDate)
        || !Number.isSafeInteger(tx.purchaseDate)) {
        throw appleBillingError('APPLE_TRANSACTION_INVALID', 'The App Store transaction does not match this subscription.');
    }
}
