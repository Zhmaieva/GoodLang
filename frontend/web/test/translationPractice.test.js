import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import {
    canUseTranslationExercise, chooseTranslationTargets, readTranslationPractice, recordTranslationOutcome, recordTranslationShown,
    requestTranslationExercise, getCalibrationSettings,
} from "../src/services/translationPractice.js";

import {getLocalVocabularyWords, mergeVocabularyWords} from "../src/services/vocabularyService.js";
import {vocabularyLevelMetadata} from "../../../shared/vocabularyLevels.mjs";
import {GrammarRule, LEVEL_RULES} from "../src/utils/rules.js";
import {grammarPriorityGroup} from "../../../shared/grammarPriorities.mjs";
import {getGrammarVariants} from "../../../shared/grammarVariants.mjs";

const DAY = 86400000;
const now = 50 * DAY;

test("rule-only practice ignores word turns and rejects foreign cached targets before resume shortcuts", () => {
    const state = {...readTranslationPractice(), nextFocus: "word"};
    const settings = {state, fixedRule: "DEMONSTRATIVES", ruleOnly: true, now,
        phrasalVerbs: [{word: "go back", meaning: "return to a place", level: "A1"}], random: () => 0};
    for (let i = 0; i < 6; i++) {
        const selected = chooseTranslationTargets(settings);
        assert.equal(selected.focus, "grammar");
        assert.equal(selected.rule, "DEMONSTRATIVES");
        state.recent.push({...selected, id: `rule-${i}`, sentence: `Sentence ${i}`});
    }
    for (const exercise of [
        {id: "word", focus: "word", target: {id: "go-back", word: "go back", meaning: "return"}},
        {id: "other-rule", focus: "grammar", rule: "PAST_SIMPLE", variantId: "irregular"},
    ]) {
        state.recent.push(exercise);
        assert.equal(canUseTranslationExercise(exercise, state, {...settings, resume: true}), false);
        assert.equal(canUseTranslationExercise({...exercise, serverSelected: true}, state, settings), false);
    }
    const selected = chooseTranslationTargets(settings);
    assert.equal(canUseTranslationExercise({...selected, id: "valid", serverSelected: true}, state, settings), true);
});

beforeEach(() => {
    const values = new Map();
    globalThis.localStorage = {
        getItem: (key) => values.get(key) ?? null,
        setItem: (key, value) => values.set(key, value),
        removeItem: (key) => values.delete(key),
    };
    globalThis.window = {localStorage: globalThis.localStorage};
});

const target = { id: "book:reserve", word: "book", meaning: "reserve", level: "A2" };
const task = { id: "one", focus: "word", rule: null, target, sentence: "Я забронював столик." };

test("calibration starts at B1 and steps by the last target, excluding assessed rules", () => {
    const initial = getCalibrationSettings();
    assert.equal(initial.level, "B1");
    const first = {...chooseTranslationTargets({...initial, knownWords: [], random: () => 0}), id: "first", sentence: "First"};
    recordTranslationShown(first, now);
    recordTranslationOutcome(first, {meaning: "correct", grammar: "correct",
        usedGrammar: [{rule: "TO_BE", outcome: "correct"}]}, {now});
    const secondSettings = getCalibrationSettings();
    assert.equal(secondSettings.level, "B2");
    const second = {...chooseTranslationTargets({...secondSettings, knownWords: [], random: () => 0}), id: "second", sentence: "Second"};
    recordTranslationShown(second, now + 1);
    recordTranslationOutcome(second, {meaning: "correct", grammar: "incorrect"}, {now: now + 1});
    const third = getCalibrationSettings();
    assert.equal(third.level, "B1");
    assert.ok(!third.rulePool.includes(first.rule));
    assert.ok(!third.rulePool.includes(second.rule));
});

test("calibration falls back from exhausted C1 to unused B2 rules", () => {
    const state = {grammar: {}, recent: []};
    for (const [index, rule] of LEVEL_RULES.C1.entries()) {
        const attempt = {id: `c1-${index}`, outcome: "correct", at: now + index};
        state.grammar[rule] = {history: [attempt]};
        state.recent.push({id: attempt.id, focus: "grammar", rule});
    }
    const settings = getCalibrationSettings(state);
    assert.equal(settings.level, "B2");
    assert.deepEqual(settings.rulePool, LEVEL_RULES.B2);
});

test("seven successful calibration answers use distinct rules even at the upper limit", () => {
    const state = {grammar: {}, recent: []};
    for (let index = 0; index < 7; index++) {
        const {level, rulePool} = getCalibrationSettings(state);
        assert.ok(rulePool.length);
        const rule = rulePool[0];
        assert.ok(!state.grammar[rule]);
        assert.equal(level, ["B1", "B2", "C1", "C1", "B2", "B2", "B2"][index]);
        const attempt = {id: `test-${index}`, outcome: "correct", at: now + index};
        state.grammar[rule] = {history: [attempt]};
        state.recent.push({id: attempt.id, focus: "grammar", rule});
    }
});

test("failed calibration answers step down to A1 and then continue with unused A1 rules", () => {
    const state = {grammar: {}, recent: []};
    for (let index = 0; index < 7; index++) {
        const {level, rulePool} = getCalibrationSettings(state);
        assert.equal(level, ["B1", "A2", "A1"][Math.min(index, 2)]);
        const rule = rulePool[0];
        assert.ok(rule && !state.grammar[rule]);
        const attempt = {id: `test-${index}`, outcome: "incorrect", at: now + index};
        state.grammar[rule] = {history: [attempt]};
        state.recent.push({id: attempt.id, focus: "grammar", rule});
    }
});

test("shared-cache exclusions include older attempts for the selected grammar rule, not only the recent global feed", () => {
    const prior = {id: "old-preposition", focus: "grammar", rule: "PREP_TIME", variantId: "on", sentence: "Зустрінемось у п’ятницю."};
    recordTranslationOutcome(prior, {meaning: "correct", grammar: "incorrect", grammarChecks: [
        {rule: prior.rule, variantId: prior.variantId, outcome: "incorrect"}]}, {now});
    for (let index = 0; index < 8; index++) {
        recordTranslationShown({id: `unrelated-${index}`, focus: "grammar", rule: "ARTICLES", sentence: `Інше ${index}.`}, now + index);
    }
    const next = chooseTranslationTargets({rulePool: ["PREP_TIME"], knownWords: [], now: now + DAY, random: () => 0});
    assert.equal(next.rule, "PREP_TIME");
    assert.ok(next.seenSentences.includes(prior.sentence));
    assert.equal(next.recentSentences.includes(prior.sentence), false);
});

