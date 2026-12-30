import {pool} from '../pool.js';
import {ACTION_TYPES} from '../../core/constants.js';

export function stripeAccountStatus(status, previous = 'free') {
    if (['active','trialing'].includes(status)) return 'paid';
    if (['past_due','unpaid','incomplete','cancellation_requested'].includes(status)) return previous === 'free' ? 'free' : 'attention';
    return 'free';
}
// Both providers project onto the existing account statuses. Retain the current
// Stripe provider while that subscription is live; don't silently migrate it.
export async function projectPaymentEntitlement(client, account, now = new Date()) {
    const {rows} = await client.query(`SELECT status, entitled_until FROM apple_subscriptions
        WHERE account_id = $1 AND status IN ('paid','attention') AND entitled_until > $2
        ORDER BY (status = 'paid') DESC, entitled_until DESC LIMIT 1`, [account.id, now]);
    const apple = rows[0], stripe = account.stripe_entitlement_status
        || stripeAccountStatus(account.stripe_subscription_status, account.payment_provider === 'stripe' ? account.status : 'free');
    let status = account.status, provider = account.payment_provider, until = null;
    if (provider === 'stripe' && stripe !== 'free') status = stripe;
    else if (apple) {status = apple.status; provider = 'apple'; until = apple.entitled_until;}
    else if (account.stripe_subscription_status) {status = stripe; provider = account.stripe_customer_id ? 'stripe' : provider;}
    else if (provider === 'apple') status = 'free';
    await client.query(`UPDATE accounts SET status = $2, payment_provider = $3, subscription_expires_at = $4 WHERE id = $1`,
        [account.id, status, provider, until]);
    if (status !== account.status) await client.query(`INSERT INTO account_log(account_id, action_type) VALUES($1,$2)`,
        [account.id, status === 'paid' ? ACTION_TYPES.UPDATE_ACCOUNT_STATUS_TO_PAID
            : status === 'attention' ? ACTION_TYPES.UPDATE_ACCOUNT_STATUS_TO_ATTENTION : ACTION_TYPES.UPDATE_ACCOUNT_STATUS_TO_FREE]);
    return {oldStatus: account.status, newStatus: status, paymentProvider: provider, expiresAt: until};
}
export async function reconcileExpiredAppleEntitlement(accountId) {
    const {rows} = await pool.query(`SELECT id FROM accounts WHERE id = $1 AND payment_provider = 'apple'
        AND subscription_expires_at <= NOW()`, [accountId]);
    if (!rows.length) return;
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const account = (await client.query('SELECT * FROM accounts WHERE id = $1 FOR UPDATE', [accountId])).rows[0];
        if (account) await projectPaymentEntitlement(client, account);
        await client.query('COMMIT');
    } catch (error) {await client.query('ROLLBACK'); throw error;} finally {client.release();}
}
