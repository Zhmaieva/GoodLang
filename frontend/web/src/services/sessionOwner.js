const recoveredOwners = new Map();

export function getSessionOwner(token) {
    return recoveredOwners.get(token) || token;
}

export function linkRecoveredSession(previousToken, replacementToken) {
    recoveredOwners.set(replacementToken, getSessionOwner(previousToken));
}
