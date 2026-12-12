import assert from "node:assert/strict";
import {beforeEach, test} from "node:test";
import {buildTrainingTaskCacheKey, clearCachedTrainingTask, setCachedTrainingTask} from "../src/services/trainingTaskCache.js";
import {getResumableTrainingTask} from "../src/services/trainingTaskResume.js";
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
test("unshown prefetched exercises use normal queue validation", () => {
    setCachedTrainingTask(key(), task());
    assert.equal(getResumableTrainingTask(key()), null);
});
test("completed exercises are never restored", () => {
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