test("word cache exclusions include all retained source sentences from the word's history", () => {
    const sentences = Array.from({length: 8}, (_, index) => `Я забронював місце ${index}.`);
    mergeVocabularyWords([{...target, definition: target.meaning, mistakeCount: 1,
        usageHistory: sentences.map((sentence, index) => ({id: `prior-book-${index}`, sentence,
            outcome: "incorrect", occurredAt: new Date(now + index).toISOString()}))}]);
    const next = chooseTranslationTargets({rulePool: [], now: now + DAY, random: () => 0});
    assert.equal(next.target.word, "book");
    assert.ok(next.seenSentences.includes(sentences[0]));
    assert.ok(next.seenSentences.includes(sentences.at(-1)));
    assert.equal(next.recentSentences.length, 5);
});

test("word exercises update only vocabulary and duplicate submissions do not add mastery", () => {
    recordTranslationOutcome(task, { grammar: "incorrect", word: "correct" }, { now });
    recordTranslationOutcome(task, { grammar: "correct", word: "correct" }, { now });
    const state = readTranslationPractice();
    assert.deepEqual(state.grammar, {});
    assert.equal(state.vocabulary[target.id].lastIndependent.outcome, "correct");
    assert.equal(state.vocabulary[target.id].dueAt, now + 14 * DAY);
    assert.equal(state.vocabulary[target.id].history.length, 1);
});

test("one correct use schedules a single review after fourteen days and early uses do not postpone it", () => {
    recordTranslationOutcome(task, {grammar: "correct", word: "correct"}, {now});
    assert.equal(readTranslationPractice().vocabulary[target.id].status, "learned");
    assert.equal(readTranslationPractice().vocabulary[target.id].dueAt, now + 14 * DAY);
    recordTranslationOutcome({...task, id: "two"}, {grammar: "correct", word: "correct"}, {now: now + DAY});
    recordTranslationOutcome({...task, id: "early", sentence: "Я забронював квиток."},
        {grammar: "correct", word: "correct"}, {now: now + 2 * DAY});
    assert.equal(readTranslationPractice().vocabulary[target.id].stage, 1);
    assert.equal(readTranslationPractice().vocabulary[target.id].dueAt, now + 14 * DAY);
    recordTranslationOutcome({...task, id: "final-review", sentence: "Я забронював номер."},
        {grammar: "correct", word: "correct"}, {now: now + 14 * DAY});
    assert.equal(readTranslationPractice().vocabulary[target.id].stage, 2);
    assert.equal(readTranslationPractice().vocabulary[target.id].dueAt, null);
});

test("an alternative or a revealed answer is not independent evidence about an unused target", () => {
    recordTranslationOutcome(task, { grammar: "untested", word: "untested" }, { now });
    const otherSense = { ...target, id: "book:reading", meaning: "reading" };
    recordTranslationOutcome({ ...task, id: "reveal", target: otherSense }, { grammar: "seen", word: "seen" },
        { now, assisted: true });
    const state = readTranslationPractice();
    assert.equal(state.vocabulary[target.id].lastIndependent, undefined);
    assert.equal(state.vocabulary[otherSense.id].lastIndependent, undefined);
    assert.deepEqual(state.grammar, {});
    assert.equal(Object.keys(state.vocabulary).length, 2);
});

function seedMistakes() {
    mergeVocabularyWords([
        {...target, senseId: target.id, mistakeCount: 1},
        {word: "bag", senseId: "bag:container", meaning: "a container", level: "A1", mistakeCount: 1},
    ]);
}

test("generation replaces the bad sleep target before showing the exercise and overslept updates that same record", async () => {
    mergeVocabularyWords([{word: "sleep", definition: "oversleep; sleep longer than intended", attempts: 1, mistakeCount: 1}]);
    recordTranslationShown({id: "grammar-before-word", focus: "grammar", rule: "PAST_SIMPLE", sentence: "Інше речення."}, now);
    const corrected = {id: "oversleep:sleep longer than intended", word: "oversleep", meaning: "sleep longer than intended",
        translation: "проспать", level: "B1"};
    const result = await requestTranslationExercise({rulePool: ["PAST_SIMPLE"], locale: "ru-RU", now}, async (practice) => {
        assert.equal(practice.target.word, "oversleep");
        return {allowed: true, textToTranslate: "Я проспал.", exercise: {id: "new-oversleep", focus: "word", target: corrected,
            examples: ["I overslept."], targetUses: [{word: "oversleep", fragment: "overslept"}]}};
    });
    assert.equal(getLocalVocabularyWords()[0].word, "oversleep");
    assert.equal(getLocalVocabularyWords()[0].attempts, 1);
    const exercise = {...result.exercise, sentence: result.textToTranslate};
    recordTranslationShown(exercise, now);
    recordTranslationOutcome(exercise, {meaning: "correct", word: "correct"}, {locale: "ru-RU", now: now + 1000});
    assert.equal(getLocalVocabularyWords().length, 1);
    assert.equal(getLocalVocabularyWords()[0].status, "learned");
    assert.equal(getLocalVocabularyWords()[0].attempts, 2);
});

test("a repaired sense already demonstrated correctly is not immediately tested again", async () => {
    mergeVocabularyWords([{word: "sleep", definition: "oversleep; sleep longer than intended", mistakeCount: 1}]);
    const previous = {id: "previous-correct", focus: "grammar", rule: "PAST_SIMPLE", sentence: "Я проспал."};
    recordTranslationShown(previous, now);
    recordTranslationOutcome(previous, {meaning: "correct", grammar: "correct", usedWords: [
        {word: "oversleep", meaning: "sleep longer than intended", translation: "проспать", level: "B1"},
    ]}, {now});
    const calls = [];
    const result = await requestTranslationExercise({rulePool: ["PAST_SIMPLE", "WAS_WERE"], locale: "ru-RU", now,
        random: () => 0}, async (practice) => {
        calls.push(practice.focus);
        if (practice.focus === "word") return {allowed: true, exercise: {focus: "word", target: {
            word: "oversleep", meaning: "sleep longer than intended", translation: "проспать", level: "B1",
        }}};
        return {allowed: true, exercise: practice};
    });
    assert.deepEqual(calls, ["grammar"]);
    assert.equal(result.exercise.focus, "grammar");
    assert.equal(getLocalVocabularyWords()[0].status, "learned");
});

test("stale caller records and already shown cached sleep exercises cannot reintroduce the old target", () => {
    const legacy = {word: "sleep", definition: "oversleep; sleep longer than intended", mistakeCount: 1};
    const state = {...readTranslationPractice(), nextFocus: "word"};
    const stale = {id: "stale-sleep", focus: "word", target: {id: "sleep:oversleep; sleep longer than intended",
        word: "sleep", meaning: legacy.definition}, sentence: "Я проспав."};
    state.recent = [{id: stale.id}];
    const settings = {state, rulePool: ["PAST_SIMPLE"], knownWords: [legacy], now, random: () => 0};
    assert.equal(chooseTranslationTargets(settings).target.word, "oversleep");
    assert.equal(canUseTranslationExercise(stale, state, settings), false);
});

