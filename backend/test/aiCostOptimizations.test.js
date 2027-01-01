import {backgroundTasks} from "../core/backgroundTasks.js";
import assert from "node:assert/strict";
import {after, beforeEach, test} from "node:test";
import {mkdtemp, readFile, rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";

const directory = await mkdtemp(join(tmpdir(), "goodlang-ai-costs-"));
const settings = {OPENAI_API_KEY: "unit-test-key", STRIPE_SECRET_KEY: "sk_test_unit", AI_CACHE_DIR: directory,
    AI_CACHE_MONGO: "false", SENTENCE_CACHE_MONGO: "false", SENTENCE_CACHE_PATH: join(directory, "sentences.json")};
const previous = Object.fromEntries(Object.keys(settings).map((key) => [key, process.env[key]]));
Object.assign(process.env, settings);
const originalFetch = globalThis.fetch;
const requests = [];
const replies = [];
globalThis.fetch = async (_url, options) => {
    const request = JSON.parse(options.body);
    requests.push(request);
    assert.ok(replies.length, "No real model calls are permitted");
    await new Promise((resolve) => setImmediate(resolve));
    const queued = replies.shift();
    const body = typeof queued === "function" ? queued(request) : queued;
    return new Response(JSON.stringify({id: "resp_mock", object: "response", status: "completed", output: [{type: "message",
        role: "assistant", status: "completed", content: [{type: "output_text", text: JSON.stringify(body), annotations: []}]}]}),
    {headers: {"content-type": "application/json"}});
};
const {translationsController} = await import("../controllers/translationController.js");
const {vocabularyController} = await import("../controllers/vocabularyController.js");
const {pool} = await import("../database/pool.js");
const originalQuery = pool.query;
let sqlCalls = 0;
pool.query = async (sql) => {sqlCalls++; assert.match(String(sql), /SELECT COUNT/); return {rows: [{count: 0}]};};
const {recordTranslationOutcome, readTranslationPractice} = await import("../../frontend/web/src/services/translationPractice.js");
const {getLocalVocabularyWords} = await import("../../frontend/web/src/services/vocabularyService.js");
beforeEach(() => {
    requests.length = 0; replies.length = 0; sqlCalls = 0;
    const data = new Map();
    globalThis.localStorage = {getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: (key) => data.delete(key)};
    globalThis.window = {localStorage};
});
after(async () => {
    await backgroundTasks.drain();
    pool.query = originalQuery; globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries(previous)) {if (value === undefined) delete process.env[key]; else process.env[key] = value;}
    await rm(directory, {recursive: true, force: true});
});
function response() {
    const out = {status: 200};
    return {out, status(code) {out.status = code; return this;}, json(value) {out.body = value; return this;}};
}
async function reply(body, {method = "POST", account = "account-a", options = {skipCoach: true}} = {}) {
    const res = response();
    await translationsController.handleTranslationRequest({method, body, query: body, user: {id: account}}, res,
        (error) => {throw error;}, options);
    return {status: res.out.status, ...res.out.body};
}

test("approved examples award the correct part and incidental word progress with no checking AI call", async () => {
    replies.push({text: "Мабуть, я прийду у п’ятницю.", en: ["I might come on Friday."]}, {verdict: "ok", exampleEvidence: [{
        grammarChecks: [{rule: "MAY_MIGHT", variantId: "might", outcome: "correct", fragment: "might come"},
            {rule: "PREP_TIME", variantId: "on", outcome: "correct", fragment: "on Friday"}],
        usedWords: [{word: "come", meaning: "move toward a place", fragment: "come", translation: "приходити", level: "A1"}],
    }]});
    const task = await reply({rules: ["MAY_MIGHT"], level: "A2", practice: {focus: "grammar", rule: "MAY_MIGHT", variantId: "might"}});
    assert.equal(requests.length, 2);
    assert.match(task.exercise.sampleKey, /^[a-f0-9]{64}$/);
    assert.equal(task.exercise.generationLevel, "A2");
    const checked = await reply({rules: task.rules, practice: task.exercise, textToTranslate: task.textToTranslate,
        translation: "I might come on Friday"});
    assert.equal(requests.length, 2);
    assert.equal(checked.assessment.grammar, "correct");
    recordTranslationOutcome({...task.exercise, sentence: task.textToTranslate}, checked.assessment);
    assert.deepEqual(readTranslationPractice().grammar.MAY_MIGHT.coverage, {tested: 1, learned: 1, total: 2});
    assert.equal(readTranslationPractice().grammar.PREP_TIME.coverage.tested, 1);
    assert.equal(getLocalVocabularyWords().find(({word}) => word === "come").translations["uk-UA"], "приходити");
    assert.equal(replies.length, 0);
});

