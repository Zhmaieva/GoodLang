import {correctLocalVocabularyTarget, getLocalVocabularyWords, recordObservedVocabulary, recordVocabularyPracticeOutcome} from "./vocabularyService.js";
import {isVocabularyExcluded} from "../../../../shared/vocabularyWords.mjs";
import {getVocabularyMastery} from "../../../../shared/vocabularyMastery.mjs";
import {findVocabularyRecord, legacyVocabularyTargetCorrection, mergeVocabularyRecords} from "../../../../shared/vocabularyRecords.mjs";
import {getGrammarMastery} from "../../../../shared/grammarMastery.mjs";
import {getGrammarMasteries} from "./grammarService.js";
import {GrammarRule, LEVEL_RULES} from "../utils/rules.js";
import {getVocabularyLevelMetadata, hasVocabularyLevelAssessment} from "../../../../shared/vocabularyLevels.mjs";
import {availablePracticalGrammar, grammarPriorityGroup, selectPracticalGrammar} from "../../../../shared/grammarPriorities.mjs";
import {hasUnusedTargetPhrasalVerb} from "./phrasalVerbPractice.js";
import {getGrammarVariants, getGrammarVariant, normalizeGrammarVariants} from "../../../../shared/grammarVariants.mjs";

const STORAGE_KEY = "goodlang_translation_practice_v1";
const GRAMMAR_RULES = new Set(Object.values(GrammarRule));
const wordId = (word, meaning) => `${word}:${meaning}`;

function dueVocabularyRecords(knownWords, now) {
    return mergeVocabularyRecords(knownWords).filter((record) => record.word && !isVocabularyExcluded(record)
        && (record.definition || record.meaning)?.trim())
        .map((record) => ({...record, mastery: getVocabularyMastery(record)}))
        .filter(({mastery}) => mastery.dueAt === null
            // Legacy mistakes may have no dated events yet; their first check is due now.
            ? mastery.status === "needsPractice" : mastery.dueAt <= now);
}

function vocabularyTarget(record) {
    const meaning = record.definition || record.meaning;
    return {id: record.senseId || wordId(record.word, meaning), word: record.word, meaning,
        ...getVocabularyLevelMetadata(record)};
}

function vocabularyCandidates({state, knownWords, phrasalVerbs = [], excluded = [], now}) {
    const available = ({target}) => !(state.generationDeferrals?.[target.id] > now)
        && !excluded.some((item) => item.focus === "word" && item.target.id === target.id);
    const personal = dueVocabularyRecords(knownWords, now).map((record) => ({
        target: vocabularyTarget(record), record, reason: "review", weak: record.mastery.status === "needsPractice",
        priorSentences: (record.usageHistory ?? []).slice(-5).reverse().map((attempt) => attempt.sentence).filter(Boolean),
    })).filter(available);
    if (personal.length) return personal;

    const records = mergeVocabularyRecords(knownWords);
    const seen = new Set();
    return (Array.isArray(phrasalVerbs) ? phrasalVerbs : []).flatMap((entry) => {
        const word = String(entry?.word ?? "").trim().toLowerCase();
        const meaning = String(entry?.meaning ?? "").trim();
        if (!/^[a-z]+(?:[ '-][a-z]+)+$/.test(word) || word.length > 60 || !meaning || meaning.length > 160
            || isVocabularyExcluded(entry) || seen.has(word)) return [];
        seen.add(word);
        const existing = records.filter((record) => record.word.toLowerCase() === word);
        // A known expression keeps its own learning cycle; the catalogue never creates a second one.
        if (existing.some((record) => getVocabularyMastery(record).status !== "inProgress")) return [];
        const record = findVocabularyRecord(existing, {word, definition: meaning})
            || (existing.length === 1 ? existing[0] : null);
        return [{target: record ? vocabularyTarget(record) : {id: wordId(word, meaning), word, meaning},
            record, reason: "new", weak: false, priority: Math.max(1, Number(entry.priority) || 3),
            priorSentences: (record?.usageHistory ?? []).slice(-5).reverse().map((attempt) => attempt.sentence).filter(Boolean),
        }];
    }).filter(available);
}

const empty = () => ({ grammar: {}, vocabulary: {}, recent: [], position: 0, nextFocus: "grammar", generationDeferrals: {} });

export function readTranslationPractice() {
    let state;
    try {
        state = { ...empty(), ...JSON.parse(localStorage.getItem(STORAGE_KEY)) };
    } catch {
        state = empty();
    }
    return {...state, grammar: getGrammarMasteries(undefined, state)};
}

function savePractice(state) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
        // The current exercise remains usable if local storage is unavailable.
    }
}