test("a repaired response for an already open sleep exercise updates oversleep once and records real use errors", () => {
    mergeVocabularyWords([{word: "sleep", definition: "oversleep; sleep longer than intended", attempts: 1, mistakeCount: 1}]);
    const stale = {id: "already-open", focus: "word", target: {id: "sleep:oversleep; sleep longer than intended",
        word: "sleep", meaning: "oversleep; sleep longer than intended"}, sentence: "Я проспав будильник."};
    const corrected = {id: "oversleep:sleep longer than intended", word: "oversleep", meaning: "sleep longer than intended"};
    const incorrect = {meaning: "correct", word: "incorrect", target: corrected};
    recordTranslationOutcome(stale, incorrect, {now});
    recordTranslationOutcome(stale, incorrect, {now});
    const [word] = getLocalVocabularyWords();
    assert.equal(word.word, "oversleep");
    assert.equal(word.status, "needsPractice");
    assert.equal(word.attempts, 2);
    recordTranslationOutcome({...stale, id: "correct-use", sentence: "Я сьогодні проспав."},
        {meaning: "correct", word: "correct", target: corrected}, {now: now + 1000});
    assert.equal(getLocalVocabularyWords()[0].status, "learned");
    assert.equal(getLocalVocabularyWords()[0].attempts, 3);
    assert.equal(getLocalVocabularyWords().length, 1);
});

test("a queued word's earlier source sentences are avoided even after they leave the global recent list", () => {
    mergeVocabularyWords([{word: "oversleep", definition: "sleep longer than intended", mistakeCount: 1,
        usageHistory: [{id: "older-error", outcome: "incorrect", targeted: true, assisted: false,
            sentence: "Я проспал.", occurredAt: new Date(now - 2 * DAY).toISOString()}]}]);
    recordTranslationShown({id: "previous-grammar", focus: "grammar", rule: "PAST_SIMPLE", sentence: "Інше речення."}, now);
    const selected = chooseTranslationTargets({rulePool: ["PAST_SIMPLE"], now});
    assert.equal(selected.focus, "word");
    assert.ok(selected.recentSentences.includes("Я проспал."));
});

test("a server-selected fallback replaces the requested target without changing vocabulary records", async () => {
    mergeVocabularyWords([{word: "exit", meaning: "entrance; place where people go in", mistakeCount: 1}]);
    recordTranslationShown({id: "last-grammar", focus: "grammar", rule: "PAST_SIMPLE", sentence: "Перше."}, now);
    const before = getLocalVocabularyWords();
    const returned = {id: "fallback", serverSelected: true, focus: "grammar", rule: "WAS_WERE", variantId: "was", level: "A1"};
    let calls = 0;
    const result = await requestTranslationExercise({rulePool: ["PAST_SIMPLE"], knownWords: before, now}, async (requested) => {
        calls++;
        assert.equal(requested.focus, "word");
        return {allowed: true, exercise: returned};
    });
    assert.equal(calls, 1);
    assert.equal(result.exercise, returned);
    assert.deepEqual(getLocalVocabularyWords(), before);
    assert.equal(canUseTranslationExercise(returned, undefined, {fixedRule: "PAST_SIMPLE", rulePool: ["PAST_SIMPLE"], now}), true);
    recordTranslationShown({...returned, sentence: "Вона була вдома."}, now);
    recordTranslationOutcome({...returned, sentence: "Вона була вдома."}, {meaning: "correct", grammar: "correct"}, {now});
    assert.equal(readTranslationPractice().grammar.WAS_WERE.history.at(-1).id, "fallback");
    assert.equal(readTranslationPractice().grammar.PAST_SIMPLE?.history?.length || 0, 0);
    assert.equal(canUseTranslationExercise(returned, undefined, {now}), false);
});

test("returning another word never repairs the originally requested vocabulary target", async () => {
    mergeVocabularyWords([{word: "book", meaning: "reserve a place", mistakeCount: 1}]);
    recordTranslationShown({id: "prior", focus: "grammar", rule: "PAST_SIMPLE", sentence: "Перше."}, now);
    const before = getLocalVocabularyWords();
    const exercise = {id: "another-word", serverSelected: true, focus: "word", target: {
        id: "buy:obtain by paying", word: "buy", meaning: "obtain by paying",
    }};
    const result = await requestTranslationExercise({rulePool: ["PAST_SIMPLE"], now}, async (requested) => {
        assert.equal(requested.target.word, "book");
        return {exercise};
    });
    assert.equal(result.exercise, exercise);
    assert.equal(canUseTranslationExercise(exercise, undefined, {now}), true);
    assert.deepEqual(getLocalVocabularyWords(), before);
});

test("provider or network failures are not treated as invalid words or hidden behind fallback tasks", async () => {
    seedMistakes();
    recordTranslationShown({id: "previous", focus: "grammar", rule: "PAST_SIMPLE", sentence: "Перше."}, now);
    const failure = Object.assign(new Error("Provider unavailable."), {code: "AI_AUTHENTICATION_FAILED"});
    let calls = 0;
    await assert.rejects(requestTranslationExercise({rulePool: ["PAST_SIMPLE"], now}, async () => {
        calls += 1;
        throw failure;
    }), failure);
    assert.equal(calls, 1);
    assert.deepEqual(readTranslationPractice().generationDeferrals, {});
});

test("the client makes one request and leaves generation retries to the server", async () => {
    let calls = 0;
    await assert.rejects(requestTranslationExercise({rulePool: ["PAST_SIMPLE"], now}, async () => {
        calls++;
        throw Object.assign(new Error("Unexpected legacy rejection."), {code: "AI_PRACTICE_PAIR"});
    }), {code: "AI_PRACTICE_PAIR"});
    assert.equal(calls, 1);
    await assert.rejects(requestTranslationExercise({rulePool: [], now}, () => assert.fail("No request expected")),
        {code: "PRACTICE_QUEUE_EMPTY"});
});

