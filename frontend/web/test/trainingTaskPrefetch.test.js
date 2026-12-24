import assert from "node:assert/strict";
import {beforeEach, test} from "node:test";
import {createTrainingTaskPrefetch} from "../src/services/trainingTaskPrefetch.js";
import {clearCachedTrainingTask, getCachedTrainingTask, setCachedTrainingTask} from "../src/services/trainingTaskCache.js";
import {canUseTranslationExercise, chooseTranslationTargets, readTranslationPractice, recordTranslationOutcome,
    recordTranslationShown, requestTranslationExercise} from "../src/services/translationPractice.js";
import {getLocalVocabularyWords, mergeVocabularyWords} from "../src/services/vocabularyService.js";

beforeEach(() => {
    const values = new Map();
    globalThis.localStorage = {getItem: (key) => values.get(key) ?? null,
        setItem: (key, value) => values.set(key, String(value)), removeItem: (key) => values.delete(key)};
    globalThis.window = {localStorage};
});

const task = (id) => ({textToTranslate: `Речення ${id}.`, rules: ["PAST_SIMPLE"], allowed: true,
    exercise: {id, focus: "grammar", rule: "PAST_SIMPLE"}});

test("preparing one task starts immediately, shares duplicate starts, and leaves the visible task intact", async () => {
    const cacheKey = "visible-and-upcoming";
    const current = task("current");
    setCachedTrainingTask(cacheKey, current);
    const buffer = createTrainingTaskPrefetch();
    let finish;
    let calls = 0;
    const settings = {cacheKey, afterId: current.exercise.id, difficulty: "A2", load: () => {
        calls += 1;
        return new Promise((resolve) => {finish = resolve;});
    }};
    const first = buffer.start(settings);
    const duplicate = buffer.start(settings);
    await Promise.resolve();
    assert.equal(calls, 1);
    assert.equal(first, duplicate);
    assert.equal(buffer.plannedDifficulty(cacheKey), "A2");
    assert.deepEqual(getCachedTrainingTask(cacheKey), current);
    const consumed = buffer.consume(cacheKey);
    const next = task("next");
    finish(next);
    assert.deepEqual(await consumed, next);
    assert.deepEqual(getCachedTrainingTask(cacheKey), current);
    assert.equal(await buffer.consume(cacheKey), null);
    clearCachedTrainingTask(cacheKey);
});

test("a ready task is used without generating another, while a changed mode discards it", async () => {
    const buffer = createTrainingTaskPrefetch();
    const next = task("ready");
    await buffer.start({cacheKey: "ready-mode", afterId: "current", load: async () => next});
    assert.deepEqual(await buffer.consume("ready-mode"), next);
    await buffer.start({cacheKey: "old-mode", afterId: "current", load: async () => next});
    assert.equal(await buffer.consume("new-mode"), null);
});

test("visiting Vocabulary keeps the displayed task and reuses an in-flight next task on return", async () => {
    const cacheKey = "trainer-vocabulary-trainer";
    const current = {...task("visible"), draftAnswer: "I was"};
    setCachedTrainingTask(cacheKey, current);
    const firstMount = createTrainingTaskPrefetch();
    let calls = 0;
    let finish;
    const start = () => ({cacheKey, afterId: current.exercise.id, load: () => {
        calls += 1;
        return new Promise((resolve) => {finish = resolve;});
    }});
    const original = firstMount.start(start());
    await Promise.resolve();
    firstMount.suspend();
    assert.deepEqual(getCachedTrainingTask(cacheKey), current);
    const secondMount = createTrainingTaskPrefetch();
    const resumed = secondMount.start(start());
    assert.equal(calls, 1);
    finish(task("next-after-return"));
    await Promise.all([original, resumed]);
    assert.deepEqual(getCachedTrainingTask(cacheKey), current);
    assert.deepEqual(await secondMount.consume(cacheKey), task("next-after-return"));
    assert.equal(calls, 1);
    clearCachedTrainingTask(cacheKey);
});

test("a ready next task is also kept after leaving and returning to the trainer", async () => {
    const settings = {cacheKey: "ready-after-navigation", afterId: "current", load: async () => task("ready")};
    const previous = createTrainingTaskPrefetch();
    await previous.start(settings);
    previous.suspend();
    const current = createTrainingTaskPrefetch();
    await current.start({...settings, load: () => assert.fail("already prepared task must be reused")});
    assert.deepEqual(await current.consume(settings.cacheKey), task("ready"));
});

