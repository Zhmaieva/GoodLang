import {normalizePracticeSentence} from "./vocabularyMastery.mjs";
import {getGrammarVariants, normalizeGrammarVariants} from "./grammarVariants.mjs";

export const GRAMMAR_MASTERY_VERSION = 3;
const REVIEW_INTERVAL = 14 * 86400000;
const OUTCOMES = new Set(["correct", "incorrect", "untested", "uncertain", "seen"]);

export function grammarAnswerMetadata(answer = {}) {
    const variants = normalizeGrammarVariants(answer.variants, answer.rule);
    return {
        ...(variants.length ? {variants} : {}),
        ...(typeof answer.practiceId === "string" && answer.practiceId.trim()
            ? {practiceId: answer.practiceId.trim().slice(0, 200)} : {}),
        ...(typeof answer.sentence === "string" && answer.sentence.trim()
            ? {sentence: answer.sentence.trim().slice(0, 2000)} : {}),
        ...(typeof answer.assisted === "boolean" ? {assisted: answer.assisted} : {}),
    };
}

function normalizeAttempt(item, id = item?.id) {
    if (!item || typeof item !== "object") return null;
    const at = new Date(item.occurredAt ?? item.at ?? item.date).getTime();
    if (!Number.isFinite(at)) return null;
    const outcome = OUTCOMES.has(item.outcome) ? item.outcome
        : Number.isFinite(item.score) ? (item.score === 100 ? "correct" : "incorrect") : "uncertain";
    return {id: String(id ?? `legacy:${at}:${outcome}`), at, outcome,
        sentence: String(item.sentence ?? ""), assisted: item.assisted === true,
        ...grammarAnswerMetadata({variants: ["correct", "incorrect"].includes(outcome) ? item.variants : []})};
}

function reconcileGrammarHistory({history = [], answers = []} = {}) {
    const entries = new Map();
    const represented = new Set();
    const put = (attempt) => {
        if (!attempt) return;
        const prior = entries.get(attempt.id);
        // A correction or stale sync must not replace a completed exercise's result.
        const resolved = prior && prior.outcome !== "uncertain" ? prior : attempt;
        const variants = normalizeGrammarVariants([...(prior?.variants || []), ...(attempt.variants || [])]);
        entries.set(attempt.id, {...resolved, assisted: prior?.assisted === true || attempt.assisted,
            ...(variants.length ? {variants} : {})});
    };
    for (const item of Array.isArray(history) ? history : []) put(normalizeAttempt(item));
    const linked = new Set();
    for (const answer of Array.isArray(answers) ? answers : []) {
        let attempt = normalizeAttempt(answer, answer?.practiceId ?? `answer:${answer?.id ?? answer?.date}`);
        if (!attempt) continue;
        if (!answer.practiceId && !entries.has(attempt.id)) {
            // Old score rows and local exercises used different IDs. Reconcile them once,
            // keeping the real sentence and assistance instead of inventing a second try.
            const match = [...entries.values()].filter((item) => !linked.has(item.id)
                && !item.id.startsWith("answer:") && item.outcome === attempt.outcome
                && (!attempt.sentence.trim() || normalizePracticeSentence(attempt.sentence) === normalizePracticeSentence(item.sentence))
                && Math.abs(item.at - attempt.at) < 2000)
                .sort((a, b) => Math.abs(a.at - attempt.at) - Math.abs(b.at - attempt.at))[0];
            if (match) {
                linked.add(match.id);
                attempt = {...match, assisted: match.assisted || attempt.assisted,
                    variants: normalizeGrammarVariants([...(match.variants || []), ...(attempt.variants || [])])};
            }
        }
        if (!attempt.sentence.trim() && !answer.practiceId) {
            // Scores predating sentence tracking can only be distinguished by answer ID.
            attempt.sentence = `Legacy answer ${attempt.id}`;
        }
        represented.add(attempt.id);
        put(attempt);
    }
    return {history: [...entries.values()].sort((a, b) => a.at - b.at || a.id.localeCompare(b.id)), represented};
}

export function mergeGrammarHistory(record) {
    return reconcileGrammarHistory(record).history;
}