test("preparing the next grammar exercise excludes the visible rule and respects any new mistake afterward", async () => {
    const current = {id: "visible-past", focus: "grammar", rule: "PAST_SIMPLE", sentence: "Вчора я купила книжку."};
    recordTranslationShown(current, now);
    const settings = {rulePool: ["PAST_SIMPLE", "WAS_WERE"], excluded: [current], now, random: () => 0, knownWords: []};
    const prepared = await requestTranslationExercise(settings, async (practice) => ({...practice, id: "ready-was"}));
    assert.equal(prepared.rule, "WAS_WERE");
    assert.equal(settings.excluded.length, 1);
    const before = readTranslationPractice();
    assert.equal(canUseTranslationExercise(prepared, {...before, grammar: {
        PAST_SIMPLE: {status: "needs practice", dueAt: now},
    }}, settings), false);
    assert.equal(canUseTranslationExercise(prepared, {...before, grammar: {
        PAST_SIMPLE: {status: "learned", dueAt: now + 14 * DAY},
    }}, settings), true);
    assert.equal(canUseTranslationExercise(prepared, before, {...settings, fixedRule: "PAST_SIMPLE"}), false);
    assert.equal(canUseTranslationExercise(prepared, before, {...settings, rulePool: ["ARTICLES"]}), false);
});

test("shown exercises alternate grammar and due words, with retries staying on the same focus", () => {
    seedMistakes();
    const settings = { rulePool: ["PAST_SIMPLE"], fixedRule: "PAST_SIMPLE", level: "A2", now, random: () => 0 };
    const first = chooseTranslationTargets(settings);
    assert.equal(first.focus, "grammar");
    assert.equal(first.rule, "PAST_SIMPLE");
    assert.equal(first.target, null);
    assert.deepEqual(chooseTranslationTargets(settings), first);
    recordTranslationShown({ ...first, id: "seen", sentence: "Недавнє речення." }, now);
    const next = chooseTranslationTargets(settings);
    assert.equal(next.focus, "word");
    assert.equal(next.rule, null);
    assert.ok(next.target.word);
    assert.deepEqual(next.recentSentences, ["Недавнє речення."]);
    const replacement = chooseTranslationTargets({ ...settings, excluded: [next] });
    assert.equal(replacement.focus, "word");
    assert.notEqual(replacement.target.id, next.target.id);
    recordTranslationShown({ ...next, id: "word", sentence: "Словникове речення." }, now);
    assert.equal(chooseTranslationTargets(settings).focus, "grammar");
    recordTranslationShown({ ...next, id: "word", sentence: "Словникове речення." }, now);
    assert.equal(readTranslationPractice().position, 2);
    assert.equal(chooseTranslationTargets(settings).focus, "grammar");
});

test("grammar exercises do not record a hidden word target", () => {
    recordTranslationOutcome({id: "grammar", focus: "grammar", rule: "PRESENT_PERFECT", target: null,
        sentence: "Я загубив ключі."}, {grammar: "correct", word: "incorrect"}, {now});
    const state = readTranslationPractice();
    assert.equal(state.grammar.PRESENT_PERFECT.lastIndependent.outcome, "correct");
    assert.deepEqual(state.vocabulary, {});
});

test("learning lie in a new physical context removes its existing record from the due-word queue", () => {
    const meaning = "to be in a flat position or to be located somewhere";
    mergeVocabularyWords([{word: "lie", senseId: "lie:original", definition: meaning, attempts: 1, mistakeCount: 1}]);
    const state = {...readTranslationPractice(), nextFocus: "word"};
    const settings = {state, rulePool: [], now, random: () => 0};
    const selected = chooseTranslationTargets(settings);
    assert.equal(selected.target.id, "lie:original");
    recordTranslationOutcome({...selected, id: "lie-in-bed", sentence: "Я весь день пролежала у ліжку."},
        {meaning: "correct", word: "correct", usedWords: [{word: "lie", meaning: "rest in a horizontal position", translation: "лежати"}]},
        {now});
    assert.equal(getLocalVocabularyWords()[0].status, "learned");
    assert.equal(chooseTranslationTargets({...settings, state: readTranslationPractice()}), null);
});

test("the current cached exercise resumes, but stale exercises cannot break alternation", () => {
    seedMistakes();
    const settings = {rulePool: ["PAST_SIMPLE"], now, random: () => 0};
    const first = {...chooseTranslationTargets(settings), id: "first", sentence: "Перше."};
    assert.equal(canUseTranslationExercise(first), true);
    recordTranslationShown(first, now);
    assert.equal(canUseTranslationExercise(first), true);
    assert.equal(canUseTranslationExercise({...first, id: "stale"}), false);
    const word = {...chooseTranslationTargets(settings), id: "word", sentence: "Друге."};
    assert.equal(canUseTranslationExercise(word), true);
    recordTranslationShown(word, now);
    assert.equal(canUseTranslationExercise(first), false);
});

test("returning from Vocabulary resumes a shown phrasal exercise despite new vocabulary priorities", () => {
    const phrasalVerbs = [{word: "call off", meaning: "cancel a planned event"}];
    const settings = {phrasalVerbs, rulePool: [], now, random: () => 0};
    const current = {...chooseTranslationTargets(settings), id: "current-call-off", sentence: "Ми скасували пікнік."};
    recordTranslationShown(current, now);
    mergeVocabularyWords([{word: "picnic", definition: "an outdoor meal", mistakeCount: 1}]);
    assert.equal(chooseTranslationTargets(settings).target.word, "picnic");
    assert.equal(canUseTranslationExercise(current, undefined, settings), false);
    assert.equal(canUseTranslationExercise(current, undefined, {...settings, resume: true}), true);
    recordTranslationOutcome(current, {meaning: "correct", word: "correct"}, {now: now + 1000});
    assert.equal(canUseTranslationExercise(current, undefined, {...settings, resume: true}), false);
});

test("an already displayed legacy grammar task can be resumed but completed and corrupt tasks cannot", () => {
    const current = {id: "legacy-visible-grammar", focus: "grammar", rule: "PAST_SIMPLE", sentence: "Я вчора працювала."};
    recordTranslationShown(current, now);
    assert.equal(canUseTranslationExercise(current, undefined, {resume: true, now}), true);
    assert.equal(canUseTranslationExercise({...current, variantId: "invented"}, undefined, {resume: true, now}), false);
    assert.equal(canUseTranslationExercise({...current, focus: "word", target: null}, undefined, {resume: true, now}), false);
    recordTranslationOutcome(current, {meaning: "uncertain", grammar: "uncertain"}, {now});
    assert.equal(canUseTranslationExercise(current, undefined, {resume: true, now}), true);
    recordTranslationOutcome(current, {meaning: "correct", grammar: "correct"}, {now: now + 1000});
    assert.equal(canUseTranslationExercise(current, undefined, {resume: true, now}), false);
});

