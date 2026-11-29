import assert from "node:assert/strict";
import {beforeEach, test} from "node:test";
import {
    buildTrainingTaskCacheKey, clearCachedTrainingTask, getCachedTrainingTask, setCachedTrainingTask,
    prefetchTrainingTask,
} from "../src/services/trainingTaskCache.js";

beforeEach(() => {
    const values = new Map();
    globalThis.localStorage = {
        getItem: (key) => values.get(key) ?? null,
        setItem: (key, value) => values.set(key, value),
        removeItem: (key) => values.delete(key),
    };
});

test("word exercises survive the cache without a fabricated grammar rule", () => {
    const key = buildTrainingTaskCacheKey({scope: "level", level: "A2"});
    const task = {textToTranslate: "Можна позичити зарядку?", rules: [],
        exercise: {id: "word", focus: "word", rule: null, target: {word: "borrow"}}};
    assert.deepEqual(setCachedTrainingTask(key, task), task);
    assert.deepEqual(getCachedTrainingTask(key), task);
    clearCachedTrainingTask(key);
    localStorage.setItem("trainer_task_cache:" + key, JSON.stringify(task));
    assert.deepEqual(getCachedTrainingTask(key), task);
    clearCachedTrainingTask(key);
});

test("incomplete exercises are not cached", () => {
    const key = buildTrainingTaskCacheKey({scope: "rule", ruleId: "CAN_CANT"});
    assert.equal(setCachedTrainingTask(key, {textToTranslate: "Речення", rules: []}), null);
    assert.equal(setCachedTrainingTask(key, {textToTranslate: "Речення", rules: [],
        exercise: {focus: "word", target: null}}), null);
    assert.equal(getCachedTrainingTask(key), null);
});

test("an exhausted queue remains identifiable when a foreground load joins an in-flight prefetch", async () => {
    const key = buildTrainingTaskCacheKey({scope: "level", level: "A2"});
    const background = prefetchTrainingTask(key, async () => {
        throw Object.assign(new Error("No reviews are due."), {code: "PRACTICE_QUEUE_EMPTY"});
    });
    const foreground = prefetchTrainingTask(key, () => assert.fail("must reuse the in-flight request"));
    await Promise.all([assert.rejects(background, {code: "PRACTICE_QUEUE_EMPTY"}),
        assert.rejects(foreground, {code: "PRACTICE_QUEUE_EMPTY"})]);
    assert.equal(getCachedTrainingTask(key), null);
});
