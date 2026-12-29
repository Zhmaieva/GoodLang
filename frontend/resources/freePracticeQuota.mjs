export const REGISTRATION_CHECKS_LABEL = 'Sign in to unlock 3 more free checks';
export function canUnlockRegistrationChecks(account) {
    return account?.status === 'free' && !account.email && account.freeChecksRemaining === 0;
}