test("repeated Mixed Conditional mistakes leave three other rules before another attempt", () => {
    seedMistakes();
    const mixed = "MIXED_CONDITIONALS";
    const alternatives = ["CLEFT_SENTENCES", "HAD_BETTER", "WOULD_RATHER_PREFER"];
    const settings = { rulePool: [mixed, ...alternatives], level: "B2", now, random: () => 0 };
    for (let round = 0; round < 2; round += 1) {
        const selected = chooseTranslationTargets({ ...settings, fixedRule: mixed });
        const task = { ...selected, id: `error-${round}`, sentence: `Mixed Conditional ${round}` };
        recordTranslationShown(task, now);
        recordTranslationOutcome(task, { grammar: "incorrect", word: "correct" }, { now });
        for (let index = 0; index < 3; index += 1) {
            const word = chooseTranslationTargets(settings);
            assert.equal(word.focus, "word");
            recordTranslationShown({...word, id: `word-${round}-${index}`, sentence: `Word ${round}-${index}`}, now);
            const other = chooseTranslationTargets(settings);
            assert.notEqual(other.rule, mixed);
            recordTranslationShown({ ...other, id: `other-${round}-${index}`, sentence: `Other ${round}-${index}` }, now);
        }
        const word = chooseTranslationTargets(settings);
        recordTranslationShown({...word, id: `word-${round}-last`, sentence: `Last word ${round}`}, now);
        assert.equal(chooseTranslationTargets({...settings, random: () => 0.9}).rule, mixed);
    }
});

const wordTurn = () => ({...readTranslationPractice(), nextFocus: "word"});
const pickWord = (at = now, extra = {}) => chooseTranslationTargets({
    state: wordTurn(), rulePool: ["PAST_SIMPLE"], now: at, random: () => 0, ...extra,
});
const grammarTask = (id) => ({id, focus: "grammar", rule: "PAST_SIMPLE", variantId: "regular", level: "A2", sentence: `Речення ${id}`});
const breadUse = {word: "bread", meaning: "food made from flour", translation: "хліб", level: "A1"};

test("specialist errors stay in the small group while common mistakes and due reviews get priority within theirs", () => {
    const state = {...readTranslationPractice(), grammar: {
        ARTICLES: {status: "needs practice", dueAt: now},
        PAST_SIMPLE: {status: "learned", dueAt: now},
        ADV_PASSIVES_REPORTING_VERBS: {status: "needs practice", dueAt: now},
    }};
    const settings = {state, rulePool: ["ARTICLES", "PAST_SIMPLE", "THIRD_CONDITIONAL", "ADV_PASSIVES_REPORTING_VERBS"], knownWords: [], now};
    assert.equal(chooseTranslationTargets({...settings, random: () => 0}).rule, "ARTICLES");
    assert.equal(chooseTranslationTargets({...settings, random: () => 0.9}).rule, "THIRD_CONDITIONAL");
    assert.equal(chooseTranslationTargets({...settings, random: () => 0.99}).rule, "ADV_PASSIVES_REPORTING_VERBS");
    assert.equal(chooseTranslationTargets({...settings, fixedRule: "ADV_PASSIVES_REPORTING_VERBS", random: () => 0}).rule, "ADV_PASSIVES_REPORTING_VERBS");
});

test("shown but untested common rules stay ahead of learned Had better while other groups are pending", () => {
    recordTranslationOutcome({id: "had-better-learned", focus: "grammar", rule: "HAD_BETTER",
        sentence: "Тобі краще зараз піти."}, {meaning: "correct", grammar: "correct", grammarChecks: getGrammarVariants("HAD_BETTER")
            .map(({id}) => ({rule: "HAD_BETTER", variantId: id, outcome: "correct"}))}, {now: now - 2 * DAY});
    const tasks = [
        {id: "complex-shown", focus: "grammar", rule: "COMPLEX_PREPOSITIONS", sentence: "Потяг запізнився через поломку."},
        {id: "rather-shown", focus: "grammar", rule: "WOULD_RATHER_PREFER", sentence: "Я б краще залишився вдома."},
    ];
    for (const task of tasks) recordTranslationShown(task, now);
    const settings = {rulePool: ["HAD_BETTER", "COMPLEX_PREPOSITIONS", "WOULD_RATHER_PREFER", "MIXED_CONDITIONALS"],
        now, random: () => 0, knownWords: []};
    const first = chooseTranslationTargets(settings);
    assert.equal(first.rule, "COMPLEX_PREPOSITIONS");
    assert.equal(first.reason, "new");
    recordTranslationOutcome({...first, id: "complex-correct", sentence: "Ми встигли завдяки тобі."},
        {meaning: "correct", grammar: "correct", grammarChecks: [{rule: first.rule, variantId: first.variantId, outcome: "correct"}]}, {now});
    const second = chooseTranslationTargets(settings);
    assert.equal(second.rule, "COMPLEX_PREPOSITIONS");
    assert.notEqual(second.variantId, first.variantId);
    assert.equal(second.reason, "new");
    assert.equal(readTranslationPractice().grammar.HAD_BETTER.dueAt, null);
});

test("completed common rules stay out of automatic practice while specialist targets remain", () => {
    const common = {...grammarTask("common-first"), rule: "ARTICLES", sentence: "Це книжка."};
    recordTranslationOutcome(common, {meaning: "correct", grammar: "correct", grammarChecks: getGrammarVariants("ARTICLES")
        .map(({id}) => ({rule: "ARTICLES", variantId: id, outcome: "correct"}))}, {now});
    const reviewAt = now + 14 * DAY;
    recordTranslationOutcome({...common, id: "common-final", sentence: "Візьми сумку."}, {meaning: "correct", grammar: "correct"}, {now: reviewAt});
    const settings = {rulePool: ["ARTICLES", "ADV_PASSIVES_REPORTING_VERBS"], now: reviewAt + 1000, random: () => 0, knownWords: []};
    const selected = chooseTranslationTargets(settings);
    assert.equal(selected.rule, "ADV_PASSIVES_REPORTING_VERBS");
    assert.equal(selected.reason, "new");
    assert.equal(canUseTranslationExercise({...common, id: "old-consolidation", reason: "consolidate"}, undefined, settings), false);
    assert.equal(readTranslationPractice().grammar.ARTICLES.status, "learned");
    assert.equal(readTranslationPractice().grammar.ARTICLES.dueAt, null);
    assert.equal(chooseTranslationTargets({...settings, rulePool: ["ARTICLES"]}), null);
});

test("automatic practice draws untested beginner rules even when the sentence difficulty is B2", () => {
    const grammar = Object.fromEntries(Object.values(GrammarRule).map((rule) => [rule,
        {status: "learned", dueAt: now + 11 * DAY}]));
    const fresh = ["BE_FROM_NATIONALITY", "COUNT_UNCOUNT", "IMPERATIVES", "ORDINALS_DATES"];
    for (const rule of fresh) delete grammar[rule];
    const state = {...readTranslationPractice(), grammar};
    for (const level of ["A1", "A2", "B1", "B2"]) {
        const selected = chooseTranslationTargets({state, level, knownWords: [], now, random: () => 0});
        assert.ok(fresh.includes(selected.rule));
        assert.equal(selected.reason, "new");
        assert.equal(canUseTranslationExercise({...selected, id: `cross-level-${level}`}, state, {level, knownWords: [], now}), true);
    }
});

