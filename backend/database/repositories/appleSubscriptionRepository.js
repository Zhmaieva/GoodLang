import {randomUUID} from 'node:crypto';
import {pool} from '../pool.js';
import {getCampaignExercise} from '../../../shared/campaignExercises.mjs';
import {appleEntitlement, appleBillingError} from '../../core/appleSubscription.js';
import {ACTION_TYPES, SUBSCRIPTION_SENTENCE_ACTIONS} from '../../core/constants.js';
import {projectPaymentEntitlement} from './paymentEntitlementRepository.js';

export async function createApplePurchaseIntent(accountId, productId, sentenceId) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const account = (await client.query('SELECT * FROM accounts WHERE id = $1 FOR UPDATE', [accountId])).rows[0];
        if (!account?.email) throw appleBillingError('SIGN_IN_REQUIRED', 'Sign in before subscribing.', 403);
        if (['paid','attention'].includes(account.status)) throw appleBillingError('SUBSCRIPTION_EXISTS', 'Manage your existing subscription before starting another.', 409);
        const token = randomUUID();
        await client.query(`INSERT INTO apple_purchase_intents(token, account_id, product_id, sentence_id) VALUES($1,$2,$3,$4)`,
            [token, accountId, productId, getCampaignExercise(sentenceId)?.id || null]);
        await client.query('COMMIT'); return {appAccountToken: token, productId};
    } catch (error) {await client.query('ROLLBACK'); throw error;} finally {client.release();}
}

export async function applyAppleSubscription(snapshot, {expectedAccountId, purchaseTransaction, now = Date.now()} = {}) {
    const tx = snapshot.transaction, client = await pool.connect();
    try {
        await client.query('BEGIN');
        const existing = (await client.query(`SELECT account_id, sentence_id FROM apple_subscriptions
            WHERE environment = $1 AND original_transaction_id = $2`, [tx.environment, tx.originalTransactionId])).rows[0];
        const intent = tx.appAccountToken && (await client.query(`SELECT account_id, sentence_id, product_id FROM apple_purchase_intents WHERE token = $1`, [tx.appAccountToken])).rows[0];
        const owner = existing?.account_id || intent?.account_id;
        if (!owner || (intent && (intent.account_id !== owner || intent.product_id !== tx.productId))
            || (expectedAccountId && owner !== expectedAccountId)) {
            throw appleBillingError('APPLE_PURCHASE_ACCOUNT_MISMATCH', 'This App Store subscription belongs to a different GoodLang account.', 409);
        }
        const account = (await client.query('SELECT * FROM accounts WHERE id = $1 FOR UPDATE', [owner])).rows[0];
        if (!account) throw appleBillingError('ACCOUNT_NOT_FOUND', 'Account not found.', 404);
        const lockedExisting = (await client.query(`SELECT account_id, sentence_id, app_account_token FROM apple_subscriptions
            WHERE environment = $1 AND original_transaction_id = $2`, [tx.environment,tx.originalTransactionId])).rows[0];
        if (lockedExisting && lockedExisting.account_id !== owner) throw appleBillingError('APPLE_PURCHASE_ACCOUNT_MISMATCH', 'Subscription ownership could not be verified.', 409);
        const newIntent = intent && tx.appAccountToken !== lockedExisting?.app_account_token;
        const sentenceId = newIntent ? intent.sentence_id : lockedExisting?.sentence_id || null;
        const appAccountToken = tx.appAccountToken || lockedExisting?.app_account_token || null;
        const entitlement = appleEntitlement(snapshot, now);
        const changed = await client.query(`INSERT INTO apple_subscriptions
            (environment, original_transaction_id, account_id, product_id, transaction_id, status, entitled_until,
             expires_at, auto_renew, observed_at, sentence_id, app_account_token)
            VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
            ON CONFLICT(environment, original_transaction_id) DO UPDATE SET
                transaction_id = EXCLUDED.transaction_id, status = EXCLUDED.status, entitled_until = EXCLUDED.entitled_until,
                expires_at = EXCLUDED.expires_at, auto_renew = EXCLUDED.auto_renew, observed_at = EXCLUDED.observed_at,
                sentence_id = EXCLUDED.sentence_id, app_account_token = EXCLUDED.app_account_token
            WHERE apple_subscriptions.account_id = EXCLUDED.account_id AND apple_subscriptions.observed_at <= EXCLUDED.observed_at
            RETURNING original_transaction_id`,
            [tx.environment, tx.originalTransactionId, owner, tx.productId, tx.transactionId, entitlement.status,
                new Date(entitlement.until), new Date(tx.expiresDate), snapshot.renewal.autoRenewStatus === 1,
                new Date(snapshot.observedAt), sentenceId, appAccountToken]);
        // A conflicting ownership claim is never allowed to finish the purchase.
        if (!changed.rows.length && !lockedExisting) throw appleBillingError('APPLE_PURCHASE_ACCOUNT_MISMATCH', 'Subscription ownership could not be verified.', 409);
        const projection = await projectPaymentEntitlement(client, account, new Date(now));
        const purchased = purchaseTransaction || tx;
        let receipt = null;
        let purchaseSentenceId = sentenceId;
        if (purchased.appAccountToken && purchased.appAccountToken !== appAccountToken) {
            const purchaseIntent = (await client.query(`SELECT account_id, sentence_id FROM apple_purchase_intents WHERE token = $1`, [purchased.appAccountToken])).rows[0];
            purchaseSentenceId = purchaseIntent?.account_id === owner ? purchaseIntent.sentence_id : null;
        }
        if (changed.rows.length && entitlement.status !== 'free' && !purchased.revocationDate && purchased.transactionReason === 'PURCHASE'
            && Number.isSafeInteger(purchased.price) && purchased.price > 0 && /^[A-Z]{3}$/.test(purchased.currency || '')) {
            const actions = [ACTION_TYPES.SUBSCRIPTION_PURCHASE];
            if (SUBSCRIPTION_SENTENCE_ACTIONS[purchaseSentenceId]) actions.push(SUBSCRIPTION_SENTENCE_ACTIONS[purchaseSentenceId]);
            await client.query(`INSERT INTO account_log(account_id, action_type, created_at, source_event_id)
                SELECT $1::uuid, action_type, $3::timestamptz, $4::text FROM unnest($2::integer[]) AS action_type
                ON CONFLICT(source_event_id, action_type) WHERE source_event_id IS NOT NULL DO NOTHING`,
                [owner, actions, new Date(purchased.purchaseDate), `apple_transaction:${tx.environment}:${purchased.transactionId}`]);
            receipt = {id: `apple_${tx.environment}_${purchased.transactionId}`, amount: purchased.price / 1000,
                currency: purchased.currency, sentenceId: purchaseSentenceId, provider: 'apple'};
        }
        await client.query('COMMIT'); return {...projection, receipt};
    } catch (error) {await client.query('ROLLBACK'); throw error;} finally {client.release();}
}
