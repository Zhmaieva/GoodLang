export const FREE_PRACTICE_WINDOW_SECONDS = 24 * 3600;
export const GUEST_FREE_CHECKS = 5;
export const MEMBER_FREE_CHECKS = 8;
export const freePracticeLimit = account => account?.email ? MEMBER_FREE_CHECKS : GUEST_FREE_CHECKS;
export function freePracticeQuota(account, timestamps = [], now = Date.now()) {
    if (account?.status && account.status !== 'free') return {allowed: true, waitTimeSeconds: 0,
        freeChecksLimit: null, freeChecksRemaining: null, freeCheckAvailableAt: null};
    const limit = freePracticeLimit(account), windowMs = FREE_PRACTICE_WINDOW_SECONDS * 1000;
    const recent = timestamps.map(value => new Date(value).getTime()).filter(time => time > now - windowMs && time <= now).sort((a,b) => b-a);
    const remaining = Math.max(0, limit - recent.length);
    const availableAt = remaining ? null : recent[limit - 1] + windowMs;
    return {allowed: remaining > 0, waitTimeSeconds: availableAt ? Math.max(0, Math.ceil((availableAt-now)/1000)) : 0,
        freeChecksLimit: limit, freeChecksRemaining: remaining, freeCheckAvailableAt: availableAt};
}
export function publicFreePracticeQuota(quota) {
    return Object.fromEntries(['freeChecksLimit','freeChecksRemaining','freeCheckAvailableAt']
        .filter(key => quota && Object.hasOwn(quota,key)).map(key => [key,quota[key]]));
}