test("the global queue preserves 80/15/5 selection independently of sentence difficulty", () => {
    const grammar = Object.fromEntries(Object.values(GrammarRule).map((rule) => [rule,
        {status: "learned", dueAt: now + 11 * DAY}]));
    for (const rule of ["COUNT_UNCOUNT", "PAST_PERFECT", "PARTICIPLE_CLAUSES"]) delete grammar[rule];
    const state = {...readTranslationPractice(), grammar};
    const counts = {common: 0, extended: 0, specialist: 0};
    for (let index = 0; index < 1000; index += 1) {
        let draw = 0;
        const selected = chooseTranslationTargets({state, level: "A1", knownWords: [], now,
            random: () => draw++ % 2 === 0 ? (index + 0.5) / 1000 : 0});
        counts[grammarPriorityGroup(selected.rule)] += 1;
    }
    assert.deepEqual(counts, {common: 800, extended: 150, specialist: 50});
});

test("mistakes, due reviews and untested rules keep their priority across CEFR levels", () => {
    const grammar = Object.fromEntries(Object.values(GrammarRule).map((rule) => [rule,
        {status: "learned", dueAt: null}]));
    grammar.WOULD_RATHER_PREFER = {status: "needs practice", dueAt: now};
    grammar.PRESENT_PERFECT = {status: "learned", dueAt: now};
    delete grammar.COUNT_UNCOUNT;
    const state = {...readTranslationPractice(), grammar};
    const pick = () => chooseTranslationTargets({state, level: "B2", knownWords: [], now, random: () => 0});
    assert.equal(pick().rule, "WOULD_RATHER_PREFER");
    grammar.WOULD_RATHER_PREFER = {status: "learned", dueAt: now + 11 * DAY};
    assert.equal(pick().rule, "PRESENT_PERFECT");
    grammar.PRESENT_PERFECT = {status: "learned", dueAt: null};
    assert.equal(pick().rule, "COUNT_UNCOUNT");
});

test("recovered rules wait fourteen days and a completed global queue does not generate another exercise", async () => {
    const grammar = Object.fromEntries(Object.values(GrammarRule).map((rule) => [rule,
        {status: "learned", dueAt: null}]));
    grammar.WOULD_RATHER_PREFER = {status: "learned", dueAt: now + 11 * DAY};
    const state = {...readTranslationPractice(), grammar};
    const settings = {state, knownWords: [], now, random: () => 0};
    assert.equal(chooseTranslationTargets(settings), null);
    await assert.rejects(requestTranslationExercise(settings, () => assert.fail("Completed rules must not generate a task")),
        {code: "PRACTICE_QUEUE_EMPTY"});
    const selected = chooseTranslationTargets({...settings, now: now + 11 * DAY});
    assert.equal(selected.rule, "WOULD_RATHER_PREFER");
    assert.equal(selected.reason, "review");
    assert.equal(chooseTranslationTargets({...settings, fixedRule: "WOULD_RATHER_PREFER"}).rule, "WOULD_RATHER_PREFER");
});

test("done it in place of booking queues the missing phrase once, preserves grammar, and learns it on a new correct use", () => {
    const exercise = {...grammarTask("vague-booking"), rule: "MIXED_CONDITIONALS",
        sentence: "Если бы я раньше записался, сейчас бы уже был у врача."};
    const missing = {word: "book an appointment", meaning: "arrange a time to see a doctor", kind: "omission",
        sourceFragment: "записался", fragment: "done it"};
    const assessment = {meaning: "incorrect", grammar: "correct", otherWords: [missing],
        grammarChecks: [{rule: "MIXED_CONDITIONALS", variantId: "past_present", outcome: "correct"}]};
    recordTranslationShown(exercise, now);
    recordTranslationOutcome(exercise, assessment, {now});
    recordTranslationOutcome(exercise, assessment, {now: now + 1000});
    const word = getLocalVocabularyWords().find((item) => item.word === missing.word);
    assert.equal(word.status, "needsPractice");
    assert.equal(word.previousMistakes, 1);
    assert.equal(word.attempts, 1);
    assert.equal(readTranslationPractice().grammar[exercise.rule].status, "in progress");
    assert.equal(readTranslationPractice().grammar[exercise.rule].history[0].outcome, "correct");
    assert.equal(pickWord().target.word, missing.word);
    assert.equal(getLocalVocabularyWords().some(({word}) => word === "do it"), false);

    recordTranslationOutcome({...grammarTask("booking-fixed"), sentence: "Я вже записався на завтра."},
        {meaning: "correct", grammar: "correct", usedWords: [{word: missing.word, meaning: missing.meaning,
            translation: "записатися до лікаря", level: "A2"}]}, {now: now + 2000});
    const learned = getLocalVocabularyWords().find((item) => item.word === missing.word);
    assert.equal(learned.status, "learned");
    assert.equal(learned.mastery.dueAt, now + 2000 + 14 * DAY);
});

test("completely omitted content enters Needs practice, while a stylistic suggestion alone does not", () => {
    recordTranslationOutcome({...grammarTask("missing-carefully"), sentence: "Він уважно прочитав інструкцію."},
        {meaning: "incorrect", grammar: "correct", otherWords: [{word: "carefully", meaning: "with close attention",
            kind: "omission", sourceFragment: "уважно"}]}, {now});
    recordTranslationOutcome(grammarTask("valid-paraphrase"), {meaning: "correct", grammar: "correct",
        naturalAnswer: "I booked an appointment.", otherWords: []}, {now});
    const needsPractice = getLocalVocabularyWords().filter(({status}) => status === "needsPractice");
    assert.deepEqual(needsPractice.map(({word}) => word), ["carefully"]);
    assert.equal(pickWord().target.word, "carefully");
});

