import { pool } from '../pool.js';
import { ACTION_TYPES, isSubscriptionPurchaseAction } from '../../core/constants.js';
import {readFreePracticeQuota} from './freePracticeQuota.js';
import {freePracticeQuota} from '../../core/freePracticeLimits.js';

/**
 * Check translation usage limit (race-safe)
 * @param {string} accountId
 * @param {boolean} soft for checking without tracking
 * @returns {Promise<{ allowed: boolean, waitTimeSeconds: number }>}
 */
export async function checkTranslationLimit(accountId, soft = true) {
    if (soft) {
        const {rows} = await pool.query('SELECT email, status FROM accounts WHERE id = $1', [accountId]);
        if (!rows[0]) throw Object.assign(new Error('Account not found'), {status: 401});
        return (await readFreePracticeQuota(accountId, rows[0])).quota;
    }
    // Reserve and record the check together, so concurrent requests cannot spend the same slot.
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const {rows} = await client.query('SELECT email, status FROM accounts WHERE id = $1 FOR UPDATE', [accountId]);
        if (!rows[0]) throw Object.assign(new Error('Account not found'), {status: 401});
        const now = Date.now(), {quota, timestamps} = await readFreePracticeQuota(accountId, rows[0], client, now);
        if (!quota.allowed) {await client.query('COMMIT'); return quota;}
        await client.query('INSERT INTO account_log (account_id, action_type, created_at) VALUES ($1, $2, $3)',
            [accountId, ACTION_TYPES.TRANSLATION_CALL, new Date(now)]);
        const remaining = freePracticeQuota(rows[0], [new Date(now), ...timestamps], now);
        await client.query('COMMIT');
        // This check was admitted even when it consumes the last available slot.
        return {...remaining, allowed: true, usageRecorded: true};
    } catch (error) {await client.query('ROLLBACK'); throw error;}
    finally {client.release();}
}

/**
 * Record a translation usage
 */
export async function recordTranslationUsage(accountId, taskType = 1) {
    const query = `
        INSERT INTO account_log (account_id, action_type, created_at)
        VALUES ($1, $2, $3)
    `;
    const date = new Date();

    if (taskType === 1)
        await recordAction(accountId, ACTION_TYPES.TRANSLATION_CALL_CHOOSE, date);
    else
        await pool.query(query, [accountId, ACTION_TYPES.TRANSLATION_CALL, date]);
}

/**
 * Record a translation usage
 */
export async function recordAction(accountId, actionType) {
    // Generic client telemetry cannot manufacture confirmed purchase events.
    if (isSubscriptionPurchaseAction(actionType)) throw Object.assign(new Error('Purchase actions require payment confirmation'), {status: 400});
    const query = `
        INSERT INTO account_log (account_id, action_type, created_at)
        VALUES ($1, $2, $3)
    `;
    const date = new Date();
    await pool.query(query, [accountId, actionType, date]);
}

/**
 * Get event count for a specific action type and account
 */
export async function getActionCount(accountId, actionType) {
    const query = `
        SELECT COUNT(*)::int AS count
        FROM account_log
        WHERE account_id = $1
          AND action_type = $2
    `;

    const { rows } = await pool.query(query, [accountId, actionType]);
    return rows[0].count;
}

export async function getTranslationCallCountSince(accountId, sinceDate) {
    const query = `
        SELECT COUNT(*)::int AS count
        FROM account_log
        WHERE account_id = $1
          AND action_type = ANY($2::int[])
          AND created_at >= $3
    `;

    const { rows } = await pool.query(query, [
        accountId,
        [ACTION_TYPES.TRANSLATION_CALL, ACTION_TYPES.TRANSLATION_CALL_CHOOSE],
        sinceDate,
    ]);
    return rows[0]?.count ?? 0;
}
