import assert from "node:assert/strict";
import {beforeEach, test} from "node:test";
import {
    buildTrainingTaskCacheKey, clearCachedTrainingTask, getCachedTrainingTask, setCachedTrainingTask,
    prefetchTrainingTask,
    getPendingTrainingTaskKeys,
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

test("a known corrupt sleep target is rejected even when saved under the current cache key", () => {
    const key = buildTrainingTaskCacheKey({scope: "level", level: "B2"});
    const bad = {textToTranslate: "Я проспав будильник.", rules: [], exercise: {focus: "word",
        target: {word: "sleep", meaning: "oversleep; sleep longer than intended"}}};
    assert.equal(setCachedTrainingTask(key, bad), null);
    localStorage.setItem("trainer_task_cache:" + key, JSON.stringify(bad));
    assert.equal(getCachedTrainingTask(key), null);
    const healthy = {...bad, exercise: {...bad.exercise, target: {word: "sleep", meaning: "rest with your eyes closed"}}};
    assert.deepEqual(setCachedTrainingTask(key, healthy), healthy);
    clearCachedTrainingTask(key);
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

test("an invalidated in-flight task cannot repopulate the cache or remove its replacement request", async () => {
    const key = "invalidated-prefetch";
    let finishOld;
    const old = prefetchTrainingTask(key, () => new Promise((resolve) => {finishOld = resolve;}));
    await Promise.resolve();
    clearCachedTrainingTask(key);
    let finishNew;
    const replacement = prefetchTrainingTask(key, () => new Promise((resolve) => {finishNew = resolve;}));
    await Promise.resolve();
    const oldTask = {textToTranslate: "Старе речення.", rules: ["PAST_SIMPLE"]};
    finishOld(oldTask);
    assert.equal(await old, null);
    assert.equal(getCachedTrainingTask(key), null);
    assert.ok(getPendingTrainingTaskKeys().includes(key));
    const joined = prefetchTrainingTask(key, () => assert.fail("must join the replacement request"));
    const newTask = {textToTranslate: "Нове речення.", rules: ["WAS_WERE"]};
    finishNew(newTask);
    assert.deepEqual(await replacement, newTask);
    assert.deepEqual(await joined, newTask);
    assert.deepEqual(getCachedTrainingTask(key), newTask);
    clearCachedTrainingTask(key);
});

test("clearing a task before its background request starts avoids the request entirely", async () => {
    const key = "cancelled-before-start";
    const pending = prefetchTrainingTask(key, () => assert.fail("cancelled generation must not start"));
    clearCachedTrainingTask(key);
    assert.equal(await pending, null);
    assert.equal(getCachedTrainingTask(key), null);
});

test("asynchronous mode discovery shares a translation cache but keeps different contexts separate", () => {
    const options = {scope: "level", level: "managed", locale: "uk-UA", taskType: 0};
    const key = buildTrainingTaskCacheKey({...options, taskMode: null});
    for (const taskMode of ["translations", "combined", "gaps"]) {
        assert.equal(buildTrainingTaskCacheKey({...options, taskMode}), key);
    }
    assert.notEqual(buildTrainingTaskCacheKey({...options, locale: "ru-RU"}), key);
    assert.notEqual(buildTrainingTaskCacheKey({...options, level: "advanced"}), key);
    assert.notEqual(buildTrainingTaskCacheKey({...options, scope: "rule", ruleId: "ARTICLES"}), key);
    assert.notEqual(buildTrainingTaskCacheKey({...options, taskType: 1}), key);
});

test("an already displayed task and its answer draft migrate from the previous mode key without generation", async () => {
    const key = buildTrainingTaskCacheKey({scope: "level", level: "managed", locale: "uk-UA"});
    const old = key.replace("|mode:translations|", "|mode:|");
    const current = {textToTranslate: "Я хочу кави.", rules: ["WOULD_LIKE_TO"], draftAnswer: "I'd like",
        exercise: {id: "draft-current", focus: "grammar", rule: "WOULD_LIKE_TO", variantId: "affirmative"}};
    localStorage.setItem("trainer_task_cache:" + old, JSON.stringify(current));
    assert.deepEqual(await prefetchTrainingTask(key, () => assert.fail("navigation must not generate a replacement")), current);
    assert.equal(localStorage.getItem("trainer_task_cache:" + old), null);
    assert.deepEqual(getCachedTrainingTask(key), current);
    clearCachedTrainingTask(key);
});

test("explicitly replacing the current task also removes old aliases rather than resurrecting them", () => {
    const key = buildTrainingTaskCacheKey({scope: "level", level: "managed", locale: "uk-UA"});
    for (const mode of ["", "combined"]) {
        const old = key.replace("|mode:translations|", `|mode:${mode}|`);
        localStorage.setItem("trainer_task_cache:" + old, JSON.stringify({textToTranslate: "Старе речення.", rules: ["PAST_SIMPLE"]}));
    }
    clearCachedTrainingTask(key);
    assert.equal(getCachedTrainingTask(key), null);
});

test("a preserved background request cannot populate another login's cache", async () => {
    const key = "owner-change-prefetch";
    localStorage.setItem("token", "local-owner-one");
    let finish;
    const first = prefetchTrainingTask(key, () => new Promise((resolve) => {finish = resolve;}));
    await Promise.resolve();
    localStorage.setItem("token", "local-owner-two");
    const current = {textToTranslate: "Нове речення.", rules: ["ARTICLES"]};
    assert.deepEqual(await prefetchTrainingTask(key, async () => current), current);
    finish({textToTranslate: "Старе речення.", rules: ["PAST_SIMPLE"]});
    assert.equal(await first, null);
    assert.deepEqual(getCachedTrainingTask(key), current);
    clearCachedTrainingTask(key);
});


test("old cached task formatting is repaired without losing draft, feedback or the prepared task", async () => {
    const key = buildTrainingTaskCacheKey({scope:'level',level:'A2'});
    const task = {textToTranslate:'— Я вдома.', textToTranslateOriginal:'— Я вдома.', rules:['TO_BE'],
        draftAnswer:'My unfinished answer', exercise:{id:'same-id',receiptKey:'same-proof',examples:['— I am home.']},
        feedbackState:{mode:'check',assessment:{meaning:'incorrect'}}};
    localStorage.setItem('trainer_task_cache:' + key, JSON.stringify(task));
    const repaired = getCachedTrainingTask(key);
    assert.equal(repaired.textToTranslate,'Я вдома.');assert.equal(repaired.draftAnswer,task.draftAnswer);
    assert.deepEqual(repaired.feedbackState,task.feedbackState);assert.equal(repaired.exercise.receiptKey,'same-proof');
    assert.equal(JSON.parse(localStorage.getItem('trainer_task_cache:' + key)).textToTranslate,'Я вдома.');
    assert.deepEqual(await prefetchTrainingTask(key, () => {throw Error('No new request');}), repaired);
    const dialogue = {...task,textToTranslate:'— Ти вдома?\n— Так.',exercise:{...task.exercise,examples:['— Are you home?\n— Yes.']}};
    assert.equal(setCachedTrainingTask(key,dialogue).textToTranslate,dialogue.textToTranslate);
});