test("othervise in grammar queues otherwise once, and a correct new sentence learns it", () => {
    const exercise = {...grammarTask("otherwise-spelling"), sentence: "Поспішай, інакше запізнишся."};
    const assessment = {meaning: "correct", grammar: "correct", otherWords: [
        {word: "otherwise", meaning: "if not; in a different situation", kind: "spelling"},
    ]};
    recordTranslationShown(exercise, now);
    recordTranslationOutcome(exercise, assessment, {now});
    recordTranslationOutcome(exercise, assessment, {now: now + 1000});
    const word = getLocalVocabularyWords().find((item) => item.word === "otherwise");
    assert.equal(word.status, "needsPractice");
    assert.equal(word.attempts, 1);
    assert.equal(word.previousMistakes, 1);
    assert.equal(getLocalVocabularyWords().some((item) => item.word === "othervise"), false);
    const selected = pickWord();
    assert.equal(selected.target.word, "otherwise");
    recordTranslationOutcome({...selected, id: "otherwise-repeat", sentence: exercise.sentence},
        {meaning: "correct", word: "correct"}, {now: now + 2000});
    assert.equal(getLocalVocabularyWords().find((item) => item.word === "otherwise").status, "needsPractice");
    recordTranslationOutcome({...selected, id: "otherwise-fixed", sentence: "Одягни куртку, інакше змерзнеш."},
        {meaning: "correct", word: "correct"}, {now: now + 3000});
    const learned = getLocalVocabularyWords().find((item) => item.word === "otherwise");
    assert.equal(learned.status, "learned");
    assert.equal(learned.mastery.dueAt, now + 3000 + 14 * DAY);
});

test("an empty queue keeps serving grammar across consecutive shown exercises", () => {
    for (let index = 0; index < 8; index += 1) {
        const selected = chooseTranslationTargets({rulePool: ["PAST_SIMPLE"], now, random: () => 0});
        assert.equal(selected.focus, "grammar");
        assert.equal(selected.target, null);
        const exercise = {...selected, id: `empty-${index}`};
        assert.equal(canUseTranslationExercise(exercise, undefined, {now}), true);
        recordTranslationShown(exercise, now);
    }
    assert.equal(readTranslationPractice().position, 8);
});

test("a lexical error in grammar enters the queue and one correct use schedules a single fourteen-day review", () => {
    const exercise = grammarTask("lexical-error");
    recordTranslationShown(exercise, now);
    recordTranslationOutcome(exercise, {meaning: "incorrect", grammar: "correct", otherWords: [
        {word: "buy", meaning: "get something by paying", kind: "word_fit"},
    ]}, {now});
    const selected = chooseTranslationTargets({rulePool: ["PAST_SIMPLE"], now, random: () => 0});
    assert.equal(selected.focus, "word");
    assert.equal(selected.target.word, "buy");
    assert.equal(getLocalVocabularyWords()[0].status, "needsPractice");
    const wordExercise = {...selected, id: "buy-correct", sentence: "Я купив яблука."};
    const correctedAt = now + 1000;
    recordTranslationShown(wordExercise, correctedAt);
    recordTranslationOutcome(wordExercise, {meaning: "correct", word: "correct"}, {now: correctedAt});
    assert.equal(getLocalVocabularyWords()[0].status, "learned");
    assert.equal(pickWord(correctedAt + 14 * DAY - 1).focus, "grammar");
    assert.equal(pickWord(correctedAt + 14 * DAY).target.word, "buy");
});

test("grammar mistakes, hints and uncertain vocabulary do not create a word check", () => {
    recordTranslationOutcome(grammarTask("grammar-error"), {grammar: "incorrect", word: "incorrect"}, {now});
    recordTranslationOutcome(grammarTask("hinted"), {grammar: "correct", usedWords: [breadUse]}, {now, assisted: true});
    recordTranslationOutcome(grammarTask("uncertain"), {meaning: "uncertain", grammar: "uncertain",
        usedWords: [{word: "water", meaning: "a liquid"}], otherWords: [{word: "buy", meaning: "purchase", kind: "word_fit"}]}, {now});
    assert.equal(pickWord(now + 40 * DAY).focus, "grammar");
    assert.equal(getLocalVocabularyWords().some(({word}) => ["water", "buy"].includes(word)), false);
});

test("a word learned in grammar can complete its fourteen-day review in another grammar exercise", () => {
    recordTranslationOutcome(grammarTask("bread-first"), {meaning: "correct", grammar: "correct", usedWords: [breadUse]}, {now});
    assert.equal(getLocalVocabularyWords()[0].status, "learned");
    assert.notEqual(pickWord(now + 14 * DAY - 1)?.focus, "word");
    const due = pickWord(now + 14 * DAY);
    assert.equal(due.target.word, "bread");
    const cachedWord = {...due, id: "prefetched-bread"};
    assert.equal(canUseTranslationExercise(cachedWord, wordTurn(), {now: now + 14 * DAY}), true);
    recordTranslationOutcome(grammarTask("bread-early"), {meaning: "correct", grammar: "correct", usedWords: [breadUse]}, {now: now + 1000});
    assert.equal(getLocalVocabularyWords()[0].mastery.dueAt, now + 14 * DAY);
    recordTranslationOutcome(grammarTask("bread-review"), {meaning: "correct", grammar: "incorrect", usedWords: [breadUse]}, {now: now + 14 * DAY});
    assert.equal(canUseTranslationExercise(cachedWord, wordTurn(), {now: now + 14 * DAY}), false);
    assert.equal(getLocalVocabularyWords()[0].status, "learned");
    assert.equal(getLocalVocabularyWords()[0].mastery.reviewedAt, now + 14 * DAY);
    assert.equal(getLocalVocabularyWords()[0].mastery.dueAt, null);
    assert.equal(getLocalVocabularyWords()[0].attempts, 3);
    for (const day of [14, 30, 365]) assert.equal(pickWord(now + day * DAY).focus, "grammar");
});

test("returning after 32 days gives one overdue review and then stops scheduling that word", () => {
    recordTranslationOutcome(grammarTask("learn"), {meaning: "correct", grammar: "correct", usedWords: [breadUse]}, {now});
    const returnedAt = now + 32 * DAY;
    const selected = pickWord(returnedAt);
    assert.equal(selected.target.word, "bread");
    recordTranslationOutcome({...selected, id: "late-review", sentence: "Я печу хліб."}, {meaning: "correct", word: "correct"}, {now: returnedAt});
    assert.equal(getLocalVocabularyWords()[0].status, "learned");
    assert.equal(getLocalVocabularyWords()[0].mastery.reviewedAt, returnedAt);
    assert.equal(getLocalVocabularyWords()[0].mastery.dueAt, null);
    for (const day of [0, 14, 30, 365]) assert.equal(pickWord(returnedAt + day * DAY).focus, "grammar");
});

test("starter words and saved stale vocabulary tasks are rejected even if the old task was shown", () => {
    const home = {id: "old-home", focus: "word", target: {id: "home:place", word: "home", meaning: "the place where you live"}};
    recordTranslationShown(home, now);
    assert.equal(canUseTranslationExercise(home, undefined, {now}), false);
    assert.equal(pickWord().focus, "grammar");
    mergeVocabularyWords([{word: "home", definition: "the place where you live", attempts: 1, correctCount: 1, status: "needsPractice"}]);
    assert.equal(canUseTranslationExercise(home, wordTurn(), {now}), false);
    assert.equal(pickWord().focus, "grammar");
});

