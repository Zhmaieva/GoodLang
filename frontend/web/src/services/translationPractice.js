import {getLocalVocabularyWords, recordObservedVocabulary, recordVocabularyPracticeOutcome} from "./vocabularyService.js";
import {isVocabularyArticle} from "../../../../shared/vocabularyWords.mjs";
import {getVocabularyMastery} from "../../../../shared/vocabularyMastery.mjs";
import {findVocabularyRecord} from "../../../../shared/vocabularyRecords.mjs";

const STORAGE_KEY = "goodlang_translation_practice_v1";
const DAY = 86400000;
const GRAMMAR_INTERVALS = [1, 3, 7, 14, 30];
const MIX = ["review", "consolidate", "review", "new", "review", "review", "consolidate", "review", "new", "review"];
const LEVELS = ["A1", "A2", "B1", "B2"];
const wordId = (word, meaning) => `${word}:${meaning}`;

function dueVocabularyRecords(knownWords, now) {
    return knownWords.filter((record) => record.word && !isVocabularyArticle(record.word)
        && (record.definition || record.meaning)?.trim())
        .map((record) => ({...record, mastery: record.mastery ?? getVocabularyMastery(record)}))
        .filter(({mastery}) => mastery.dueAt === null
            // Legacy mistakes may have no dated events yet; their first check is due now.
            ? mastery.status === "needsPractice" : mastery.dueAt <= now);
}

function vocabularyTarget(record, level = "A1") {
    const meaning = record.definition || record.meaning;
    return {id: record.senseId || wordId(record.word, meaning), word: record.word, meaning,
        level: LEVELS.includes(record.level) ? record.level : level};
}

const empty = () => ({ grammar: {}, vocabulary: {}, recent: [], position: 0, nextFocus: "grammar" });

export function readTranslationPractice() {
    try {
        return { ...empty(), ...JSON.parse(localStorage.getItem(STORAGE_KEY)) };
    } catch {
        return empty();
    }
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
    knownWords = getLocalVocabularyWords(), now = Date.now(),
} = {}) {
    if (!["grammar", "word"].includes(exercise?.focus)) return false;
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
    const nextFocus = state.nextFocus === "word" && due.length ? "word" : "grammar";
    return exercise.focus === nextFocus;
}

export function recordTranslationHelp(id, help) {
    const state = readTranslationPractice();
    const shown = state.recent.find((item) => item.id === id);
    if (!shown) return;
    shown.help = help;
    savePractice(state);
}

function updateSkill(previous, attempt) {
    const { outcome, assisted, at, sentence } = attempt;
    const history = [...(previous?.history || []), attempt].slice(-16);
    const currentStage = previous?.stage ?? 0;
    const prior = previous?.lastIndependent;
    const distinctReview = !prior || (at - prior.at >= DAY && prior.sentence !== sentence);
    let stage = currentStage;
    let dueAt = previous?.dueAt ?? at;
    let lastIndependent = prior;
    if (!assisted && outcome === "incorrect") {
        stage = Math.max(0, currentStage - 1);
        dueAt = at;
        lastIndependent = attempt;
    }
    if (!assisted && outcome === "correct" && (distinctReview || prior?.outcome === "incorrect")) {
        dueAt = at + GRAMMAR_INTERVALS[Math.max(0, currentStage - (distinctReview ? 0 : 1))] * DAY;
        if (distinctReview) stage = Math.min(currentStage + 1, GRAMMAR_INTERVALS.length - 1);
        lastIndependent = attempt;
    }
    if (assisted && outcome === "seen") dueAt = Math.max(dueAt, at + DAY);
    return { stage, dueAt, lastIndependent, history };
}

