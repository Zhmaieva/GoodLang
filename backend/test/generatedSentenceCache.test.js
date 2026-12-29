import {backgroundTasks} from "../core/backgroundTasks.js";
import assert from "node:assert/strict";
import {test} from "node:test";
import {buildSentenceCacheKey, createGeneratedSentenceCache} from "../core/generatedSentenceCache.js";

const options = {targetRules: ["PREP_TIME"], level: "A2", targetLocale: "uk-UA",
    practice: {focus: "grammar", rule: "PREP_TIME", variantId: "on", recentSentences: []}};
const pair = (text = "Зустрінемось у п’ятницю.") => ({rules: ["PREP_TIME"], variantId: "on", text,
    en: ["Let's meet on Friday."], hint: "", context: ""});
function storage() {
    const records = new Map();
    return {records, read: async (key) => [...records.values()].filter((row) => row.key === key),
        save: async (row) => {records.set(row.id, structuredClone(row));}};
}

test("keys share across users and runtime models but separate language, level, rule parts and word senses", () => {
    const key = buildSentenceCacheKey(options);
    assert.equal(buildSentenceCacheKey({...options, model: "another-model", practice: {...options.practice,
        id: "another-exercise", reason: "review", recentSentences: ["Інше."], seenSentences: ["Давнє."],
        knownVocabulary: [{word: "private"}]}}), key);
    for (const change of [{targetLocale: "ru-RU"}, {level: "B1"},
        {practice: {...options.practice, variantId: "at"}}, {targetRules: ["PREP_PLACE"]}]) {
        assert.notEqual(buildSentenceCacheKey({...options, ...change}), key);
    }
    const word = {level: "A2", practice: {focus: "word", target: {word: "book", meaning: "reserve a place"}}};
    assert.equal(buildSentenceCacheKey(word), buildSentenceCacheKey({...word, practice: {...word.practice,
        target: {...word.practice.target, id: "another-user", level: "B2"}}}));
    assert.notEqual(buildSentenceCacheKey(word), buildSentenceCacheKey({...word, practice: {focus: "word",
        target: {word: "book", meaning: "a work you read"}}}));
    assert.notEqual(buildSentenceCacheKey({practice: {focus: "word", target: {word: "polish", meaning: "Polish"}}}),
        buildSentenceCacheKey({practice: {focus: "word", target: {word: "polish", meaning: "polish"}}}));
    assert.notEqual(buildSentenceCacheKey({...options, practice: null}), key);
    assert.equal(buildSentenceCacheKey({...word, practice: {focus: "word", target: {
        word: "sleep", meaning: "oversleep; sleep longer than intended"}}}), null);
});

test("approval reuse checks exact answers and context and survives a cache restart", async () => {
    const repository = storage();
    const cache = createGeneratedSentenceCache({repository});
    await cache.get(options, async () => pair());
    for (const bank of [cache, createGeneratedSentenceCache({repository})]) {
        assert.deepEqual(await bank.approved(options, pair()), pair());
        assert.equal(await bank.approved(options, {...pair(), en: ['A different answer.']}), null);
        assert.equal(await bank.approved(options, {...pair(), context: 'Different context.'}), null);
        assert.equal(await bank.approved(options, {...pair(), text: 'Different source.'}), null);
        for (const change of [{targetLocale: 'pl-PL'}, {level: 'B1'}, {practice: {...options.practice, variantId: 'at'}}]) {
            assert.equal(await bank.approved({...options, ...change}, pair()), null);
        }
    }
});

test("one validated generation serves other users without sharing answers, feedback or mutable objects", async () => {
    const repository = storage();
    const cache = createGeneratedSentenceCache({repository});
    let aiCalls = 0;
    await cache.get(options, async () => {aiCalls += 2; return {...pair(), exerciseId: "private-id",
        reason: "review", userAnswer: "private learner text", feedback: "private feedback"};});
    const hit = await cache.get({...options, practice: {...options.practice, id: "other-user"}}, () => assert.fail("cache hit"));
    assert.deepEqual(hit, pair());
    hit.en[0] = "mutated";
    assert.deepEqual(await cache.get(options, () => assert.fail("cache hit")), pair());
    assert.equal(aiCalls, 2);
    assert.equal(repository.records.size, 1);
    assert.doesNotMatch(JSON.stringify([...repository.records.values()]), /private|userAnswer|feedback|exerciseId/);
});