test("cached assessments serve other users and concurrent retries with their own vocabulary IDs", async () => {
    const task = await reply({rules: ["MAY_MIGHT"], level: "A2", practice: {focus: "grammar", rule: "MAY_MIGHT", variantId: "might"}});
    assert.equal(requests.length, 0, "the shared sentence is already ready");
    assert.equal(sqlCalls, 0, "a shared-bank hit does not query runtime model budgets");
    replies.push((request) => ({meaning: "correct", grammar: "untested", word: "untested", grammarChecks: [
        {rule: "PREP_TIME", variantId: "on", outcome: "correct", fragment: "on Friday"}],
        usedWords: [{dictionarySense: JSON.parse(request.input[1].content[0].text).dictionary.find((item) => item.word === "come").sense,
            fragment: "come"}]}));
    const input = (recordId, id) => ({rules: task.rules, practice: {...task.exercise, id,
        knownVocabulary: [{recordId, word: "come", meaning: "move toward a place", translation: "приходити"}]},
        textToTranslate: task.textToTranslate, translation: "Perhaps I'll come on Friday."});
    const [first, second] = await Promise.all([reply(input("record-a", "exercise-a")), reply(input("record-b", "exercise-b"), {account: "account-b"})]);
    assert.equal(requests.length, 1);
    assert.equal(first.assessment.grammar, "untested");
    assert.equal(first.assessment.usedWords[0].recordId, "record-a");
    assert.equal(second.assessment.usedWords[0].recordId, "record-b");
    assert.equal(second.assessment.usedWords[0].level, "A1");
    assert.equal(second.assessment.usedWords[0].translation, "приходити");
    const modelInput = JSON.parse(requests[0].input[1].content[0].text);
    assert.equal(modelInput.knownVocabulary, undefined);
    assert.ok(modelInput.dictionary.some((entry) => entry.word === "come" && entry.translationKnown && entry.levelKnown));
    await backgroundTasks.drain();
    const persisted = await readFile(join(directory, "practice_assessments_v1.json"), "utf8");
    assert.doesNotMatch(persisted, /record-a|record-b|exercise-a|exercise-b|knownVocabulary/);
    assert.equal(replies.length, 0);
});

test("changing the client example cannot make an incorrect answer pass locally", async () => {
    const task = await reply({rules: ["MAY_MIGHT"], level: "A2", practice: {focus: "grammar", rule: "MAY_MIGHT", variantId: "might"}});
    replies.push({meaning: "correct", grammar: "incorrect", word: "untested", grammarEvidence: {kind: "attempt_error", fragment: "might comes"},
        grammarChecks: [{rule: "MAY_MIGHT", variantId: "might", outcome: "incorrect", fragment: "might comes", correction: "might come"}]});
    const answer = "I might comes on Friday.";
    const checked = await reply({rules: task.rules, practice: {...task.exercise, examples: [answer]},
        textToTranslate: task.textToTranslate, translation: answer});
    assert.equal(requests.length, 1);
    assert.equal(checked.assessment.grammar, "incorrect");
    assert.deepEqual(JSON.parse(requests[0].input[1].content[0].text).examples, ["I might come on Friday."]);
});