export function recordTranslationOutcome(task, result, {
    assisted = false, wordHint = false, now = Date.now(), locale = "uk-UA",
} = {}) {
    const state = readTranslationPractice();
    const updated = {};
    if (task.focus === "word" && result.word) {
        const observed = result.usedWords?.find((item) => item.word === task.target.word);
        const item = recordVocabularyPracticeOutcome(task, result.word, {assisted: assisted || wordHint, now, locale,
            translation: observed?.translation, recordId: observed?.recordId});
        if (item) {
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
    const entries = task.focus === "word" ? [] : [["grammar", state.grammar, task.rule, result.grammar]];
    for (const [kind, records, key, outcome] of entries) {
        if (!outcome || records[key]?.history.some(({ id, outcome: saved }) => id === task.id && saved !== "uncertain")) continue;
        records[key] = updateSkill(records[key], {
            id: task.id,
            at: now,
            sentence: task.sentence,
            outcome,
            assisted: assisted || (kind === "word" && wordHint),
        });
        updated[kind] = true;
    }
    if (!assisted && result.meaning !== "uncertain") {
        for (const item of result.otherWords ?? []) {
            const matching = findVocabularyRecord(getLocalVocabularyWords(locale), {word: item.word, definition: item.meaning});
            const target = vocabularyTarget(matching || {word: item.word, meaning: item.meaning}, task.level);
            const previous = state.vocabulary[target.id];
            if (previous?.history.some(({ id }) => id === task.id)) continue;
            const observation = recordVocabularyPracticeOutcome({...task, target},
                item.kind === "word_fit" ? "incorrect" : "untested", {now, targeted: false, locale});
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
    knownWords = getLocalVocabularyWords(), level = "A1", previous = "", excluded = [], now = Date.now(), random = Math.random,
}) {
    const due = dueVocabularyRecords(knownWords, now).map((record) => ({
        target: vocabularyTarget(record, level), mastery: record.mastery,
    })).filter(({target}) => !excluded.some((item) => item.focus === "word" && item.target.id === target.id));
    const focus = state.nextFocus === "word" && due.length ? "word" : "grammar";
    const recent = state.recent.slice(-6);
    const recentWords = new Set(state.recent.filter(({ targetId }) => targetId).slice(-3).map(({ targetId }) => targetId));
    const recentRules = new Set(state.recent.filter(({ rule }) => rule).slice(-3).map(({ rule }) => rule));
    const afterBreak = state.recent.length > 0 && now - state.recent.at(-1).shownAt > 30 * DAY;
    const struggling = [...recent]
        .filter(({ rule, targetId }) => [state.grammar[rule], state.vocabulary[targetId]]
            .some((skill) => skill?.lastIndependent?.outcome === "incorrect" && skill.lastIndependent.at >= now - 7 * DAY))
        .length >= 2;
    const slot = MIX[state.position % MIX.length] ?? "review";
    const intent = afterBreak || (struggling && slot === "new") ? "consolidate" : slot;
    const status = (skill) => {
        if (!skill) return "new";
        if (!skill.lastIndependent && !skill.history.some((attempt) => attempt.outcome === "seen")) return "new";
        if (skill.dueAt > now) return "consolidate";
        return "review";
    };
    const order = intent === "new" ? ["new", "review", "consolidate"]
        : intent === "consolidate" ? ["consolidate", "review", "new"] : ["review", "consolidate", "new"];
    const pick = (items) => items[Math.floor(random() * items.length)];
    const recentSentences = [...new Set([previous, ...state.recent.slice(-4).reverse().map(({ sentence }) => sentence)].filter(Boolean))];
    const select = (items, skills) => {
        const candidates = items.map((item) => ({
            ...item,
            priority: 3 * order.indexOf(item.category) + Number(skills[item.key]?.dueAt > now)
                - Number(intent === "review" && item.weak && item.category === "review"),
        })).sort((a, b) => a.priority - b.priority);
        const best = candidates.filter(({ priority }) => priority === candidates[0]?.priority);
        return pick(best.slice(0, 12));
    };
    if (focus === "grammar") {
        const stats = new Map(grammarStats.map((item) => [item.rule, item]));
        const grammar = rulePool.map((rule) => {
            const skill = state.grammar[rule];
            const stat = stats.get(rule);
            const category = skill ? status(skill) : !stat?.attemptsNumber ? "new"
                : stat.accuracy < 70 ? "review" : "consolidate";
            return { key: rule, rule, category, weak: skill?.lastIndependent?.outcome === "incorrect" || category === "review" };
        });
        const rules = fixedRule
            ? grammar.filter(({ rule }) => rule === fixedRule)
            : grammar.filter(({ rule }) => !recentRules.has(rule));
        const candidates = rules.length ? rules : grammar;
        const eligible = candidates.filter(({ rule }) =>
            !excluded.some((item) => item.focus === "grammar" && item.rule === rule));
        const selected = select(eligible.length ? eligible : candidates, state.grammar);
        return selected ? { focus, rule: selected.rule, target: null, reason: selected.category, recentSentences } : null;
    }
    const vocabularySkills = Object.fromEntries(due.map(({target, mastery}) => [target.id, mastery]));
    const lexical = due.map(({target, mastery}) => ({
        key: target.id, target, category: "review", weak: mastery.status === "needsPractice",
    }));
    const fresh = lexical.filter(({target}) => !recentWords.has(target.id)
        && !recentWords.has(wordId(target.word, target.meaning)));
    const selected = select(fresh.length ? fresh : lexical, vocabularySkills);
    return selected ? { focus, rule: null, target: selected.target, reason: "review", recentSentences } : null;
}