test("simultaneous cold requests generate and quality-check once", async () => {
    const cache = createGeneratedSentenceCache({repository: storage()});
    let finish;
    let calls = 0;
    const generate = () => {calls++; return new Promise((resolve) => {finish = resolve;});};
    const first = cache.get(options, generate);
    const second = cache.get(options, generate);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(calls, 1);
    finish(pair());
    assert.deepEqual(await first, pair());
    assert.deepEqual(await second, pair());
    assert.equal(calls, 1);
});

test("recent sentences and older target history exclude shared pairs without entering the key", async () => {
    const cache = createGeneratedSentenceCache({repository: storage(), random: () => 0});
    await cache.get(options, async () => pair());
    const previous = {...options, practice: {...options.practice, seenSentences: ["ЗУСТРІНЕМОСЬ У П'ЯТНИЦЮ!"]}};
    assert.equal((await cache.get(previous, async () => pair("Курси почнуться в понеділок."))).text, "Курси почнуться в понеділок.");
    assert.equal((await cache.get(previous, () => assert.fail("the unseen alternative is ready"))).text, "Курси почнуться в понеділок.");
    const exhausted = {...previous, avoidSentence: "Курси почнуться в понеділок."};
    assert.equal((await cache.get(exhausted, async () => pair("Я повернуся у вівторок."))).text, "Я повернуся у вівторок.");
    const recent = {...options, practice: {...options.practice, recentSentences: ["Зустрінемось у п’ятницю."],
        seenSentences: ["Курси почнуться в понеділок.", "Я повернуся у вівторок."]}};
    await assert.rejects(cache.get(recent, async () => pair()), {code: "AI_PRACTICE_PAIR"});
});

test("a waiting user's exclusion still applies to a concurrently generated pair", async () => {
    const cache = createGeneratedSentenceCache({repository: storage()});
    let finish;
    const first = cache.get(options, () => new Promise((resolve) => {finish = resolve;}));
    const nextOptions = {...options, practice: {...options.practice, seenSentences: [pair().text]}};
    const second = cache.get(nextOptions, async () => pair("Я повернуся у вівторок."));
    await new Promise((resolve) => setImmediate(resolve));
    finish(pair());
    assert.equal((await first).text, pair().text);
    assert.equal((await second).text, "Я повернуся у вівторок.");
});

test("failed quality checks leave no cached result or stuck pending request", async () => {
    const repository = storage();
    const cache = createGeneratedSentenceCache({repository});
    await assert.rejects(cache.get(options, async () => {throw Object.assign(new Error("Rejected by quality checker"),
        {code: "AI_PRACTICE_PAIR"});}), {code: "AI_PRACTICE_PAIR"});
    assert.equal(repository.records.size, 0);
    assert.deepEqual(await cache.get(options, async () => pair()), pair());
});

test("sentences and hints remain reusable after years and a backend restart", async () => {
    const repository = storage();
    let now = 1000;
    const sample = {...pair(), hint: "Use on before a day of the week."};
    const cache = createGeneratedSentenceCache({repository, now: () => now});
    await cache.get(options, async () => sample);
    assert.ok([...repository.records.values()].every((entry) => !Object.hasOwn(entry, "expiresAt")));
    now += 20 * 365 * 86400000;
    assert.deepEqual(await cache.get(options, () => assert.fail("memory must not expire")), sample);
    const restarted = createGeneratedSentenceCache({repository, now: () => now});
    assert.deepEqual(await restarted.get(options, () => assert.fail("stored pair must not expire")), sample);
    const exercise = {...options.practice, sampleKey: buildSentenceCacheKey(options), generationLevel: options.level};
    assert.deepEqual(await restarted.verified({exercise, source: sample.text, locale: options.targetLocale}), sample);
});

