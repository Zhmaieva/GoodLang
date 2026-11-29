import {correctLocalVocabularyTarget, getLocalVocabularyWords, recordObservedVocabulary, recordVocabularyPracticeOutcome} from "./vocabularyService.js";
import {isVocabularyArticle} from "../../../../shared/vocabularyWords.mjs";
import {getVocabularyMastery} from "../../../../shared/vocabularyMastery.mjs";
import {findVocabularyRecord} from "../../../../shared/vocabularyRecords.mjs";
import {getGrammarMastery} from "../../../../shared/grammarMastery.mjs";
import {getGrammarMasteries} from "./grammarService.js";
import {GrammarRule} from "../utils/rules.js";
import {getVocabularyLevelMetadata, hasVocabularyLevelAssessment} from "../../../../shared/vocabularyLevels.mjs";

const STORAGE_KEY = "goodlang_translation_practice_v1";
const GENERATION_RETRY_DELAY = 15 * 60 * 1000;
const GRAMMAR_RULES = new Set(Object.values(GrammarRule));
const wordId = (word, meaning) => `${word}:${meaning}`;

function dueVocabularyRecords(knownWords, now) {
    return knownWords.filter((record) => record.word && !isVocabularyArticle(record.word)
        && (record.definition || record.meaning)?.trim())
        .map((record) => ({...record, mastery: record.mastery ?? getVocabularyMastery(record)}))
        .filter(({mastery}) => mastery.dueAt === null
            // Legacy mistakes may have no dated events yet; their first check is due now.
            ? mastery.status === "needsPractice" : mastery.dueAt <= now);
}

