import {pool} from '../pool.js';
import {ACTION_TYPES} from '../../core/constants.js';
import {FREE_PRACTICE_WINDOW_SECONDS, freePracticeLimit, freePracticeQuota} from '../../core/freePracticeLimits.js';
export async function readFreePracticeQuota(accountId, account, db = pool, now = Date.now()) {
    if (account?.status && account.status !== 'free') return {quota: freePracticeQuota(account, [], now), timestamps: []};
    const {rows} = await db.query(`SELECT created_at FROM account_log
        WHERE account_id = $1 AND action_type = $2 AND created_at > $3
        ORDER BY created_at DESC LIMIT $4`,
        [accountId, ACTION_TYPES.TRANSLATION_CALL, new Date(now - FREE_PRACTICE_WINDOW_SECONDS * 1000), freePracticeLimit(account)]);
    const timestamps = rows.map(row => row.created_at);
    return {quota: freePracticeQuota(account, timestamps, now), timestamps};
}