export function recordTranslationShown({ id, focus = "grammar", rule, variantId, target, sentence }, now = Date.now()) {
    const state = readTranslationPractice();
    const existing = state.recent.find((item) => item.id === id);
    if (existing) return existing.help;
    state.recent = [...state.recent, {
        id, focus, rule: focus === "grammar" ? rule : null, variantId: focus === "grammar" ? variantId : null,
        targetId: focus === "word" ? target.id : null, sentence, shownAt: now,
    }].slice(-16);
    state.position += 1;
    state.nextFocus = focus === "grammar" ? "word" : "grammar";
    savePractice(state);
}

function grammarCandidates({state, rulePool = [], fixedRule, grammarStats = [], excluded = [], now}) {
    const stats = new Map(grammarStats.map((item) => [item.rule, item]));
    return availablePracticalGrammar(rulePool.filter((rule) => !fixedRule || rule === fixedRule).map((rule) => {
        const skill = state.grammar[rule] ?? stats.get(rule)?.mastery ?? getGrammarMastery({rule});
        const parts = (skill.variants || getGrammarVariants(rule).map((part) => ({...part,
            status: skill.status === "in progress" ? "not defined" : skill.status || "not defined", dueAt: skill.dueAt ?? null})))
            .filter(({id}) => !excluded.some((item) => item.focus === "grammar" && item.rule === rule
                && (!item.variantId || item.variantId === id)))
            .map((part) => {
                const weak = part.status === "needs practice" || skill.legacyReview === true;
                const due = part.dueAt != null && part.dueAt <= now;
                const isNew = part.status === "not defined";
                return {...part, eligible: Boolean(fixedRule) || weak || due || isNew,
                    priority: weak ? 0 : due ? 1 : isNew ? 2 : 3};
            }).filter(({eligible}) => eligible);
        const priority = Math.min(...parts.map((part) => part.priority));
        return {rule, eligible: parts.length > 0, priority: skill.status === "needs practice" && priority === 2 ? 0 : priority,
            reason: priority < 2 || skill.status === "needs practice" ? "review" : priority === 2 ? "new" : "consolidate",
            variants: parts.filter((part) => part.priority === priority)};
    }));
}

// Calibration tests each rule once and steps from the last scored target's level.
export function getCalibrationSettings(state = readTranslationPractice()) {
    const levels = Object.keys(LEVEL_RULES);
    const excluded = new Set(state.recent.filter(item => item.focus === "grammar").map(item => item.rule));
    const scores = [];
    for (const [rule, skill] of Object.entries(state.grammar)) {
        const history = skill.history || [];
        if (history.length) excluded.add(rule);
        for (const attempt of history) {
            if (["correct", "incorrect"].includes(attempt.outcome)) scores.push({rule, ...attempt});
        }
    }
    // Incidental grammar scores from the same translation must not move the level twice.
    const shownIds = new Set(state.recent.map(item => item.id));
    const last = state.recent.slice().reverse().map(item =>
        scores.find(score => score.id === item.id && score.rule === item.rule)
    ).find(Boolean) || scores.filter(score => !shownIds.has(score.id)).sort((a, b) => b.at - a.at)[0];
    const previousLevel = last && levels.findIndex(level => LEVEL_RULES[level].includes(last.rule));
    const direction = last?.outcome === "incorrect" ? -1 : 1;
    const desired = last && previousLevel >= 0
        ? Math.max(0, Math.min(levels.length - 1, previousLevel + direction))
        : levels.indexOf("B1");
    const available = levels.map((level, index) => ({
        level, index, rulePool: LEVEL_RULES[level].filter(rule => !excluded.has(rule)),
    })).filter(item => item.rulePool.length);
    available.sort((a, b) => Math.abs(a.index - desired) - Math.abs(b.index - desired)
        || direction * (b.index - a.index));
    return {level: available[0]?.level || levels[desired], rulePool: available[0]?.rulePool || []};
}

