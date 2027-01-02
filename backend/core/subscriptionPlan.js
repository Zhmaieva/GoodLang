export function subscriptionPlan(plan = 'monthly') {
    if (!['monthly', 'yearly'].includes(plan)) {
        throw Object.assign(new Error('Choose a monthly or yearly subscription.'), {status: 400, code: 'INVALID_SUBSCRIPTION_PLAN'});
    }
    return plan;
}

export function stripeSubscriptionPrice(plan, env = process.env) {
    const selected = subscriptionPlan(plan);
    const price = selected === 'yearly' ? env.STRIPE_YEARLY_PRICE_ID : env.STRIPE_MONTHLY_PRICE_ID;
    if (!price?.trim()) {
        throw Object.assign(new Error('This subscription is temporarily unavailable. Please try again later.'), {status: 503, code: 'SUBSCRIPTION_NOT_CONFIGURED'});
    }
    return price.trim();
}