test("legacy mistakes without dated events are due; unassessed correct records are not", () => {
    mergeVocabularyWords([{word: "home", meaning: "a place", attempts: 1, correctCount: 1},
        {word: "reschedule", meaning: "arrange another time", ...vocabularyLevelMetadata("B2"), previousMistakes: 1}]);
    const selected = pickWord(now, {level: "A1"});
    assert.equal(selected.target.word, "reschedule");
    assert.equal(selected.target.level, "B2");
    const replacement = pickWord(now, {excluded: [selected]});
    assert.equal(replacement.focus, "grammar");
    assert.equal(readTranslationPractice().position, 0);
});

test("cached exercises follow queue changes without confusing different meanings of the same word", () => {
    recordTranslationOutcome({...task, id: "book-error"}, {word: "incorrect"}, {now});
    const selected = pickWord();
    const wordExercise = {...selected, id: "cached-reserve"};
    assert.equal(canUseTranslationExercise(wordExercise, wordTurn(), {now}), true);
    const otherSense = {...wordExercise, target: {...selected.target, id: "book:reading", meaning: "a work you read"}};
    assert.equal(canUseTranslationExercise(otherSense, wordTurn(), {now}), false);
    const grammar = {...grammarTask("cached-grammar")};
    assert.equal(canUseTranslationExercise(grammar, wordTurn(), {now}), false);
    recordTranslationOutcome({...wordExercise, id: "book-fixed", sentence: "Я забронював номер."}, {word: "correct"}, {now});
    assert.equal(canUseTranslationExercise(wordExercise, wordTurn(), {now}), false);
    assert.equal(canUseTranslationExercise(grammar, wordTurn(), {now}), true);
});

test("a legacy mistake recorded only by its date is still available for a word exercise", () => {
    mergeVocabularyWords([{word: "wait", meaning: "stay until something happens", lastMistakeAt: new Date(now).toISOString()}]);
    assert.equal(getLocalVocabularyWords()[0].status, "needsPractice");
    assert.equal(pickWord().target.word, "wait");
});

test("a completed vocabulary task cannot reopen as a fresh check even while the word remains due", () => {
    recordTranslationShown(task, now);
    recordTranslationOutcome(task, {meaning: "incorrect", word: "incorrect"}, {now});
    assert.equal(getLocalVocabularyWords()[0].attempts, 1);
    assert.equal(canUseTranslationExercise(task, undefined, {now: now + 1000}), false);
    const replacement = {...task, id: "fresh-check"};
    assert.equal(canUseTranslationExercise(replacement, wordTurn(), {now: now + 1000}), true);
});

test("completed grammar checks are not resumed, while an uncertain check remains retryable", () => {
    const first = grammarTask("completed-grammar");
    recordTranslationShown(first, now);
    recordTranslationOutcome(first, {meaning: "correct", grammar: "correct"}, {now});
    assert.equal(canUseTranslationExercise(first, undefined, {now}), false);
    const retry = grammarTask("uncertain-grammar");
    recordTranslationShown(retry, now + 1000);
    recordTranslationOutcome(retry, {meaning: "uncertain", grammar: "uncertain"}, {now: now + 1000});
    assert.equal(canUseTranslationExercise(retry, undefined, {now: now + 1000}), true);
    recordTranslationOutcome(retry, {meaning: "correct", grammar: "correct"}, {now: now + 2000});
    assert.equal(canUseTranslationExercise(retry, undefined, {now: now + 2000}), false);
});

test("a fresh accepted on-the-bus check increments attempts from one to two across a stale sync", () => {
    const bus = {word: "on the bus", id: "on the bus:in or travelling by a bus",
        meaning: "in or travelling by a bus", level: "A2"};
    const original = {...grammarTask("original-bus-error"), focus: "word", target: bus};
    recordTranslationShown(original, now);
    recordTranslationOutcome(original, {meaning: "incorrect", word: "incorrect"}, {now});
    const stale = getLocalVocabularyWords();
    assert.equal(stale[0].attempts, 1);
    assert.equal(canUseTranslationExercise(original, undefined, {now: now + 1000}), false);
    const exercise = {...pickWord(now + 1000), id: "fresh-bus-check",
        sentence: "Я сейчас в автобусе, немного задержусь."};
    assert.equal(exercise.target.word, "on the bus");
    recordTranslationShown(exercise, now + 1000);
    const accepted = {meaning: "correct", word: "correct", usedWords: [
        {word: bus.word, meaning: bus.meaning, translation: "в автобусе; на автобусе", level: "A2"},
    ]};
    recordTranslationOutcome(exercise, accepted, {locale: "ru-RU", now: now + 2000});
    recordTranslationOutcome(exercise, accepted, {locale: "ru-RU", now: now + 3000});
    mergeVocabularyWords(stale, "ru-RU");
    const words = getLocalVocabularyWords("ru-RU");
    assert.equal(words.length, 1);
    assert.equal(words[0].attempts, 2);
    assert.equal(words[0].correctCount, 1);
    assert.equal(words[0].mastery.successfulUses, 1);
    assert.equal(words[0].status, "learned");
    assert.equal(canUseTranslationExercise(exercise, undefined, {now: now + 3000}), false);
});

test("a grammar correction closes a lexical mistake, and its one follow-up can also happen in grammar", () => {
    const buy = {word: "buy", meaning: "get something by paying", translation: "купити", level: "A1"};
    recordTranslationOutcome(grammarTask("buy-error"), {meaning: "incorrect", grammar: "correct",
        otherWords: [{...buy, kind: "word_fit"}]}, {now});
    assert.equal(pickWord().target.word, "buy");
    const correctedAt = now + 1000;
    recordTranslationOutcome(grammarTask("buy-correct"), {meaning: "correct", grammar: "correct", usedWords: [buy]}, {now: correctedAt});
    assert.equal(getLocalVocabularyWords()[0].status, "learned");
    assert.equal(getLocalVocabularyWords()[0].attempts, 2);
    assert.equal(pickWord(correctedAt + 14 * DAY - 1).focus, "grammar");
    assert.equal(pickWord(correctedAt + 14 * DAY).target.word, "buy");
    recordTranslationOutcome(grammarTask("buy-review"), {meaning: "correct", grammar: "correct", usedWords: [buy]}, {now: correctedAt + 14 * DAY});
    recordTranslationOutcome(grammarTask("buy-later-use"), {meaning: "correct", grammar: "correct", usedWords: [buy]}, {now: correctedAt + 365 * DAY});
    assert.equal(getLocalVocabularyWords()[0].mastery.dueAt, null);
    assert.equal(getLocalVocabularyWords()[0].attempts, 4);
    assert.notEqual(pickWord(correctedAt + 365 * DAY)?.focus, "word");
});