export function canUseTranslationExercise(exercise, state = readTranslationPractice(), {
    knownWords = getLocalVocabularyWords(), phrasalVerbs = [], now = Date.now(), fixedRule, ruleOnly = false, rulePool = [...GRAMMAR_RULES], resume = false, displayed = false,
} = {}) {
    if (!["grammar", "word"].includes(exercise?.focus)) return false;
    if (ruleOnly && (exercise.focus !== "grammar" || exercise.rule !== fixedRule)) return false;
    if (exercise.focus === "word" && (typeof exercise.target?.word !== "string" || !exercise.target.word.trim()
        || typeof exercise.target.meaning !== "string" || !exercise.target.meaning.trim())) return false;
    if (exercise.serverSelected) {
        const record = exercise.focus === "word" ? findVocabularyRecord(knownWords, {
            word: exercise.target.word, senseId: exercise.target.id, definition: exercise.target.meaning,
        }) : null;
        const history = exercise.focus === "grammar" ? state.grammar[exercise.rule]?.history || []
            : [...(record?.usageHistory || []), ...(state.vocabulary[exercise.target.id]?.history || [])];
        return !history.some((attempt) => attempt.id === exercise.id
            && ["correct", "incorrect", "untested", "seen"].includes(attempt.outcome));
    }
    if (exercise.focus === "word" && (isVocabularyExcluded(exercise.target) || legacyVocabularyTargetCorrection(exercise.target))) return false;
    const shown = state.recent.find(({id}) => id === exercise.id);
    if (resume && (shown || displayed)) {
        if (exercise.focus === "grammar" && (!GRAMMAR_RULES.has(exercise.rule)
            || (exercise.variantId != null && !getGrammarVariant(exercise.rule, exercise.variantId)))) return false;
        const record = exercise.focus === "word" ? findVocabularyRecord(knownWords, {
            word: exercise.target?.word, senseId: exercise.target?.id, definition: exercise.target?.meaning,
        }) : null;
        const history = exercise.focus === "grammar" ? state.grammar[exercise.rule]?.history || []
            : [...(record?.usageHistory || []), ...(state.vocabulary[exercise.target?.id]?.history || [])];
        // A displayed, unanswered task belongs to this trainer session, even when the queue has changed.
        return !history.some((attempt) => attempt.id === exercise.id
            && ["correct", "incorrect", "untested", "seen"].includes(attempt.outcome));
    }
    if (exercise.focus === "grammar" && (!GRAMMAR_RULES.has(exercise.rule)
        || !getGrammarVariant(exercise.rule, exercise.variantId))) return false;
    const lexical = vocabularyCandidates({state, knownWords, phrasalVerbs, now});
    const probe = {word: exercise.target?.word, senseId: exercise.target?.id, definition: exercise.target?.meaning};
    const word = exercise.focus === "word" ? lexical.find(({target, record}) => record
        ? findVocabularyRecord([record], probe)
        : target.word === probe.word && target.id === probe.senseId && target.meaning === probe.definition) : null;
    if (exercise.focus === "word" && !word) return false;
    const history = exercise.focus === "word" ? word.record?.usageHistory : state.grammar[exercise.rule]?.history;
    // Reopening a completed task would show feedback again while its answer ID is deduplicated.
    if (history?.some((attempt) => attempt.id === exercise.id
        && ["correct", "incorrect", "untested", "seen"].includes(attempt.outcome))) return false;
    if (shown) return state.recent.at(-1)?.id === exercise.id;
    if (exercise.focus === "grammar" && rulePool) {
        const candidates = grammarCandidates({state, rulePool, fixedRule, now});
        const target = candidates.find(({rule}) => rule === exercise.rule);
        if (!target || !target.variants.some(({id}) => id === exercise.variantId)) return false;
        const group = grammarPriorityGroup(target.rule);
        const priority = Math.min(...candidates.filter(({rule}) => grammarPriorityGroup(rule) === group)
            .map(({priority}) => priority));
        if (target.priority > priority) return false;
    }
    if (exercise.focus === "grammar" && fixedRule !== exercise.rule) {
        const skill = state.grammar[exercise.rule];
        if (skill?.status === "learned" && (skill.dueAt === null || skill.dueAt > now)) return false;
    }
    const nextFocus = rulePool
        ? chooseTranslationTargets({state, rulePool, fixedRule, ruleOnly, knownWords, phrasalVerbs, now})?.focus
        : state.nextFocus === "word" && lexical.length ? "word" : "grammar";
    return exercise.focus === nextFocus;
}

export function recordTranslationHelp(id, help) {
    const state = readTranslationPractice();
    const shown = state.recent.find((item) => item.id === id);
    if (!shown) return;
    shown.help = help;
    savePractice(state);
}

