// Display-only offers. Checkout stays unavailable until billing supports these plans.
export const SUBSCRIPTION_CHECKOUT_ENABLED = false;
export const SUBSCRIPTION_PLANS = Object.freeze([
    Object.freeze({id: 'monthly', label: 'Monthly', amount: 5.99, price: '$5.99', period: 'month', billing: '$5.99 billed monthly'}),
    Object.freeze({id: 'yearly', label: 'Yearly', amount: 39.99, price: '$39.99', period: 'year', billing: '$39.99 billed yearly', badge: 'Save 44%'}),
]);
export const DEFAULT_SUBSCRIPTION_PLAN = 'yearly';
export function subscriptionLabel(account) {
    const interval = account?.billingInterval || account?.subscriptionInterval || account?.planInterval;
    return ['year', 'yearly', 'annual'].includes(interval) ? 'Yearly subscription'
        : ['month', 'monthly'].includes(interval) ? 'Monthly subscription' : 'Active subscription';
}
