import {pool} from '../pool.js';
import {ACTION_TYPES, SUBSCRIPTION_SENTENCE_ACTIONS} from '../../core/constants.js';
import {getSubscriptionCheckoutPurchase} from '../../core/subscriptionCheckoutStatus.js';

// Called only for signature-verified Stripe checkout webhooks. One SQL statement
// makes the generic/sentence pair atomic; the index deduplicates all retry events
// for the same checkout, including completed + async_payment_succeeded deliveries.
export async function recordSubscriptionPurchase(session, {db = pool, occurredAt = new Date()} = {}) {
    const purchase = getSubscriptionCheckoutPurchase(session);
    const accountId = session?.client_reference_id || session?.metadata?.accountId;
    if (!purchase) return [];
    if (!accountId) throw new Error('Paid subscription checkout has no account reference');
    const actions = [ACTION_TYPES.SUBSCRIPTION_PURCHASE];
    const sentenceAction = purchase.sentenceId && SUBSCRIPTION_SENTENCE_ACTIONS[purchase.sentenceId];
    if (sentenceAction) actions.push(sentenceAction);
    const {rows} = await db.query(`
        INSERT INTO account_log (account_id, action_type, created_at, source_event_id)
        SELECT $1::uuid, action_type, $3::timestamptz, $4::text
        FROM unnest($2::integer[]) AS action_type
        ON CONFLICT (source_event_id, action_type) WHERE source_event_id IS NOT NULL DO NOTHING
        RETURNING action_type
    `, [accountId, actions, occurredAt, `stripe_checkout:${purchase.id}`]);
    return rows.map(row => row.action_type);
}
