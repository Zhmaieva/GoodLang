import assert from "node:assert/strict";
import {test} from "node:test";
import {createPracticeAssessmentCache, localExampleAssessment, normalizeExampleAnswer} from "../core/practiceAssessmentCache.js";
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