function vocabularyTarget(record) {
    const meaning = record.definition || record.meaning;
    return {id: record.senseId || wordId(record.word, meaning), word: record.word, meaning,
        ...getVocabularyLevelMetadata(record)};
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

export function recordTranslationShown({ id, focus = "grammar", rule, target, sentence }, now = Date.now()) {
    const state = readTranslationPractice();
    const existing = state.recent.find((item) => item.id === id);
    if (existing) return existing.help;
    state.recent = [...state.recent, {
        id, focus, rule: focus === "grammar" ? rule : null,
        targetId: focus === "word" ? target.id : null, sentence, shownAt: now,
    }].slice(-16);
    state.position += 1;
    state.nextFocus = focus === "grammar" ? "word" : "grammar";
    savePractice(state);
}

export function canUseTranslationExercise(exercise, state = readTranslationPractice(), {
    knownWords = getLocalVocabularyWords(), now = Date.now(), fixedRule, rulePool,
} = {}) {
    if (!["grammar", "word"].includes(exercise?.focus)) return false;
    if (exercise.focus === "grammar" && !exercise.rule) return false;
    const due = dueVocabularyRecords(knownWords, now);
    const word = exercise.focus === "word" ? findVocabularyRecord(due, {
        word: exercise.target?.word, senseId: exercise.target?.id, definition: exercise.target?.meaning,
    }) : null;
    if (exercise.focus === "word" && !word) return false;
    const history = exercise.focus === "word" ? word.usageHistory : state.grammar[exercise.rule]?.history;
    // Reopening a completed task would show feedback again while its answer ID is deduplicated.
    if (history?.some((attempt) => attempt.id === exercise.id
        && ["correct", "incorrect", "untested", "seen"].includes(attempt.outcome))) return false;
    const shown = state.recent.find(({ id }) => id === exercise.id);
    if (shown) return state.recent.at(-1)?.id === exercise.id;
    if (exercise.focus === "grammar" && fixedRule !== exercise.rule) {
        const skill = state.grammar[exercise.rule];
        if (skill?.status === "learned" && (skill.dueAt === null || skill.dueAt > now)) return false;
    }
    const nextFocus = rulePool
        ? chooseTranslationTargets({state, rulePool, fixedRule, knownWords, now})?.focus
        : state.nextFocus === "word" && due.length ? "word" : "grammar";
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
    if (task.focus === "word" && result.word) {
        const observed = result.usedWords?.find((item) => item.word === task.target.word);
        const item = recordVocabularyPracticeOutcome(task, result.word, {assisted: assisted || wordHint, now, locale,
            translation: observed?.translation, recordId: observed?.recordId,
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
        }
    }
    const observedWords = (result.meaning === "uncertain" ? [] : result.usedWords || []).filter((item) => task.focus !== "word" || item.word !== task.target.word);
    if (observedWords.length) {
        recordObservedVocabulary(task, observedWords, {assisted, now, locale});
        updated.vocabulary = true;
    }
    if (task.focus === "grammar" && task.rule && result.grammar
        && !state.grammar[task.rule]?.history.some(({id, outcome}) => id === task.id && outcome !== "uncertain")) {
        state.grammar[task.rule] = getGrammarMastery({history: [
            ...(state.grammar[task.rule]?.history ?? []),
            {id: task.id, at: now, sentence: task.sentence, outcome: result.grammar,
                assisted: assisted || grammarHint},
        ]});
        updated.grammar = true;
    }
    if (!assisted && result.meaning !== "uncertain") {
        for (const item of result.otherGrammar ?? []) {
            if (!GRAMMAR_RULES.has(item?.rule) || item.outcome !== "incorrect"
                || (task.focus === "grammar" && item.rule === task.rule)) continue;
            const history = state.grammar[item.rule]?.history ?? [];
            if (history.some(({id, outcome}) => id === task.id && outcome !== "uncertain")) continue;
            state.grammar[item.rule] = getGrammarMastery({history: [...history,
                {id: task.id, at: now, sentence: task.sentence, outcome: "incorrect", assisted: grammarHint || wordHint},
            ]});
            updated.otherGrammar ??= [];
            updated.otherGrammar.push(item.rule);
        }
        for (const item of result.otherWords ?? []) {
            const matching = findVocabularyRecord(getLocalVocabularyWords(locale), {word: item.word, definition: item.meaning});
            const target = vocabularyTarget(matching || {word: item.word, meaning: item.meaning});
            const previous = state.vocabulary[target.id];
            if (previous?.history.some(({ id }) => id === task.id)) continue;
            const observation = recordVocabularyPracticeOutcome({...task, target},
                ["word_fit", "spelling", "omission"].includes(item.kind) ? "incorrect" : "untested", {now, targeted: false, locale, level: item.level});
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
    state = readTranslationPractice(), rulePool, fixedRule, grammarStats = [],
    knownWords = getLocalVocabularyWords(), previous = "", excluded = [], now = Date.now(), random = Math.random,
}) {
    const due = dueVocabularyRecords(knownWords, now).map((record) => ({
        target: vocabularyTarget(record), mastery: record.mastery,
        priorSentences: (record.usageHistory ?? []).slice(-5).reverse().map((attempt) => attempt.sentence).filter(Boolean),
    })).filter(({target}) => !(state.generationDeferrals?.[target.id] > now)
        && !excluded.some((item) => item.focus === "word" && item.target.id === target.id));
    const recentWords = new Set(state.recent.filter(({ targetId }) => targetId).slice(-3).map(({ targetId }) => targetId));
    const recentRules = new Set(state.recent.filter(({ rule }) => rule).slice(-3).map(({ rule }) => rule));
    const pick = (items) => items[Math.floor(random() * items.length)];
    const recentSentences = [...new Set([previous, ...state.recent.slice(-4).reverse().map(({ sentence }) => sentence)].filter(Boolean))];
    const stats = new Map(grammarStats.map((item) => [item.rule, item]));
    const grammar = rulePool.filter((rule) => !fixedRule || rule === fixedRule).map((rule) => {
        const skill = state.grammar[rule] ?? stats.get(rule)?.mastery;
        const needsPractice = skill?.status === "needs practice";
        const reviewDue = skill?.dueAt != null && skill.dueAt <= now;
        const isNew = !skill || skill.status === "not defined";
        return {rule, eligible: Boolean(fixedRule) || needsPractice || reviewDue || isNew,
            priority: needsPractice ? 0 : reviewDue ? 1 : 2,
            reason: needsPractice || reviewDue ? "review" : isNew ? "new" : "consolidate"};
    }).filter(({eligible, rule}) => eligible
        && !excluded.some((item) => item.focus === "grammar" && item.rule === rule));
    const focus = due.length && (state.nextFocus === "word" || !grammar.length) ? "word" : "grammar";
    if (focus === "grammar") {
        const fresh = grammar.filter(({rule}) => !recentRules.has(rule));
        const candidates = fresh.length ? fresh : grammar;
        const priority = Math.min(...candidates.map((item) => item.priority));
        const selected = pick(candidates.filter((item) => item.priority === priority));
        return selected ? {focus, rule: selected.rule, target: null, reason: selected.reason, recentSentences} : null;
    }
    const lexical = due.map(({target, mastery, priorSentences}) => ({
        key: target.id, target, priorSentences, category: "review", weak: mastery.status === "needsPractice",
    }));
    const fresh = lexical.filter(({target}) => !recentWords.has(target.id)
        && !recentWords.has(wordId(target.word, target.meaning)));
    const candidates = fresh.length ? fresh : lexical;
    const weak = candidates.filter((item) => item.weak);
    const selected = pick(weak.length ? weak : candidates);
    return selected ? { focus, rule: null, target: selected.target, reason: "review",
        recentSentences: [...new Set([...selected.priorSentences, ...recentSentences])].slice(0, 5) } : null;
}

export async function requestTranslationExercise(settings, generate, {now = settings.now ?? Date.now()} = {}) {
    const excluded = [];
    let lastError;
    let wordFailed = false;
    for (let attempt = 0; attempt < 3; attempt += 1) {
        // A bad dictionary sense must not exhaust all attempts before grammar gets a turn.
        const practice = chooseTranslationTargets({...settings, excluded, now,
            ...(attempt === 2 && wordFailed ? {knownWords: []} : {})});
        if (!practice) throw lastError ?? Object.assign(new Error("No exercise targets are available."), {
            code: "PRACTICE_QUEUE_EMPTY",
        });
        try {
            const result = await generate(practice);
            const target = result?.exercise?.target;
            if (practice.focus === "word" && result?.exercise?.focus === "word" && typeof target?.word === "string"
                && target.word !== practice.target.word) {
                const corrected = correctLocalVocabularyTarget(practice.target, target, {locale: settings.locale, now});
                if (!corrected) throw Object.assign(new Error("The corrected vocabulary target could not be reconciled."), {code: "AI_PRACTICE_PAIR"});
                settings = {...settings, knownWords: getLocalVocabularyWords(settings.locale)};
                if (!dueVocabularyRecords([corrected], now).length) {
                    excluded.push(practice);
                    wordFailed = true;
                    continue;
                }
            }
            return result;
        } catch (error) {
            if (error.code !== "AI_PRACTICE_PAIR") throw error;
            lastError = error;
            excluded.push(practice);
            if (practice.focus === "word") {
                wordFailed = true;
                const state = readTranslationPractice();
                state.generationDeferrals = Object.fromEntries(Object.entries(state.generationDeferrals ?? {})
                    .filter(([, until]) => until > now).slice(-63));
                state.generationDeferrals[practice.target.id] = now + GENERATION_RETRY_DELAY;
                savePractice(state);
            }
        }
    }
    throw lastError;
}