test("legacy expiry dates do not discard still-compatible paid examples", async () => {
    const repository = storage();
    const key = buildSentenceCacheKey(options);
    repository.records.set("legacy", {id: "legacy", key, sample: pair(), createdAt: 1000, expiresAt: 2000});
    const cache = createGeneratedSentenceCache({repository, now: () => 1000000});
    assert.deepEqual(await cache.get(options, () => assert.fail("reuse legacy pair")), pair());
});

test("malformed or incompatible stored targets are rejected even without time expiry", async () => {
    const invalid = storage();
    const key = buildSentenceCacheKey(options);
    for (const [id, sample] of [["wrong-part", {...pair(), variantId: "in"}], ["wrong-rule", {...pair(), rules: ["PREP_PLACE"]}],
        ["corrupt", {...pair(), en: []}]]) invalid.records.set(id, {id, key, sample, createdAt: 1000});
    const fresh = createGeneratedSentenceCache({repository: invalid, now: () => 1000000});
    assert.equal((await fresh.get(options, async () => pair("Новий приклад."))).text, "Новий приклад.");
});

test("word pools preserve verified inflections while dictionary repairs are never shared", async () => {
    const repository = storage();
    const cache = createGeneratedSentenceCache({repository});
    const word = {level: "A2", practice: {focus: "word", target: {word: "lie", meaning: "rest in a horizontal position"}}};
    const lying = {rules: [], text: "Я весь день пролежав у ліжку.", en: ["I lay in bed all day."],
        targetUses: [{word: "lie", fragment: "lay"}], hint: "", context: ""};
    await cache.get(word, async () => lying);
    assert.deepEqual(await cache.get(word, () => assert.fail("shared lie pair")), lying);
    const unrelated = {...word, practice: {focus: "word", target: {word: "lie", meaning: "tell an untruth"}}};
    await cache.get(unrelated, async () => ({...lying, target: {word: "different", meaning: "a repaired target"}}));
    assert.equal(repository.records.size, 1);
    assert.deepEqual(await cache.get(unrelated, async () => ({...lying, target: {word: "different"}})),
        {...lying, target: {word: "different"}});
});

test("storage outages keep the in-memory cache usable", async () => {
    const repository = {read: async () => {throw Error("offline");}, save: async () => {throw Error("offline");}};
    const cache = createGeneratedSentenceCache({repository});
    await cache.get(options, async () => pair());
    assert.deepEqual(await cache.get(options, () => assert.fail("memory hit during outage")), pair());
});

test("the full durable bank serves unseen examples and verifies old exercises beyond the hot pool", async () => {
    const {mkdtemp, rm} = await import("node:fs/promises");
    const {tmpdir} = await import("node:os");const {join} = await import("node:path");
    const {createTranslationSamplesRepository} = await import("../database/repositories/translationSamplesRepository.js");
    const directory = await mkdtemp(join(tmpdir(), "goodlang-full-bank-"));
    try {
        let now = 1000;
        const repository = () => createTranslationSamplesRepository({filePath: join(directory, "sentences.json"), mongoEnabled: false,
            poolSize: 2, maxKeys: 1, now: () => now});
        const bank = createGeneratedSentenceCache({repository: repository(), poolSize: 2, maxKeys: 1, now: () => now});
        const seen = [];
        for (let i = 1; i <= 16; i++) {
            now++;
            const sample = await bank.get({...options, practice: {...options.practice, seenSentences: [...seen]}}, async () => pair(`Приклад ${i}.`));
            seen.push(sample.text);
        }
        const restarted = createGeneratedSentenceCache({repository: repository(), poolSize: 2, maxKeys: 1});
        const available = await restarted.get({...options, practice: {...options.practice, seenSentences: seen.slice(-12)}},
            () => assert.fail("an older unseen paid example must be found in the archive"));
        assert.ok(seen.slice(0, 4).includes(available.text));
        const exercise = {...options.practice, sampleKey: buildSentenceCacheKey(options), generationLevel: options.level};
        assert.equal((await restarted.verified({exercise, source: seen[0], locale: options.targetLocale})).text, seen[0]);
        assert.equal((await restarted.get({...options, practice: {...options.practice, seenSentences: seen}},
            async () => pair("Новий приклад після всіх побачених."))).text, "Новий приклад після всіх побачених.");
    } finally {await rm(directory, {recursive: true, force: true});}
});