export function recordTranslationOutcome(task, result, {
    assisted = false, wordHint = false, grammarHint = false, now = Date.now(), locale = "uk-UA",
} = {}) {
    const state = readTranslationPractice();
    const updated = {};
    if (task.focus === "word") {
        const legacyTarget = legacyVocabularyTargetCorrection(task.target);
        const target = result.target || legacyTarget;
        if (target?.word && target.word !== task.target.word) {
            correctLocalVocabularyTarget(task.target, target, {locale, now});
            task = {...task, target};
            // Older assessments could mark sleep untested while explicitly confirming oversleep.
            if (legacyTarget && result.word === "untested" && result.meaning === "correct"
                && result.usedWords?.some((item) => item.word === target.word)) result = {...result, word: "correct"};
        }
    }
    if (task.focus === "word" && result.word) {
        const observed = result.usedWords?.find((item) => item.word === task.target.word);
        const unusedPhrasalVerb = hasUnusedTargetPhrasalVerb(task, result);
        const item = recordVocabularyPracticeOutcome(task, unusedPhrasalVerb ? "incorrect" : result.word, {assisted: assisted || wordHint, now, locale,
            translation: observed?.translation || result.wordTranslation || task.target.translation, recordId: observed?.recordId,
            level: Object.hasOwn(result, "wordLevel") ? result.wordLevel
                : observed && (!Object.hasOwn(observed, "levelVersion") || hasVocabularyLevelAssessment(observed)) ? observed.level : undefined});
        if (item) {
            if (state.generationDeferrals) delete state.generationDeferrals[task.target.id];
            state.vocabulary[task.target.id] = {
                ...item.mastery, stage: item.mastery.successfulUses, target: task.target,
                history: item.usageHistory.slice(-16).map((entry) => ({
                    ...entry, at: Date.parse(entry.occurredAt),
                })),
            };
            updated.word = true;
            if (unusedPhrasalVerb && !assisted && !wordHint && item.status === "needsPractice") updated.queuedPhrasalVerb = true;
        }
    }
    const observedWords = (result.meaning === "uncertain" ? [] : result.usedWords || []).filter((item) => task.focus !== "word" || item.word !== task.target.word);
    if (observedWords.length) {
        recordObservedVocabulary(task, observedWords, {assisted, now, locale});
        updated.vocabulary = true;
    }
    const grammarResults = new Map();
    if (task.focus === "grammar" && GRAMMAR_RULES.has(task.rule) && result.grammar) {
        grammarResults.set(task.rule, {outcome: result.grammar, assisted: assisted || grammarHint});
    }
    if (!assisted && result.meaning !== "uncertain") {
        for (const item of result.otherGrammar ?? []) {
            if (GRAMMAR_RULES.has(item?.rule) && item.outcome === "incorrect") {
                grammarResults.set(item.rule, {outcome: "incorrect", assisted: grammarHint || wordHint});
            }
        }
        for (const item of result.usedGrammar ?? []) {
            if (GRAMMAR_RULES.has(item?.rule) && item.outcome === "correct" && !grammarResults.has(item.rule)) {
                grammarResults.set(item.rule, {outcome: "correct", assisted: grammarHint || wordHint});
            }
        }
        for (const check of result.grammarChecks ?? []) {
            if (!getGrammarVariant(check?.rule, check.variantId) || !["correct", "incorrect"].includes(check.outcome)) continue;
            const previous = grammarResults.get(check.rule);
            const outcome = previous?.outcome === "incorrect" || check.outcome === "incorrect" ? "incorrect" : "correct";
            grammarResults.set(check.rule, {outcome, assisted: grammarHint || wordHint});
        }
    }
    for (const [rule, evaluation] of grammarResults) {
        const history = state.grammar[rule]?.history ?? [];
        if (history.some(({id, outcome}) => id === task.id && outcome !== "uncertain")) continue;
        const variants = normalizeGrammarVariants((result.meaning === "uncertain" ? [] : result.grammarChecks || [])
            .filter((check) => check.rule === rule).map((check) => ({id: check.variantId, outcome: check.outcome})), rule);
        state.grammar[rule] = getGrammarMastery({rule, history: [...history,
            {id: task.id, at: now, sentence: task.sentence, ...evaluation, ...(variants.length ? {variants} : {})},
        ]});
        if (variants.length) {
            updated.grammarResults ??= {};
            updated.grammarResults[rule] = {outcome: evaluation.outcome, variants};
        }
        if (task.focus === "grammar" && rule === task.rule) updated.grammar = true;
        else if (evaluation.outcome === "incorrect") (updated.otherGrammar ??= []).push(rule);
        else if (evaluation.outcome === "correct") (updated.usedGrammar ??= []).push(rule);
    }
    if (!assisted && result.meaning !== "uncertain") {
        for (const item of result.otherWords ?? []) {
            const matching = findVocabularyRecord(getLocalVocabularyWords(locale), {word: item.word, definition: item.meaning});
            const target = vocabularyTarget(matching || {word: item.word, meaning: item.meaning});
            const previous = state.vocabulary[target.id];
            if (previous?.history.some(({ id }) => id === task.id)) continue;
            const observation = recordVocabularyPracticeOutcome({...task, target},
                ["word_fit", "spelling", "omission"].includes(item.kind) ? "incorrect" : "untested", {
                    now, targeted: false, locale, level: item.level, translation: item.translation,
                });
            if (observation) state.vocabulary[target.id] = {
                ...observation.mastery, stage: observation.mastery.successfulUses, target,
                history: observation.usageHistory.slice(-16).map((entry) => ({...entry, at: Date.parse(entry.occurredAt)})),
            };
        }
    }
    savePractice(state);
    return updated;
}