test("an in-flight exercise from the previous mode cannot consume or clear a newly prepared task", async () => {
    const buffer = createTrainingTaskPrefetch();
    let finishPrevious;
    const started = buffer.start({cacheKey: "previous", afterId: "previous-current", load: () => new Promise((resolve) => {
        finishPrevious = resolve;
    })});
    await Promise.resolve();
    const consuming = buffer.consume("previous");
    await buffer.start({cacheKey: "updated", afterId: "updated-current", load: async () => task("updated-next")});
    finishPrevious(task("previous-next"));
    await started;
    assert.equal(await consuming, null);
    assert.deepEqual(await buffer.consume("updated"), task("updated-next"));
});

test("clearing a pending buffer prevents late completion from being shown or restored", async () => {
    const buffer = createTrainingTaskPrefetch();
    let finish;
    const started = buffer.start({cacheKey: "left-trainer", afterId: "current",
        load: () => new Promise((resolve) => {finish = resolve;})});
    await Promise.resolve();
    const consuming = buffer.consume("left-trainer");
    buffer.clear();
    finish(task("too-late"));
    assert.equal(await started, null);
    assert.equal(await consuming, null);
    assert.equal(getCachedTrainingTask("left-trainer|next-after:current"), null);
});

test("a background empty queue does not become an unhandled error or a cached task", async () => {
    const buffer = createTrainingTaskPrefetch();
    assert.equal(await buffer.start({cacheKey: "empty-background", afterId: "current", load: async () => {
        throw Object.assign(new Error("No eligible targets."), {code: "PRACTICE_QUEUE_EMPTY"});
    }}), null);
    assert.equal(await buffer.consume("empty-background"), null);
});

test("prefetching after a displayed grammar task prepares the due word without recording another attempt", async () => {
    const now = Date.now();
    mergeVocabularyWords([{word: "bag", definition: "a container", attempts: 1, mistakeCount: 1}]);
    const current = {id: "grammar-visible", focus: "grammar", rule: "PAST_SIMPLE", sentence: "У мене була сумка."};
    recordTranslationShown(current, now);
    const stateBefore = readTranslationPractice();
    const settings = {rulePool: ["PAST_SIMPLE", "WAS_WERE"], excluded: [current], now, random: () => 0};
    const buffer = createTrainingTaskPrefetch();
    let calls = 0;
    await buffer.start({cacheKey: "due-word", afterId: current.id, load: () => requestTranslationExercise(settings, async (practice) => {
        calls += 1;
        return {allowed: true, textToTranslate: "Де твоя сумка?", rules: [], exercise: {...practice, id: "word-ready"}};
    })});
    assert.equal(calls, 1);
    assert.deepEqual(readTranslationPractice(), stateBefore);
    assert.equal(getLocalVocabularyWords()[0].attempts, 1);
    recordTranslationOutcome(current, {meaning: "correct", grammar: "correct"}, {now: now + 1000});
    const next = await buffer.consume("due-word");
    assert.equal(next.exercise.focus, "word");
    assert.equal(next.exercise.target.word, "bag");
    assert.equal(readTranslationPractice().position, 1);
});

test("an in-flight word is kept when the current grammar answer has already taught it", async () => {
    const now = Date.now();
    mergeVocabularyWords([{word: "bag", definition: "a container", attempts: 1, mistakeCount: 1}]);
    const current = {id: "grammar-learns-bag", focus: "grammar", rule: "PAST_SIMPLE", sentence: "У мене була сумка."};
    recordTranslationShown(current, now);
    const settings = {rulePool: ["PAST_SIMPLE", "WAS_WERE"], now, random: () => 0};
    const buffer = createTrainingTaskPrefetch();
    let finish;
    let calls = 0;
    const started = buffer.start({cacheKey: "learned-during-prefetch", afterId: current.id,
        load: () => requestTranslationExercise(settings, (practice) => new Promise((resolve) => {
            calls += 1;
            finish = () => resolve({allowed: true, textToTranslate: "Де твоя сумка?", rules: [], exercise: {...practice, id: "prepared-bag"}});
        }))});
    await Promise.resolve();
    recordTranslationOutcome(current, {meaning: "correct", grammar: "correct", usedWords: [
        {word: "bag", meaning: "a container", translation: "сумка"},
    ]}, {now: now + 1000});
    assert.equal(getLocalVocabularyWords()[0].status, "learned");
    const consumed = buffer.consume("learned-during-prefetch");
    finish();
    await started;
    const next = await consumed;
    assert.equal(next.exercise.id, "prepared-bag");
    assert.equal(next.exercise.target.word, "bag");
    assert.equal(canUseTranslationExercise(next.exercise, undefined, settings), false);
    assert.equal(calls, 1);
    assert.equal(getLocalVocabularyWords()[0].attempts, 2);
    recordTranslationShown({...next.exercise, sentence: next.textToTranslate}, now + 2000);
    assert.equal(chooseTranslationTargets({...settings, now: now + 2000}).focus, "grammar");
    assert.equal(await buffer.consume("learned-during-prefetch"), null);
});