test("phrasal examples keep incidental grammar and vocabulary learning, while synonyms still need the target", async () => {
    const target = {word: "call off", meaning: "cancel a planned event"};
    replies.push({text: "Ми скасували пікнік.", en: ["We called off the picnic."]}, {verdict: "ok",
        targetUses: [{word: "call off", fragment: "called off"}], exampleEvidence: [{grammarChecks: [
            {rule: "PAST_SIMPLE", variantId: "regular", outcome: "correct", fragment: "called off"}], usedWords: [
            {word: "call off", meaning: target.meaning, fragment: "called off", translation: "скасовувати", level: "B1"},
            {word: "picnic", meaning: "an occasion when people eat a meal outdoors", fragment: "picnic", translation: "пікнік", level: "A2"},
        ]}]});
    const task = await reply({rules: [], level: "A2", practice: {focus: "word", target}});
    const checked = await reply({rules: [], practice: task.exercise, textToTranslate: task.textToTranslate, translation: "We called off the picnic."});
    assert.equal(requests.length, 2);
    assert.equal(checked.assessment.word, "correct");
    assert.equal(checked.assessment.wordTranslation, "скасовувати");
    recordTranslationOutcome({...task.exercise, sentence: task.textToTranslate}, checked.assessment);
    assert.equal(readTranslationPractice().grammar.PAST_SIMPLE.coverage.tested, 1);
    assert.ok(getLocalVocabularyWords().some(({word}) => word === "picnic"));
    replies.push({meaning: "correct", grammar: "untested", word: "untested", wordEvidence: {kind: "alternative", fragment: "cancelled"}});
    const alternative = {...task.exercise, id: "synonym-exercise"};
    const synonym = await reply({rules: [], practice: alternative, textToTranslate: task.textToTranslate, translation: "We cancelled the picnic."});
    recordTranslationOutcome({...alternative, sentence: task.textToTranslate}, synonym.assessment);
    assert.equal(getLocalVocabularyWords().find(({word}) => word === "call off").status, "needsPractice");
    assert.equal(requests.length, 3);
});

test("exhausted quota stops generation before any model selection or AI request", async () => {
    let quotaChecks = 0;
    const denied = await reply({rules: ["ARTICLES"], level: "A2", practice: {focus: "grammar", rule: "ARTICLES", variantId: "zero"}}, {
        options: {checkLimit: async () => {quotaChecks++; return {allowed: false, waitTimeSeconds: 100};}},
    });
    assert.equal(denied.status, 429);
    assert.equal(quotaChecks, 1);
    assert.equal(sqlCalls, 0);
    assert.equal(requests.length, 0);
});

test("quality-approved dictionary references preserve vocabulary progress without repeating static metadata", async () => {
    replies.push({text: "Вона вже прийшла додому.", en: ["She's already come home."]}, (request) => {
        const dictionary = JSON.parse(request.input[1].content[0].text).dictionary;
        return {verdict: "ok", exampleEvidence: [{grammarChecks: [null,
            {rule: "PRESENT_PERFECT", variantId: "affirmative", outcome: "correct", fragment: "She's already come"}],
            usedWords: [{dictionarySense: dictionary.find((item) => item.word === "come").sense, fragment: "come"},
                {word: "sleep", meaning: "rest", fragment: "come"}]}]};
    });
    const task = await reply({rules: ["PRESENT_PERFECT"], level: "A2", practice: {
        focus: "grammar", rule: "PRESENT_PERFECT", variantId: "affirmative"}});
    const checked = await reply({rules: task.rules, practice: task.exercise, textToTranslate: task.textToTranslate,
        translation: "She's already come home."});
    assert.equal(requests.length, 2);
    assert.equal(checked.assessment.usedWords.length, 1);
    assert.equal(checked.assessment.usedWords[0].word, "come");
    assert.equal(checked.assessment.usedWords[0].translation, "приходити");
    assert.equal(checked.assessment.usedWords[0].level, "A1");
});

