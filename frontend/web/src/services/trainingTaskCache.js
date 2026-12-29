import {normalizeTrainingTask} from "../../../../shared/sentenceFormatting.mjs";
import { emit } from "./events.js";
import {legacyVocabularyTargetCorrection} from "../../../../shared/vocabularyRecords.mjs";
import {getSessionOwner} from "./sessionOwner.js";

const taskCache = new Map();
const pendingFetches = new Map();
const STORAGE_PREFIX = "trainer_task_cache:";
const compatibleKeys = (key) => key.includes("|type:0|mode:translations|")
    ? ["", "combined", "gaps"].map((mode) => key.replace("|mode:translations|", `|mode:${mode}|`)) : [];
const readOwner = () => {
    try {return getSessionOwner(localStorage.getItem("token") || "");} catch {return "";}
};
let owner = readOwner();
function ensureOwner() {
    const current = readOwner();
    if (current !== owner) {
        taskCache.clear();
        pendingFetches.clear();
        owner = current;
    }
    return current;
}

export function isTrainingTask(task) {
    return Boolean(task?.textToTranslate && (task.exercise?.focus === "word"
        ? task.exercise.target?.word && !legacyVocabularyTargetCorrection(task.exercise.target) : task.rules?.length > 0));
}

function emitCacheUpdate() {
    emit("trainingTaskCacheUpdate", { pendingKeys: getPendingTrainingTaskKeys() });
}

export function buildTrainingTaskCacheKey({
                                              scope,
                                              level = "",
                                              ruleId = "",
                                              taskType = 0,
                                              taskMode = "",
                                              locale = "",
                                          }) {
    const parts = [
        "trainer-task-v21",
        `scope:${scope || "level"}`,
        `level:${level || ""}`,
        `rule:${ruleId || ""}`,
        `type:${Number(taskType) || 0}`,
        // Translation and combined both display the same translation task.
        `mode:${Number(taskType) === 0 ? "translations" : taskMode || ""}`,
        `locale:${locale || ""}`,
    ];

    return parts.join("|");
}

export function getCachedTrainingTask(key) {
    if (!key) return null;
    ensureOwner();
    for (const candidate of [key, ...compatibleKeys(key)]) {
        try {
            const cached = taskCache.get(candidate) || JSON.parse(localStorage.getItem(STORAGE_PREFIX + candidate) || "null");
            const task = normalizeTrainingTask(cached);
            if (!isTrainingTask(task)) continue;
            // Refresh old untouched tasks whose situation was never localized. Preserve drafts/results.
            if (task.exercise?.context && !task.exercise.contextLocale && !task.draftAnswer && !task.feedbackState) {
                taskCache.delete(candidate);
                localStorage.removeItem(STORAGE_PREFIX + candidate);
                continue;
            }
            if (task !== cached) setCachedTrainingTask(candidate, task);
            if (candidate !== key) {
                setCachedTrainingTask(key, task);
                clearCachedTrainingTask(candidate);
            } else taskCache.set(key, task);
            return task;
        } catch {
            // A malformed or unavailable entry does not prevent trying a compatible cache key.
        }
    }
    return null;
}

export function setCachedTrainingTask(key, task) {
    if (!key || !isTrainingTask(task)) return null;
    ensureOwner();
    task = normalizeTrainingTask(task);
    taskCache.set(key, task);

    try {
        localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(task));
    } catch {
        // Cache is best-effort; memory cache still works.
    }

    return task;
}

export function clearCachedTrainingTask(key) {
    if (!key) return;
    ensureOwner();
    for (const candidate of [key, ...compatibleKeys(key)]) {
        taskCache.delete(candidate);
        pendingFetches.delete(candidate);
        try {
            localStorage.removeItem(STORAGE_PREFIX + candidate);
        } catch {
            // ignore
        }
    }
}

export function getPendingTrainingTaskKeys() {
    ensureOwner();
    return [...pendingFetches.keys()];
}

export function prefetchTrainingTask(key, fetcher) {
    if (!key || typeof fetcher !== "function") return Promise.resolve(null);
    const requestOwner = ensureOwner();

    const cached = getCachedTrainingTask(key);
    if (cached) return Promise.resolve(cached);

    const pending = pendingFetches.get(key);
    if (pending) return pending;

    const promise = Promise.resolve()
        .then(() => ensureOwner() === requestOwner && pendingFetches.get(key) === promise ? fetcher() : null)
        .then((task) => ensureOwner() === requestOwner && pendingFetches.get(key) === promise ? setCachedTrainingTask(key, task) : null)
        .catch((error) => {
            if (error?.code === "PRACTICE_QUEUE_EMPTY") throw error;
            console.error(error);
            return null;
        })
        .finally(() => {
            if (pendingFetches.get(key) === promise) pendingFetches.delete(key);
            emitCacheUpdate();
        });

    pendingFetches.set(key, promise);
    emitCacheUpdate();
    return promise;
}
