import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import {
    canUseTranslationExercise, chooseTranslationTargets, readTranslationPractice, recordTranslationOutcome, recordTranslationShown,
} from "../src/services/translationPractice.js";

const DAY = 86400000;
const now = 50 * DAY;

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

test("word exercises update only vocabulary and duplicate submissions do not add mastery", () => {
    recordTranslationOutcome(task, { grammar: "incorrect", word: "correct" }, { now });
    recordTranslationOutcome(task, { grammar: "correct", word: "correct" }, { now });
    const state = readTranslationPractice();
    assert.deepEqual(state.grammar, {});
    assert.equal(state.vocabulary[target.id].lastIndependent.outcome, "correct");
    assert.equal(state.vocabulary[target.id].dueAt, now + DAY);
    assert.equal(state.vocabulary[target.id].history.length, 1);
});

test("spacing advances after independent success in a different sentence on a later day", () => {
    recordTranslationOutcome(task, { grammar: "correct", word: "correct" }, { now });
    recordTranslationOutcome({ ...task, id: "two" }, { grammar: "correct", word: "correct" }, { now: now + DAY });
    assert.equal(readTranslationPractice().vocabulary[target.id].stage, 1);
    const later = now + 2 * DAY;
    recordTranslationOutcome({ ...task, id: "three", sentence: "Я забронював квиток." },
        { grammar: "correct", word: "correct" }, { now: later });
    assert.equal(readTranslationPractice().vocabulary[target.id].dueAt, later + 3 * DAY);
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

test("shown exercises alternate grammar and words, with retries staying on the same focus", () => {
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

test("the current cached exercise resumes, but stale exercises cannot break alternation", () => {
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

test("repeated Mixed Conditional mistakes leave three other rules before another attempt", () => {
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
        assert.equal(chooseTranslationTargets(settings).rule, mixed);
    }
});
