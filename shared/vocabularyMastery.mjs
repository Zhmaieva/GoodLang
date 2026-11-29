export const VOCABULARY_MASTERY_VERSION = 3;
const DAY = 86400000;
const REVIEW_INTERVAL = 14 * DAY;
const OUTCOMES = new Set(["correct", "incorrect", "untested", "uncertain", "seen"]);

export function normalizePracticeSentence(value) {
    return String(value ?? "").toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function mergeVocabularyHistory(...histories) {
    const entries = new Map();
    for (const history of histories) {
        for (const item of Array.isArray(history) ? history : []) {
            if (!item || typeof item !== "object") continue;
            const time = new Date(item.occurredAt ?? item.at).getTime();
            if (!Number.isFinite(time)) continue;
            const outcome = OUTCOMES.has(item.outcome) ? item.outcome
                : typeof item.correct === "boolean" ? (item.correct ? "correct" : "incorrect") : "uncertain";
            const id = String(item.id ?? `legacy:${time}:${outcome}:${item.sentence ?? ""}`);
            const prior = entries.get(id);
            // Neutral observations must not erase confirmed use when corrected records or device histories merge.
            const latest = prior && ((outcome === "uncertain" && prior.outcome !== "uncertain")
                || (["untested", "seen"].includes(outcome) && ["correct", "incorrect"].includes(prior.outcome))) ? prior : item;
            const resolvedOutcome = latest === prior ? prior.outcome : outcome;
            const assisted = item.assisted === true || prior?.assisted === true;
            entries.set(id, {
                id, outcome: resolvedOutcome, occurredAt: latest === prior ? prior.occurredAt : new Date(time).toISOString(),
                sentence: String(latest.sentence ?? ""), assisted,
                targeted: latest.targeted === true,
                ...(!assisted && ["correct", "incorrect"].includes(resolvedOutcome)
                    ? {correct: resolvedOutcome === "correct"} : {}),
            });
        }
    }
    return [...entries.values()].sort((a, b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt)
        || a.id.localeCompare(b.id));
}

export function getVocabularyMastery(record = {}) {
    // Older records can retain confirmed mistakes without a dated usage history.
    let hadMistake = Number(record.mistakeCount ?? record.previousMistakes) > 0
        || Boolean(record.lastMistakeAt && Number.isFinite(new Date(record.lastMistakeAt).getTime()));
    let successfulUses = 0;
    let learnedAt = null;
    let dueAt = null;
    let reviewedAt = null;
    let lastIndependent;
    const sentences = new Set();
    for (const attempt of mergeVocabularyHistory(record.usageHistory)) {
        if (attempt.assisted) continue;
        const at = Date.parse(attempt.occurredAt);
        const sentence = normalizePracticeSentence(attempt.sentence);
        if (attempt.outcome === "incorrect") {
            hadMistake = true;
            successfulUses = 0;
            learnedAt = null;
            dueAt = at;
            reviewedAt = null;
            sentences.clear();
            if (sentence) sentences.add(sentence);
            lastIndependent = {outcome: "incorrect", at, sentence: attempt.sentence};
        }
        if (attempt.outcome !== "correct" || !attempt.targeted || !sentence || reviewedAt !== null
            || sentences.has(sentence) || (dueAt !== null && at < dueAt)) continue;
        sentences.add(sentence);
        lastIndependent = {outcome: "correct", at, sentence: attempt.sentence};
        successfulUses += 1;
        if (learnedAt === null) {
            learnedAt = at;
            dueAt = at + REVIEW_INTERVAL;
        } else {
            reviewedAt = at;
            dueAt = null;
        }
    }
    return {
        version: VOCABULARY_MASTERY_VERSION,
        status: learnedAt !== null ? "learned" : hadMistake ? "needsPractice" : "inProgress",
        successfulUses, learnedAt, dueAt, reviewedAt,
        reviewStep: reviewedAt !== null ? 1 : 0, lastIndependent,
    };
}
