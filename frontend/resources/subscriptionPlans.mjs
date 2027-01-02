import {USD_MONTHLY_SUBSCRIPTION_PRICE, USD_YEARLY_SUBSCRIPTION_PRICE} from '../../shared/subscriptionPricing.mjs';
export const SUBSCRIPTION_CHECKOUT_ENABLED = true;
export const SUBSCRIPTION_PLANS = Object.freeze([
    Object.freeze({id: 'monthly', label: 'Monthly', amount: USD_MONTHLY_SUBSCRIPTION_PRICE, price: '$5.99', period: 'month'}),
    Object.freeze({id: 'yearly', label: 'Yearly', amount: USD_YEARLY_SUBSCRIPTION_PRICE, price: '$39.99', period: 'year', badge: 'Save 44%'}),
]);
export const DEFAULT_SUBSCRIPTION_PLAN = 'yearly';
export function subscriptionLabel(account) {
    const interval = account?.billingInterval || account?.subscriptionInterval || account?.planInterval;
    return ['year', 'yearly', 'annual'].includes(interval) ? 'Yearly subscription'
        : ['month', 'monthly'].includes(interval) ? 'Monthly subscription' : 'Active subscription';
}