test("retired routes make no AI calls, and allLocales no longer requests translations into unused languages", async () => {
    assert.equal((await reply({}, {method: "GET"})).status, 410);
    const quick = response();
    await translationsController.handleQuickEvaluationRequest({query: {}}, quick);
    assert.equal(quick.out.status, 410);
    const routes = new Map();
    vocabularyController.mapRoutes({get() {}, post(path, _auth, handler) {routes.set(path, handler);}}, {ensureQuota: async () => true});
    const old = response();
    await routes.get("/vocabulary/evaluate")({body: {}, user: {id: "a"}}, old);
    assert.equal(old.out.status, 410);
    assert.equal(requests.length, 0);
    replies.push({translations: [{word: "satchel", translation: "сумка через плече"}]});
    const translated = response();
    await routes.get("/vocabulary/translations")({body: {words: ["satchel"], allLocales: true, locale: "uk-UA"}, user: {id: "a"}}, translated);
    assert.deepEqual(translated.out.body.translations, {satchel: {"uk-UA": "сумка через плече"}});
    assert.equal(requests.length, 1);
    assert.doesNotMatch(JSON.stringify(requests), /every requested locale|pl-PL|de-DE|ar-SA/);
    const repeated = response();
    await routes.get("/vocabulary/translations")({body: {words: ["satchel"], locale: "uk-UA"}, user: {id: "b"}}, repeated);
    assert.equal(requests.length, 1);
});

test("generated pairs reuse exact approval from the sentence bank within the same target and level", async () => {
    const pair = {text: "Я купив парасольку.", en: ["I bought an umbrella."]};
    const practice = {focus: "grammar", rule: "ARTICLES", variantId: "indefinite"};
    replies.push(pair, {verdict: "ok", exampleEvidence: [{grammarChecks: [{rule: "ARTICLES", variantId: "indefinite", outcome: "correct", fragment: "an umbrella"}],
        usedWords: [{word: "umbrella", meaning: "a cover that protects you from rain", fragment: "umbrella", translation: "парасолька", level: "A2"}]}]});
    const first = await reply({rules: ["ARTICLES"], level: "A1", practice});
    assert.match(first.exercise.receiptKey, /^[a-f0-9]{64}$/);
    assert.equal(requests.length, 2);
    replies.push(pair, {verdict: "ok", exampleEvidence: [{grammarChecks: [{rule: "ARTICLES", variantId: "indefinite", outcome: "correct", fragment: "an umbrella"}],
        usedWords: [{word: "umbrella", meaning: "a cover that protects you from rain", fragment: "umbrella", translation: "парасолька", level: "A2"}]}]});
    const second = await reply({rules: ["ARTICLES"], level: "A2", practice}, {account: "another-account"});
    assert.equal(second.textToTranslate, first.textToTranslate);
    assert.equal(requests.length, 4, "both generations require their own quality review");
    const checked = await reply({rules: second.rules, practice: {...second.exercise, examples: ["I buy umbrella."]},
        textToTranslate: second.textToTranslate, translation: "I bought an umbrella."});
    assert.equal(checked.assessment.grammar, "correct");
    assert.ok(checked.assessment.usedWords.some((item) => item.word === "umbrella"));
    assert.equal(requests.length, 4, "the receipt uses the server's examples and approved incidental evidence");
    const {generateTranslationSample} = await import('../core/core.js');
    replies.push(pair);
    const regenerated = await generateTranslationSample({targetRules: ['ARTICLES'], level: 'A2', targetLocale: 'uk-UA',
        practice: {...practice, recentSentences: []}});
    assert.deepEqual(regenerated.en, pair.en);
    assert.ok(regenerated.exampleEvidence[0].usedWords.some(item => item.word === 'umbrella'));
    assert.equal(requests.length, 5, 'the regenerated approved pair needs no quality-review call');
    replies.push({...pair, en: ['I bought the umbrella.']}, {verdict: 'reject', reason: 'Wrong target article.'});
    await assert.rejects(generateTranslationSample({targetRules: ['ARTICLES'], level: 'A2', targetLocale: 'uk-UA',
        practice: {...practice, recentSentences: []}}), {code: 'AI_PRACTICE_PAIR'});
    assert.equal(requests.length, 7, 'changed English answers must receive a fresh review');
});

