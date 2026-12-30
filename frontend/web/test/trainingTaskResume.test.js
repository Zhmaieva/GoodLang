import assert from "node:assert/strict";
import {beforeEach, test} from "node:test";
import {buildTrainingTaskCacheKey, clearCachedTrainingTask, setCachedTrainingTask} from "../src/services/trainingTaskCache.js";
import {getResumableTrainingFeedback, getResumableTrainingTask} from "../src/services/trainingTaskResume.js";
import {recordTranslationShown, recordTranslationOutcome} from "../src/services/translationPractice.js";

beforeEach(() => {
    const values = new Map();
    globalThis.localStorage = {getItem: key => values.get(key) ?? null,
        setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key)};
    globalThis.window = {localStorage};
});
const key = (locale = "uk-UA") => buildTrainingTaskCacheKey({scope: "level", level: "managed", locale});
const task = () => ({taskType: 0, textToTranslate: "Це книжка.", rules: ["ARTICLES"], draftAnswer: "This is a",
    exercise: {id: "resume-article", focus: "grammar", rule: "ARTICLES", variantId: "indefinite"}});
function display(data = task()) {
    setCachedTrainingTask(key(), data);
    recordTranslationShown(data.exercise);
    return data;
}

test("displayed unanswered exercise and draft restore synchronously", () => {
    const data = display();
    assert.deepEqual(getResumableTrainingTask(key()), data);
});
test("a trainer keeps its displayed draft after other trainers fill the recent feed", () => {
    const data = display({...task(), displayed: true});
    for (let i = 0; i < 20; i++) recordTranslationShown({id: `other-${i}`, focus: "grammar", rule: "DEMONSTRATIVES", variantId: "these"});
    assert.deepEqual(getResumableTrainingTask(key()), data);
    recordTranslationOutcome(data.exercise, {meaning: "correct", grammar: "correct"});
    assert.equal(getResumableTrainingTask(key()), null, "The local display marker cannot reopen a completed exercise");
});
test("unshown prefetched exercises use normal queue validation", () => {
    setCachedTrainingTask(key(), task());
    assert.equal(getResumableTrainingTask(key()), null);
});
test("completed exercises cannot resume as unanswered tasks", () => {
    const data = display();
    recordTranslationOutcome(data.exercise, {meaning: "correct", grammar: "correct",
        grammarChecks: [{rule: "ARTICLES", variantId: "indefinite", outcome: "correct"}]});
    assert.equal(getResumableTrainingTask(key()), null);
});
test("different locale, rule context and cleared cache do not restore an old exercise", () => {
    display();
    assert.equal(getResumableTrainingTask(key("pl-PL")), null);
    assert.equal(getResumableTrainingTask(buildTrainingTaskCacheKey({scope: "rule", ruleId: "ARTICLES", locale: "uk-UA"})), null);
    clearCachedTrainingTask(key());
    assert.equal(getResumableTrainingTask(key()), null);
});
test("invalid variants, blocked exercises and unsupported task types cannot resume", () => {
    for (const data of [{...task(), allowed: false}, {...task(), taskType: 1},
        {...task(), exercise: {...task().exercise, variantId: "removed"}}]) {
        display(data);
        assert.equal(getResumableTrainingTask(key()), null);
    }
});
test("phrasal verb exercises restore their draft without needing a grammar rule", () => {
    const data = display({...task(), rules: [], exercise: {id: "resume-word", focus: "word",
        target: {id: "call-off", word: "call off", meaning: "cancel an event"}}});
    assert.deepEqual(getResumableTrainingTask(key()), data);
});


const feedback = {meaning: "correct", grammar: "correct", word: "untested", feedback: "", grammarChecks: [], usedWords: []};
test("checked feedback and answer restore synchronously without scoring or queue advancement", () => {
    const data = display();
    recordTranslationOutcome(data.exercise, feedback);
    const checked = {...data, draftAnswer: "This is a book.", feedbackState: {mode: "next", assessment: feedback}};
    setCachedTrainingTask(key(), checked);
    const before = localStorage.getItem("goodlang_translation_practice_v1");
    assert.deepEqual(getResumableTrainingFeedback(key()), checked);
    assert.equal(getResumableTrainingTask(key()), null, "completed feedback is not an unanswered exercise");
    assert.equal(localStorage.getItem("goodlang_translation_practice_v1"), before);
});
test("uncertain feedback, a revealed example and an explicit retry retain their view and draft", () => {
    for (const [mode, assessment] of [["next", {...feedback, meaning: "uncertain"}],
        ["next", {revealed: true, correctAnswer: "This is a book."}], ["check", feedback]]) {
        const data = display({...task(), feedbackState: {mode, assessment}});
        assert.deepEqual(getResumableTrainingFeedback(key()), data);
        assert.equal(getResumableTrainingTask(key()), null);
    }
});
test("Continue invalidation and locale or rule changes cannot resurrect old feedback", () => {
    display({...task(), feedbackState: {mode: "next", assessment: feedback}});
    assert.equal(getResumableTrainingFeedback(key("fr-FR")), null);
    assert.equal(getResumableTrainingFeedback(buildTrainingTaskCacheKey({scope: "rule", ruleId: "ARTICLES", locale: "uk-UA"})), null);
    clearCachedTrainingTask(key());
    assert.equal(getResumableTrainingFeedback(key()), null);
});
test("malformed or unshown feedback cannot bypass normal exercise validation", () => {
    const valid = {...task(), feedbackState: {mode: "next", assessment: feedback}};
    setCachedTrainingTask(key(), valid);
    assert.equal(getResumableTrainingFeedback(key()), null);
    for (const data of [{...valid, feedbackState: {mode: "other", assessment: feedback}},
        {...valid, feedbackState: {mode: "next", assessment: {}}}, {...valid, allowed: false},
        {...valid, exercise: {...valid.exercise, variantId: "removed"}}]) {
        display(data);
        assert.equal(getResumableTrainingFeedback(key()), null);
    }
});


test("untouched legacy situations refresh, while current native-language contexts and learner drafts survive", () => {
    const legacy = {...task(), draftAnswer: "", exercise: {...task().exercise, context: "Someone leaves a room."}};
    display(legacy);
    assert.equal(getResumableTrainingTask(key()), null);
    const localized = {...legacy, exercise: {...legacy.exercise, context: "Людина виходить із кімнати.", contextLocale: "uk-UA"}};
    display(localized);assert.deepEqual(getResumableTrainingTask(key()), localized);
    const draft = {...legacy, draftAnswer: "I need to"};
    display(draft);assert.deepEqual(getResumableTrainingTask(key()), draft);
});
