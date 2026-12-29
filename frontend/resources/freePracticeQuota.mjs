export const REGISTRATION_CHECKS_LABEL = 'Sign in to unlock 3 more free checks';
export function freeChecksLabel(account) {
    if (account?.status !== 'free' || !Number.isFinite(account.freeChecksRemaining)) return '';
    if (account.freeChecksRemaining <= 0) return '';
    return `${account.freeChecksRemaining} free ${account.freeChecksRemaining === 1 ? 'check' : 'checks'} left`;
}
export function canUnlockRegistrationChecks(account) {
    return account?.status === 'free' && !account.email && account.freeChecksRemaining === 0;
}