export function chooseTranslationTargets({
    state = readTranslationPractice(), rulePool = [...GRAMMAR_RULES], fixedRule, ruleOnly = false, grammarStats = [],
    knownWords = getLocalVocabularyWords(), phrasalVerbs = [], previous = "", excluded = [], now = Date.now(), random = Math.random,
}) {
    const lexical = ruleOnly ? [] : vocabularyCandidates({state, knownWords, phrasalVerbs, excluded, now});
    const recentWords = new Set(state.recent.filter(({ targetId }) => targetId).slice(-3).map(({ targetId }) => targetId));
    const recentRules = state.recent.filter(({ rule }) => rule).slice(-3).map(({ rule }) => rule);
    const pick = (items) => items[Math.floor(random() * items.length)];
    const recentSentences = [...new Set([previous, ...state.recent.slice(-4).reverse().map(({ sentence }) => sentence)].filter(Boolean))];
    const grammar = grammarCandidates({state, rulePool, fixedRule, grammarStats, excluded, now});
    const focus = lexical.length && (state.nextFocus === "word" || !grammar.length) ? "word" : "grammar";
    if (focus === "grammar") {
        const selected = selectPracticalGrammar(grammar, {recentRules, random});
        if (!selected) return null;
        const recentVariants = state.recent.filter((item) => item.rule === selected.rule).slice(-3).map((item) => item.variantId);
        const fresh = selected.variants.filter(({id}) => !recentVariants.includes(id));
        const variant = pick(fresh.length ? fresh : selected.variants);
        const seenSentences = [...new Set((state.grammar[selected.rule]?.history || []).slice().reverse()
            .map(({sentence}) => sentence).filter(Boolean))].slice(0, 64);
        return {focus, rule: selected.rule, variantId: variant.id, target: null, reason: selected.reason, recentSentences, seenSentences};
    }
    const weak = lexical.filter((item) => item.weak);
    const priority = Math.min(...lexical.map((item) => item.priority ?? 0));
    const urgent = weak.length ? weak : lexical.filter((item) => (item.priority ?? 0) === priority);
    const fresh = urgent.filter(({target}) => !recentWords.has(target.id)
        && !recentWords.has(wordId(target.word, target.meaning)));
    const selected = pick(fresh.length ? fresh : urgent);
    return selected ? { focus, rule: null, target: selected.target, reason: selected.reason,
        seenSentences: [...new Set((selected.record?.usageHistory || []).slice().reverse()
            .map(({sentence}) => sentence).filter(Boolean))].slice(0, 64),
        recentSentences: [...new Set([...selected.priorSentences, ...recentSentences])].slice(0, 5) } : null;
}

export async function requestTranslationExercise(settings, generate, {now = settings.now ?? Date.now()} = {}) {
    const practice = chooseTranslationTargets({...settings, now});
    if (!practice) throw Object.assign(new Error("No exercise targets are available."), {code: "PRACTICE_QUEUE_EMPTY"});
    // Retry/fallback selection belongs to the server. Never relabel its returned exercise.
    const result = await generate(practice);
    const correction = result?.exercise?.targetCorrection;
    if (correction) correctLocalVocabularyTarget(correction.from, correction.to, {locale: settings.locale, now});
    return result;
}
