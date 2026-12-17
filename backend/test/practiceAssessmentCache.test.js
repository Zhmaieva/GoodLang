import {backgroundTasks} from "../core/backgroundTasks.js";
import assert from "node:assert/strict";
import {test} from "node:test";
import {mkdtemp, readFile, rm, writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {ASSESSMENT_CACHE_VERSION, createPracticeAssessmentCache, localExampleAssessment, normalizeExampleAnswer} from "../core/practiceAssessmentCache.js";
import {createPersistentValueCache} from "../core/persistentValueCache.js";
import {buildSentenceCacheKey, createGeneratedSentenceCache} from "../core/generatedSentenceCache.js";

function storage() {
    const rows = new Map();
    return {rows, read: async (key) => rows.has(key) ? [structuredClone(rows.get(key))] : [],
        save: async (row) => {rows.set(row.key, structuredClone(row));}};
}
const exercise = {id: "one", focus: "grammar", rule: "MAY_MIGHT", variantId: "might", generationLevel: "A2", sampleKey: "a".repeat(64)};
const args = {exercise, source: "Мабуть, я прийду пізніше.", userEnglish: "I might comes later.", locale: "uk-UA", model: "test-model"};
const assessment = {meaning: "correct", grammar: "incorrect", word: "untested", usedWords: [], grammarChecks: [], feedback: "Use come."};

test("local confirmation permits only narrow harmless formatting changes", () => {
    const verified = {en: ["I might come later."]};
    assert.equal(localExampleAssessment(exercise, " I might come later ", verified).grammarChecks[0].variantId, "might");
    for (const answer of ["I might not come later.", "I might comes later.", "Might I come later?", "I might come, later.", "i might come later."]) {
        assert.equal(localExampleAssessment(exercise, answer, verified), null);
    }
    assert.equal(normalizeExampleAnswer("I’ll come."), "I'll come");
    assert.notEqual(normalizeExampleAnswer("I'll come?"), normalizeExampleAnswer("I'll come."));
});

test("a server receipt binds the approved examples to the source, target part, level and context", async () => {
    const repository = storage();
    const bank = createGeneratedSentenceCache({repository});
    const settings = {targetRules: ["MAY_MIGHT"], level: "A2", targetLocale: "uk-UA", practice: exercise};
    const sample = {rules: ["MAY_MIGHT"], variantId: "might", text: args.source, en: ["I might come later."], hint: "", context: ""};
    await bank.get(settings, async () => sample);
    const receipt = {...exercise, sampleKey: buildSentenceCacheKey(settings), examples: ["I might comes later."]};
    const trusted = await bank.verified({exercise: receipt, source: args.source, locale: "uk-UA"});
    assert.deepEqual(trusted.en, sample.en);
    assert.equal(localExampleAssessment(receipt, receipt.examples[0], trusted), null);
    for (const changed of [{variantId: "may"}, {generationLevel: "B2"}, {context: "a different meaning"}, {sampleKey: "b".repeat(64)}]) {
        assert.equal(await bank.verified({exercise: {...receipt, ...changed}, source: args.source, locale: "uk-UA"}), null);
    }
    assert.equal(await bank.verified({exercise: receipt, source: "Інше речення.", locale: "uk-UA"}), null);
    assert.equal(await bank.verified({exercise: receipt, source: args.source, locale: "ru-RU"}), null);
});

test("identical assessments are shared across exercise IDs without leaking vocabulary record IDs", async () => {
    const repository = storage();
    const cache = createPracticeAssessmentCache({cache: createPersistentValueCache({namespace: "unit-assessment", repository})});
    let calls = 0;
    const first = await cache.evaluate(args, async () => {calls++; return {...assessment,
        usedWords: [{word: "come", meaning: "move toward a place", recordId: "first-user-record"}]};});
    assert.equal(first.usedWords[0].recordId, undefined);
    first.feedback = "mutated";
    const other = await cache.evaluate({...args, exercise: {...exercise, id: "second-user-exercise", knownVocabulary: [{recordId: "second-record"}]}},
        () => assert.fail("same assessment already exists"));
    assert.equal(other.feedback, assessment.feedback);
    assert.equal(calls, 1);
    assert.doesNotMatch(JSON.stringify([...repository.rows.values()]), /first-user-record|second-record|knownVocabulary/);
});

test("different answers, parts, senses, locales and model versions cannot reuse the wrong assessment", async () => {
    const cache = createPracticeAssessmentCache({cache: createPersistentValueCache({namespace: "unit-assessment", repository: storage()})});
    let calls = 0;
    for (const changes of [{}, {userEnglish: "I might came later."}, {locale: "ru-RU"}, {model: "new-model"},
        {exercise: {...exercise, variantId: "may"}}, {exercise: {...exercise, focus: "word", target: {word: "lie", meaning: "tell an untruth"}}},
        {exercise: {...exercise, focus: "word", target: {word: "lie", meaning: "be in a flat position"}}}]) {
        await cache.evaluate({...args, ...changes}, async () => {calls++; return assessment;});
    }
    assert.equal(calls, 7);
});

test("concurrent requests share one assessment and errors or uncertain results remain retryable", async () => {
    const cache = createPracticeAssessmentCache({cache: createPersistentValueCache({namespace: "unit-assessment", repository: storage()})});
    let calls = 0;
    const load = async () => {calls++; await new Promise((resolve) => setImmediate(resolve)); return assessment;};
    await Promise.all([cache.evaluate(args, load), cache.evaluate(args, load)]);
    assert.equal(calls, 1);
    const other = {...args, userEnglish: "Different answer"};
    await assert.rejects(cache.evaluate(other, async () => {throw Error("offline");}), /offline/);
    await cache.evaluate(other, async () => ({...assessment, meaning: "uncertain"}));
    await cache.evaluate(other, async () => {calls++; return assessment;});
    assert.equal(calls, 2);
});

test("dictionary-target repairs are returned to their requester and are not cached under the old target", async () => {
    const cache = createPracticeAssessmentCache({cache: createPersistentValueCache({namespace: "unit-assessment", repository: storage()})});
    const target = {word: "oversleep", meaning: "sleep longer than intended"};
    assert.deepEqual((await cache.evaluate(args, async () => ({...assessment, target}))).target, target);
    let calls = 0;
    await cache.evaluate(args, async () => {calls++; return assessment;});
    assert.equal(calls, 1);
});

test("an incompatible persisted assessment is recomputed instead of silently losing grammar coverage", async () => {
    const repository = storage();
    const make = () => createPracticeAssessmentCache({cache: createPersistentValueCache({namespace: "unit-assessment", repository})});
    await make().evaluate(args, async () => assessment);
    for (const entry of repository.rows.values()) entry.sample = {meaning: "correct", grammar: "correct", word: "untested"};
    let calls = 0;
    assert.equal((await make().evaluate(args, async () => {calls++; return assessment;})).grammar, "incorrect");
    assert.equal(calls, 1);
});

test("the default assessment bank persists feedback permanently and migrates an old file after restart", async () => {
    const directory = await mkdtemp(join(tmpdir(), "goodlang-permanent-feedback-"));
    const previous = {AI_CACHE_DIR: process.env.AI_CACHE_DIR, AI_CACHE_MONGO: process.env.AI_CACHE_MONGO};
    process.env.AI_CACHE_DIR = directory;
    process.env.AI_CACHE_MONGO = "false";
    try {
        await createPracticeAssessmentCache().evaluate(args, async () => assessment);
        const path = join(directory, `practice_assessments_v${ASSESSMENT_CACHE_VERSION}.json`);
        await backgroundTasks.drain();
        const snapshot = JSON.parse(await readFile(path, "utf8"));
        assert.equal(snapshot.entries.length, 1);
        assert.ok(!Object.hasOwn(snapshot.entries[0], "expiresAt"));
        assert.equal(snapshot.entries[0].sample.feedback, assessment.feedback);
        snapshot.entries[0].expiresAt = 1000; // A still-present entry from the former 14-day policy.
        await writeFile(path, JSON.stringify(snapshot));
        const restarted = createPracticeAssessmentCache();
        assert.equal((await restarted.evaluate({...args, exercise: {...exercise, id: "another-user"}},
            () => assert.fail("reuse the saved assessment and feedback"))).feedback, assessment.feedback);
    } finally {
        await backgroundTasks.drain();
        for (const [name, value] of Object.entries(previous)) {
            if (value === undefined) delete process.env[name]; else process.env[name] = value;
        }
        await rm(directory, {recursive: true, force: true});
    }
});

test("permanent feedback still separates punctuation, capitalization, context and source sentences", async () => {
    const repository = storage();
    const cache = createPracticeAssessmentCache({cache: createPersistentValueCache({namespace: "unit-assessment", repository, permanent: true})});
    let calls = 0;
    for (const changes of [{}, {userEnglish: "I might comes later?"}, {userEnglish: "i might comes later."},
        {source: "Вона, мабуть, прийде пізніше."}, {exercise: {...exercise, context: "a different meaning"}}]) {
        await cache.evaluate({...args, ...changes}, async () => {calls++; return assessment;});
        await cache.evaluate({...args, ...changes}, () => assert.fail("reuse only this exact result"));
    }
    assert.equal(calls, 5);
});