export function getMissingGrammarAnswers({rule, level = null, ...record}) {
    const {history, represented} = reconcileGrammarHistory(record);
    return history.filter((attempt) => !represented.has(attempt.id)
        && ["correct", "incorrect"].includes(attempt.outcome)).map((attempt) => ({
        id: `grammar:${rule}:${attempt.id}`, rule, level,
        score: attempt.outcome === "correct" ? 100 : 0,
        date: new Date(attempt.at).toISOString(), deviceId: null,
        practiceId: attempt.id, sentence: attempt.sentence, assisted: attempt.assisted,
        ...grammarAnswerMetadata({...attempt, rule}),
    }));
}

function singleMastery(history) {
    let hadMistake = false;
    let learnedAt = null;
    let reviewedAt = null;
    let dueAt = null;
    let lastIndependent;
    const sentences = new Set();
    for (const attempt of history) {
        const {at, outcome, assisted} = attempt;
        const sentence = normalizePracticeSentence(attempt.sentence);
        if (outcome === "incorrect") {
            hadMistake = true;
            learnedAt = null;
            reviewedAt = null;
            dueAt = at;
            sentences.clear();
            if (sentence) sentences.add(sentence);
            lastIndependent = attempt;
            continue;
        }
        if (assisted || outcome === "seen") {
            if (sentence) sentences.add(sentence);
            continue;
        }
        if (outcome !== "correct" || !sentence || sentences.has(sentence)) continue;
        sentences.add(sentence);
        if (learnedAt !== null && (dueAt === null || at < dueAt)) continue;
        lastIndependent = attempt;
        if (learnedAt === null) {
            learnedAt = at;
            // A first-pass success completes the rule; only recovery from a mistake needs a review.
            dueAt = hadMistake ? at + REVIEW_INTERVAL : null;
        } else {
            reviewedAt = at;
            dueAt = null;
        }
    }
    const successfulUses = learnedAt === null ? 0 : reviewedAt === null ? 1 : 2;
    return {version: GRAMMAR_MASTERY_VERSION,
        status: learnedAt !== null ? "learned" : hadMistake ? "needs practice" : "not defined",
        learnedAt, reviewedAt, dueAt, successfulUses, stage: successfulUses, lastIndependent, history};
}

export function getGrammarMastery(record = {}) {
    const history = mergeGrammarHistory(record);
    const definitions = getGrammarVariants(record.rule);
    if (!definitions.length) return singleMastery(history);
    const variants = definitions.map((definition) => {
        const attempts = history.flatMap((attempt) => {
            const evidence = normalizeGrammarVariants(attempt.variants, record.rule).find(({id}) => id === definition.id);
            return evidence ? [{...attempt, outcome: evidence.outcome}] : [];
        });
        return {...definition, ...singleMastery(attempts),
            tested: attempts.some(({assisted, outcome}) => outcome === "incorrect" || (!assisted && outcome === "correct"))};
    });
    const learned = variants.filter(({status}) => status === "learned").length;
    const tested = variants.filter((variant) => variant.tested).length;
    const complete = learned === variants.length;
    const legacy = singleMastery(history.filter((attempt) => !normalizeGrammarVariants(attempt.variants, record.rule).length));
    // Unclassified old results retain their statistics but cannot prove every part of a broad rule.
    const classifiedAt = Math.max(-Infinity, ...history.filter((attempt) => !attempt.assisted
        && normalizeGrammarVariants(attempt.variants, record.rule).length).map(({at}) => at));
    const legacyPending = legacy.status === "needs practice" && (!complete || legacy.lastIndependent.at >= classifiedAt);
    const weak = variants.some(({status}) => status === "needs practice") || legacyPending;
    const due = variants.map(({dueAt}) => dueAt).filter((value) => value !== null);
    const independent = variants.map(({lastIndependent}) => lastIndependent).filter(Boolean).sort((a, b) => b.at - a.at)[0];
    return {version: GRAMMAR_MASTERY_VERSION, status: weak ? "needs practice" : complete ? "learned"
        : tested || legacy.status === "learned" ? "in progress" : "not defined",
        coverage: {tested, learned, total: variants.length}, variants,
        legacyReview: complete && legacyPending,
        learnedAt: complete ? Math.max(...variants.map(({learnedAt}) => learnedAt)) : null,
        reviewedAt: complete ? Math.max(0, ...variants.map(({reviewedAt}) => reviewedAt || 0)) || null : null,
        dueAt: due.length ? Math.min(...due) : null,
        successfulUses: complete ? Math.min(...variants.map(({successfulUses}) => successfulUses)) : 0,
        stage: learned, lastIndependent: independent || legacy.lastIndependent, history};
}