test("a persisted sentence is served while optional MongoDB connection is stalled", async () => {
    const {mkdtemp, writeFile, rm} = await import("node:fs/promises");
    const {tmpdir} = await import("node:os");
    const {join} = await import("node:path");
    const {createTranslationSamplesRepository} = await import("../database/repositories/translationSamplesRepository.js");
    const directory = await mkdtemp(join(tmpdir(), "goodlang-local-first-"));
    let timer;
    try {
        const key = buildSentenceCacheKey(options), filePath = join(directory, "sentences.json");
        await writeFile(filePath, JSON.stringify({schema: 1, entries: [{key, id: "a".repeat(64), createdAt: Date.now(), sample: pair()}]}));
        const repository = createTranslationSamplesRepository({filePath, connect: () => new Promise(() => {})});
        const cache = createGeneratedSentenceCache({repository});
        const result = await Promise.race([cache.get(options, () => assert.fail("A cached pair needs no generation")),
            new Promise((_, reject) => {timer = setTimeout(() => reject(Error("A local hit waited for MongoDB")), 400);})]);
        assert.equal(result.text, pair().text);
    } finally {clearTimeout(timer); await rm(directory, {recursive: true, force: true});}
});


test("legacy contextual samples are replaced while localized context survives a cache restart", async () => {
    const repository = storage();
    const key = buildSentenceCacheKey(options);
    repository.records.set("legacy-context", {id: "legacy-context", key, createdAt: Date.now(),
        sample: {...pair(), context: "Two people arrange a meeting."}});
    let loads = 0;
    const localized = {...pair(), context: "Двоє людей домовляються про зустріч.", contextLocale: "uk-UA"};
    const bank = createGeneratedSentenceCache({repository});
    const task = await bank.get(options, async () => {loads++; return localized;});
    assert.equal(task.context, localized.context);assert.equal(loads, 1);
    const restored = await createGeneratedSentenceCache({repository}).get(options, () => {throw Error("Localized cache is reusable");});
    assert.equal(restored.context, localized.context);assert.equal(restored.contextLocale, "uk-UA");
});


test("legacy dash-prefixed samples are repaired in storage without generation and still verify", async () => {
    const repository = storage(), key = buildSentenceCacheKey(options);
    const legacy = {...pair(), text: '— Зустрінемось у п’ятницю.', en: ["— Let's meet on Friday."]};
    repository.records.set('dash-prefix', {id:'dash-prefix', key, createdAt: Date.now(), sample:legacy});
    const bank = createGeneratedSentenceCache({repository});
    const sample = await bank.get(options, () => {throw Error('No AI call for formatting repair');});
    assert.equal(sample.text, 'Зустрінемось у п’ятницю.');assert.equal(sample.en[0], "Let's meet on Friday.");
    await backgroundTasks.drain();
    assert.equal(repository.records.get('dash-prefix').sample.text, sample.text);
    const exercise = {focus:'grammar', rule:'PREP_TIME', variantId:'on', generationLevel:'A2', sampleKey:key};
    assert.equal((await bank.verified({exercise, source:legacy.text, locale:'uk-UA'})).text, sample.text);
    const restored = await createGeneratedSentenceCache({repository}).get(options, () => {throw Error('No AI after restart');});
    assert.deepEqual(restored, sample);
});
test("cached real dialogue is reused verbatim without generation", async () => {
    const repository = storage(), key = buildSentenceCacheKey(options);
    const sample = {...pair(), text:'— Зустрінемось у п’ятницю?\n— Так.', en:["— Shall we meet on Friday?\n— Yes."]};
    repository.records.set('dialogue', {id:'dialogue', key, createdAt:Date.now(), sample});
    assert.deepEqual(await createGeneratedSentenceCache({repository}).get(options, () => {throw Error('No AI');}), sample);
});
