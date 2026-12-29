import {getSessionOwner} from "./sessionOwner.js";

// A route owns the view, while the session owns an already submitted check.
const checks = new Map();
export const evaluationOwner = () => getSessionOwner(localStorage.getItem("token") || "");
const keyFor = cacheKey => JSON.stringify([evaluationOwner(), cacheKey]);
export function getTrainingEvaluation(cacheKey, exerciseId) {
    const check = checks.get(keyFor(cacheKey));
    return check?.exerciseId === exerciseId ? check : null;
}
export function startTrainingEvaluation(cacheKey, exerciseId, run) {
    const key = keyFor(cacheKey);
    const existing = checks.get(key);
    if (existing?.exerciseId === exerciseId && existing.pending) return existing.promise;
    const check = {exerciseId, pending: true};
    checks.set(key, check);
    check.promise = Promise.resolve().then(run).finally(() => {
        check.pending = false;
        if (checks.get(key) === check) checks.delete(key);
    });
    return check.promise;
}
