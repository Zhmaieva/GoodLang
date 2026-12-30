import {pool} from '../pool.js';
import {projectPaymentEntitlement, stripeAccountStatus} from './paymentEntitlementRepository.js';

// Keep Stripe's existing status rules while projecting both providers onto
// the shared account status. Late cancellation events cannot remove Apple access.
export async function updateSubscriptionForAccount(accountId, subscription) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const account = (await client.query(`SELECT status, stripe_customer_id, id, payment_provider,
            stripe_subscription_status, stripe_entitlement_status FROM accounts WHERE id = $1 FOR UPDATE`, [accountId])).rows[0];
        if (!account) throw new Error('Account not found');
        account.id = accountId;
        if (subscription.customer_id) account.stripe_customer_id = subscription.customer_id;
        if (!account.payment_provider && account.stripe_customer_id) account.payment_provider = 'stripe';
        const previousStripeStatus = account.stripe_entitlement_status || (account.payment_provider === 'stripe' ? account.status : 'free');
        account.stripe_entitlement_status = stripeAccountStatus(subscription.status, previousStripeStatus);
        account.stripe_subscription_status = subscription.status;
        await client.query(`UPDATE accounts SET stripe_subscription_status = $2,
            stripe_customer_id = COALESCE($3, stripe_customer_id), stripe_entitlement_status = $4 WHERE id = $1`,
            [accountId, subscription.status, subscription.customer_id || null, account.stripe_entitlement_status]);
        const result = await projectPaymentEntitlement(client, account);
        await client.query('COMMIT'); return result;
    } catch (error) {await client.query('ROLLBACK'); throw error;} finally {client.release();}
}