test("rejected pairs retry three times and remain uncached", async () => {
    const pair = {text: "Він купив ручка.", en: ["He bought a pen."]};
    const practice = {focus: "grammar", rule: "ARTICLES", variantId: "indefinite"};
    for (let request = 0; request < 2; request++) {
        for (let attempt = 0; attempt < 3; attempt++) replies.push(pair, {verdict: "reject", reason: "Unnatural source."});
        assert.equal((await reply({rules: ["ARTICLES"], level: "B1", practice})).status, 422);
        assert.equal(requests.length, (request + 1) * 6);
    }
    const {readdir} = await import("node:fs/promises");
    assert.equal((await readdir(directory)).some(name => name.startsWith("translation_quality")), false);
});

test("a rejected sample is regenerated for the same target and returned only after approval", async () => {
    const practice = {focus: "grammar", rule: "ARTICLES", variantId: "indefinite"};
    replies.push({text: "Вона взяла зошит.", en: ["She took notebook."]}, {verdict: "reject", reason: "Missing article."},
        {text: "Вона взяла новий зошит.", en: ["She took a new notebook."]}, {verdict: "ok"});
    const task = await reply({rules: ["ARTICLES"], level: "B2", practice});
    assert.equal(task.status, 200);assert.equal(task.textToTranslate, "Вона взяла новий зошит.");
    assert.equal(task.exercise.rule, practice.rule);assert.equal(task.exercise.variantId, practice.variantId);
    assert.equal(requests.length, 4);assert.equal(replies.length, 0);
    for (const index of [0,2]) assert.match(JSON.stringify(requests[index].input), /TARGET_GRAMMAR: ARTICLES/);
});

test("the bundled first task is checked with no generation, quality review or evaluation model call", async () => {
    const {createInitialTranslationTask} = await import("../../shared/initialTranslationTask.mjs");
    const task = createInitialTranslationTask({locale: "uk-UA", id: "initial-learner-task"});
    const checked = await reply({rules: task.rules, practice: {...task.exercise, examples: ["Forged example"]},
        textToTranslate: task.textToTranslate, translation: task.exercise.examples[0]});
    assert.equal(checked.assessment.meaning, "correct");
    assert.equal(checked.assessment.grammar, "correct");
    assert.equal(requests.length, 0);
    recordTranslationOutcome({...task.exercise,sentence:task.textToTranslate},checked.assessment);
    assert.equal(readTranslationPractice().grammar.PRESENT_PERFECT.coverage.tested, 1);
    assert.equal(readTranslationPractice().grammar.PRESENT_PERFECT.variants.find(part=>part.id==="affirmative").status,"not defined");
    const invalid = await reply({rules:task.rules,practice:{...task.exercise,initialVersion:0},textToTranslate:task.textToTranslate,translation:"I went to the shop yesterday."});
    assert.equal(invalid.status,409);assert.equal(requests.length,0);
});

test("provider errors propagate without repeating generation or changing targets", async t => {
    const {getOpenAIClient} = await import('../core/openaiClient.js');
    const failure = Object.assign(Error('Provider authentication failed'), {code:'invalid_api_key'});
    let calls = 0;
    t.mock.method(getOpenAIClient().responses, 'create', async () => {calls++;throw failure;});
    await assert.rejects(reply({rules:['WAS_WERE'],level:'A1',userLocale:'fr-FR',
        practice:{focus:'grammar',rule:'WAS_WERE'}}), error=>error===failure);
    assert.equal(calls,1);assert.equal(requests.length,0);
});