test("a ready grammar exercise survives a new higher-priority error until it has been shown", async () => {
    const now = Date.now();
    const current = {id: "word-reveals-articles-error", focus: "word", sentence: "Це моя сумка.",
        target: {id: "bag:a container", word: "bag", meaning: "a container"}};
    mergeVocabularyWords([{word: "bag", definition: "a container", attempts: 1, mistakeCount: 1}]);
    recordTranslationShown(current, now);
    const settings = {rulePool: ["PAST_SIMPLE", "ARTICLES"], now, random: () => 0};
    const buffer = createTrainingTaskPrefetch();
    let calls = 0;
    await buffer.start({cacheKey: "new-grammar-error", afterId: current.id,
        load: () => requestTranslationExercise(settings, async (practice) => {
            calls += 1;
            assert.equal(practice.rule, "PAST_SIMPLE");
            return {...task("prepared-past-simple"), exercise: {...practice, id: "prepared-past-simple"}};
        })});
    recordTranslationOutcome(current, {meaning: "correct", word: "correct", otherGrammar: [
        {rule: "ARTICLES", outcome: "incorrect"},
    ]}, {now: now + 1000});
    assert.equal(chooseTranslationTargets({...settings, now: now + 1000}).rule, "ARTICLES");
    const next = await buffer.consume("new-grammar-error");
    assert.equal(next.exercise.rule, "PAST_SIMPLE");
    assert.equal(canUseTranslationExercise(next.exercise, undefined, settings), false);
    assert.equal(calls, 1);
    recordTranslationShown({...next.exercise, sentence: next.textToTranslate}, now + 2000);
    assert.equal(chooseTranslationTargets({...settings, now: now + 2000}).rule, "ARTICLES");
});

test("preparing after evaluation uses the updated grammar priority and Continue consumes that task", async () => {
    const now = Date.now();
    const current = {id: 'onboarding-current', focus: 'grammar', rule: 'PAST_SIMPLE', sentence: 'Вчора я пішов у магазин.'};
    const buffer = createTrainingTaskPrefetch();
    recordTranslationShown(current, now);
    recordTranslationOutcome(current, {meaning: 'correct', grammar: 'correct', otherGrammar: [
        {rule: 'ARTICLES', outcome: 'incorrect'},
    ]}, {now: now + 1000});
    const evaluatedProgress = readTranslationPractice();
    let calls = 0;
    await buffer.start({cacheKey: 'onboarding-after-evaluation', afterId: current.id,
        load: () => requestTranslationExercise({rulePool: ['PAST_SIMPLE', 'ARTICLES'], now: now + 1000, random: () => 0}, async practice => {
            calls++;
            assert.equal(practice.rule, 'ARTICLES', 'Selection sees the error recorded by the finished evaluation');
            return {...task('onboarding-next'), exercise: {...practice, id: 'onboarding-next'}};
        })});
    assert.equal(calls, 1, 'The next request starts while feedback is displayed');
    assert.deepEqual(readTranslationPractice(), evaluatedProgress, 'Preparation does not record an extra attempt');
    assert.equal((await buffer.consume('onboarding-after-evaluation')).exercise.id, 'onboarding-next');
    assert.equal(calls, 1, 'Continue reuses the prepared task');
});

test("a prepared exercise with an explicit access denial is not shown", async () => {
    const buffer = createTrainingTaskPrefetch();
    await buffer.start({cacheKey: "denied-prefetch", afterId: "current", load: async () => ({...task("denied"), allowed: false})});
    assert.equal(await buffer.consume("denied-prefetch"), null);
});
