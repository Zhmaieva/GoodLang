import {backgroundTasks} from "../core/backgroundTasks.js";
import assert from "node:assert/strict";
import test, {after, beforeEach, afterEach} from "node:test";
import {mkdtemp, rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";

// Capture SDK requests without sending paid requests or exposing credentials.
const requests = [];
const replies = [];
const originalFetch = globalThis.fetch;
const originalApiKey = process.env.OPENAI_API_KEY;
const originalRejectionLogging = process.env.LOG_TRANSLATION_REJECTIONS;
const originalCachePath = process.env.SENTENCE_CACHE_PATH;
const originalCacheMongo = process.env.SENTENCE_CACHE_MONGO;
const originalAiCacheDir = process.env.AI_CACHE_DIR;
const originalAiCacheMongo = process.env.AI_CACHE_MONGO;
const logDirectory = await mkdtemp(join(tmpdir(), "goodlang-rejections-"));
process.env.LOG_TRANSLATION_REJECTIONS = "false";
process.env.SENTENCE_CACHE_PATH = join(logDirectory, "sentences.json");
process.env.SENTENCE_CACHE_MONGO = "false";
process.env.AI_CACHE_DIR = logDirectory;
process.env.AI_CACHE_MONGO = "false";
process.env.OPENAI_API_KEY = "unit-test-key";
after(async () => {
    await backgroundTasks.drain();
    globalThis.fetch = originalFetch;
    if (originalApiKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = originalApiKey;
    if (originalRejectionLogging === undefined) delete process.env.LOG_TRANSLATION_REJECTIONS;
    else process.env.LOG_TRANSLATION_REJECTIONS = originalRejectionLogging;
    if (originalCachePath === undefined) delete process.env.SENTENCE_CACHE_PATH;
    else process.env.SENTENCE_CACHE_PATH = originalCachePath;
    if (originalCacheMongo === undefined) delete process.env.SENTENCE_CACHE_MONGO;
    else process.env.SENTENCE_CACHE_MONGO = originalCacheMongo;
    if (originalAiCacheDir === undefined) delete process.env.AI_CACHE_DIR;
    else process.env.AI_CACHE_DIR = originalAiCacheDir;
    if (originalAiCacheMongo === undefined) delete process.env.AI_CACHE_MONGO;
    else process.env.AI_CACHE_MONGO = originalAiCacheMongo;
    await rm(logDirectory, {recursive: true, force: true});
});
beforeEach(() => {replies.length = 0; requests.length = 0;});
afterEach(() => assert.equal(replies.length, 0, "All expected paid calls must be consumed, or the test should explicitly assert a cache hit"));
globalThis.fetch = async (_url, options) => {
    requests.push(JSON.parse(options.body));
    assert.ok(replies.length, "Unexpected model request");
    return new Response(JSON.stringify({
        id: "resp_test", object: "response", status: "completed",
        output: [{type: "message", role: "assistant", status: "completed", content: [{
            type: "output_text", text: JSON.stringify(replies.shift()), annotations: [],
        }]}],
    }), {headers: {"content-type": "application/json"}});
};
const {generateTranslationSample, evaluateAndCoach, quickEvaluateAnswer, OPENAI_EVALUATION_MODEL} = await import("../core/core.js");

function lastPrompt(offset = -1) {
    return requests.at(offset).input.map((item) => item.content[0].text).join("\n");
}

test("phrasal expressions use the existing word generator and their mistakes stay outside Grammar", async () => {
    const target = {word: "put the kettle on", meaning: "start heating water in a kettle"};
    replies.push({text: "Постав чайник.", en: ["Put the kettle on."], target},
        {verdict: "ok", targetUses: [{word: target.word, fragment: "Put the kettle on"}]});
    const generated = await generateTranslationSample({level: "A2", practice: {focus: "word", target, recentSentences: []}});
    assert.equal(generated.targetUses[0].word, target.word);
    assert.deepEqual(generated.rules, []);
    assert.match(lastPrompt(-2), /TARGET_WORD: "put the kettle on"/);
    assert.match(lastPrompt(-2), /Do not provide a hint for a vocabulary exercise/);

    replies.push({meaning: "incorrect", grammar: "correct", otherGrammar: [{rule: "PHRASAL_VERBS_COMMON", outcome: "incorrect",
        fragment: "put the kettle", correction: "put the kettle on"}], otherWords: [{word: target.word, meaning: target.meaning,
        kind: "word_fit", fragment: "put the kettle"}]});
    const {evaluateTranslationPractice} = await import("../core/core.js");
    const assessed = await evaluateTranslationPractice({exercise: {focus: "grammar", rule: "ZERO_CONDITIONAL"},
        source: "Якщо поставиш чайник, вода швидко закипить.", userEnglish: "If you put the kettle, the water boils quickly."});
    assert.equal(assessed.grammar, "correct");
    assert.deepEqual(assessed.otherGrammar, []);
    assert.equal(assessed.otherWords[0].word, target.word);
    assert.doesNotMatch(lastPrompt(), /PHRASAL_VERBS_COMMON/);
});

const lieMeaning = "to be in a flat position or to be located somewhere";

test("grammar generation and quality review receive the requested part without requiring several constructions", async () => {
    replies.push({text: "Вона не п'є каву.", en: ["She doesn't drink coffee."]}, {verdict: "ok"});
    const generated = await generateTranslationSample({targetRules: ["PRESENT_SIMPLE_FREQ"], practice: {
        focus: "grammar", variantId: "negative", recentSentences: [],
    }});
    assert.equal(generated.variantId, "negative");
    assert.match(lastPrompt(-2), /TARGET_PART: negative/);
    assert.match(lastPrompt(-2), /one short, natural translation; other parts are optional/);
    const reviewed = JSON.parse(requests.at(-1).input[1].content[0].text);
    assert.equal(reviewed.variant.id, "negative");
    assert.equal(reviewed.variant.instruction, "Use a natural negative form of this construction.");
});

test("the evaluator reports only evidenced grammar parts and permits several parts of one rule", async () => {
    const {evaluateTranslationPractice} = await import("../core/core.js");
    replies.push({meaning: "correct", grammar: "correct", grammarChecks: [
        {rule: "ARTICLES", variantId: "indefinite", outcome: "correct", fragment: "a book"},
        {rule: "ARTICLES", variantId: "definite", outcome: "incorrect", fragment: "from shop", correction: "from the shop"},
        {rule: "ARTICLES", variantId: "zero", outcome: "correct", fragment: "coffee"},
        {rule: "ARTICLES", variantId: "invented", outcome: "correct", fragment: "a book"},
    ]});
    const result = await evaluateTranslationPractice({exercise: {focus: "grammar", rule: "ARTICLES", variantId: "indefinite"},
        source: "Я купила книжку в магазині.", userEnglish: "I bought a book from shop."});
    assert.equal(result.grammar, "correct");
    assert.deepEqual(result.grammarChecks.map(({variantId, outcome}) => ({variantId, outcome})), [
        {variantId: "indefinite", outcome: "correct"}, {variantId: "definite", outcome: "incorrect"},
    ]);
    assert.match(lastPrompt(), /Never infer all parts from a single correct use/);
    replies.push({meaning: "correct", grammar: "correct", grammarChecks: [
        {rule: "DEMONSTRATIVES", variantId: "these", outcome: "correct", fragment: "These books"},
        {rule: "DEMONSTRATIVES", variantId: "this", outcome: "correct", fragment: "These books"},
        {rule: "DEMONSTRATIVES", variantId: "those", outcome: "correct", fragment: "These books"},
    ]});
    const different = await evaluateTranslationPractice({exercise: {focus: "grammar", rule: "DEMONSTRATIVES", variantId: "those"},
        source: "Ці книжки мої.", userEnglish: "These books are mine."});
    assert.equal(different.meaning, "correct");
    assert.equal(different.grammar, "untested");
    assert.deepEqual(different.grammarChecks.map(({variantId}) => variantId), ["these"]);
});

test("physical lie generation can change from an object on a shelf to resting, lying down, or a sofa", async () => {
    const target = {id: "lie:original", word: "lie", meaning: lieMeaning};
    const examples = [
        ["Я весь день пролежав у ліжку.", "I lay in bed all day.", "lay"],
        ["Ляж на кілька хвилин.", "Lie down for a few minutes.", "Lie"],
        ["Вона лежить на дивані.", "She is lying on the sofa.", "lying"],
    ];
    for (const [text, en, fragment] of examples) {
        replies.push({text, en: [en], target: {word: "lie", meaning: "rest in a horizontal position"}},
            {verdict: "ok", targetUses: [{word: "lie", fragment}]});
        const sample = await generateTranslationSample({practice: {focus: "word", target,
            recentSentences: ["Моя книга лежить на полиці."]}});
        assert.equal(sample.text, text);
        assert.deepEqual(sample.targetUses, [{word: "lie", fragment}]);
        assert.equal(sample.target, undefined, "a related context must keep the original target identity");
        assert.equal(JSON.parse(requests.at(-1).input[1].content[0].text).target.meaning, lieMeaning);
        assert.match(lastPrompt(-2), /related meaning family/);
        assert.match(lastPrompt(-1), /not a scene to reconstruct/);
    }
});

test("a verified lay-in-bed answer credits the existing physical lie target even if the evaluator calls it an alternative", async () => {
    const {evaluateTranslationPractice} = await import("../core/core.js");
    replies.push({meaning: "correct", word: "untested", wordEvidence: {kind: "alternative", fragment: "lay"},
        feedback: "The location use was not tested.", usedWords: [{word: "lie", meaning: "rest in a horizontal position",
            fragment: "I lay in bed", translation: "лежати", level: "A2"}]});
    const result = await evaluateTranslationPractice({exercise: {focus: "word", target: {word: "lie", meaning: lieMeaning},
        examples: ["I lay in bed all day."], targetUses: [{word: "lie", fragment: "lay"}],
        knownVocabulary: [{recordId: "lie:original", word: "lie", meaning: lieMeaning, translation: "лежати"}]},
        source: "Я весь день пролежав у ліжку.", userEnglish: "I lay in bed all day."});
    assert.equal(result.word, "correct");
    assert.equal(result.feedback, "");
    assert.equal(result.usedWords[0].recordId, "lie:original");
    assert.match(lastPrompt(), /related meaning family/);
});

test("generation proof cannot cross lie's position and untruth families even with an erroneous quality verdict", async () => {
    for (const [meaning, text, en, fragment] of [
        [lieMeaning, "Вона збрехала.", "She lied.", "lied"],
        ["tell an untruth", "Я лежав у ліжку.", "I lay in bed.", "lay"],
    ]) {
        replies.push({text, en: [en]}, {verdict: "ok", targetUses: [{word: "lie", fragment}]});
        await assert.rejects(generateTranslationSample({practice: {focus: "word", target: {word: "lie", meaning},
            recentSentences: []}}), {code: "AI_PRACTICE_PAIR"});
    }
});

test("a related lie-down observation reuses lie while an untruth observation cannot reuse its record ID", async () => {
    const {evaluateTranslationPractice} = await import("../core/core.js");
    const knownVocabulary = [{recordId: "lie:original", word: "lie", meaning: lieMeaning, translation: "лежати"}];
    replies.push({meaning: "correct", grammar: "correct", usedWords: [{word: "lie down", meaning: "move into a horizontal position",
        fragment: "lay down", translation: "лягти", level: "A2"}]});
    const physical = await evaluateTranslationPractice({exercise: {focus: "grammar", rule: "PAST_SIMPLE", knownVocabulary},
        source: "Я ліг на диван.", userEnglish: "I lay down on the sofa."});
    assert.equal(physical.usedWords[0].word, "lie");
    assert.equal(physical.usedWords[0].recordId, "lie:original");
    replies.push({meaning: "correct", grammar: "correct", usedWords: [{word: "lie", meaning: "say something untrue",
        fragment: "lied", translation: "брехати", recordId: "lie:original", level: "A2"}]});
    const untruth = await evaluateTranslationPractice({exercise: {focus: "grammar", rule: "PAST_SIMPLE", knownVocabulary},
        source: "Вона збрехала.", userEnglish: "She lied."});
    assert.equal(untruth.usedWords.length, 1);
    assert.equal(untruth.usedWords[0].recordId, undefined);
});

test("a cached untruth example cannot override an untested result for physical lie", async () => {
    const {evaluateTranslationPractice} = await import("../core/core.js");
    replies.push({meaning: "correct", word: "untested", wordEvidence: {kind: "alternative", fragment: "lied"}});
    const result = await evaluateTranslationPractice({exercise: {focus: "word", target: {word: "lie", meaning: lieMeaning},
        examples: ["She lied."], targetUses: [{word: "lie", fragment: "lied"}]},
        source: "Вона збрехала.", userEnglish: "She lied."});
    assert.equal(result.word, "untested");
});

test("the reported Marina vocabulary exercise credits evidenced Present Perfect and excludes the personal name", async () => {
    const {evaluateTranslationPractice} = await import("../core/core.js");
    replies.push({meaning: "correct", word: "correct", usedGrammar: [
        {rule: "PRESENT_PERFECT", outcome: "correct", fragment: "Has Marina answered"},
    ], usedWords: [{word: "marina", meaning: "a female given name corresponding to Марина", fragment: "Marina", translation: "Марина", level: null}]});
    const result = await evaluateTranslationPractice({exercise: {focus: "word", target: {word: "marina", meaning: "a female given name corresponding to Марина"}},
        source: "Марина вже відповіла?", userEnglish: "Has Marina answered already?"});
    assert.equal(result.meaning, "correct");
    assert.equal(result.word, "untested");
    assert.deepEqual(result.usedGrammar, [{rule: "PRESENT_PERFECT", outcome: "correct", fragment: "Has Marina answered"}]);
    assert.deepEqual(result.usedWords, []);
});

test("incidental correct grammar requires actual evidence, excludes the main target, and never overrides reported errors", async () => {
    const {evaluateTranslationPractice} = await import("../core/core.js");
    const proof = {rule: "PRESENT_PERFECT", outcome: "correct", fragment: "Has Marina answered"};
    const input = {exercise: {focus: "grammar", rule: "ALREADY_YET_JUST"}, source: "Марина вже відповіла?", userEnglish: "Has Marina answered already?"};
    replies.push({meaning: "correct", grammar: "correct", usedGrammar: [
        {...proof, rule: "UNKNOWN"}, {...proof, fragment: "has replied"}, {...proof, outcome: "uncertain"},
        {...proof, rule: "ALREADY_YET_JUST"}, proof, proof,
    ]});
    const result = await evaluateTranslationPractice(input);
    assert.equal(result.grammar, "correct");
    assert.deepEqual(result.usedGrammar, [proof]);
    replies.push({meaning: "correct", grammar: "correct", usedGrammar: [proof],
        otherGrammar: [{rule: "PRESENT_PERFECT", outcome: "incorrect", fragment: "answered already", correction: "answered yet"}]});
    assert.deepEqual((await evaluateTranslationPractice(input)).usedGrammar, []);
    replies.push({meaning: "uncertain", usedGrammar: [proof]});
    assert.deepEqual((await evaluateTranslationPractice(input)).usedGrammar, []);
    replies.push({meaning: "correct", grammar: "correct", usedGrammar: [proof]});
    assert.deepEqual((await evaluateTranslationPractice({...input, userEnglish: "Marina answered already."})).usedGrammar, []);
});

test("personal-name targets are rejected before generation, while the common noun marina remains usable", async () => {
    const count = requests.length;
    await assert.rejects(generateTranslationSample({practice: {focus: "word", target: {word: "marina", meaning: "a female given name"}}}), {code: "AI_PRACTICE_PAIR"});
    assert.equal(requests.length, count);
    replies.push({text: "Човен стоїть у яхтовій гавані.", en: ["The boat is in the marina."], target: {word: "marina", meaning: "a harbour for yachts", level: "B2"}},
        {verdict: "ok", targetUses: [{word: "marina", fragment: "marina"}]});
    const sample = await generateTranslationSample({practice: {focus: "word", target: {word: "marina", meaning: "a harbour for yachts"}, recentSentences: []}});
    assert.equal(sample.en[0], "The boat is in the marina.");
});

test("vocabulary checks return native translations for an unused phrasal target and incidental spelling mistakes", async () => {
    const {evaluateTranslationPractice} = await import("../core/core.js");
    replies.push({meaning: "correct", word: "untested", wordTranslation: " скасовувати ", wordLevel: "A2",
        otherWords: [{word: "picnic", meaning: "an occasion when people eat a meal outdoors", translation: " пікнік ",
            kind: "spelling", fragment: "picknic", level: "A2"}]});
    const result = await evaluateTranslationPractice({exercise: {focus: "word",
        target: {word: "call off", meaning: "cancel a planned event or activity"}}, locale: "uk-UA",
        source: "Ми скасували пікнік.", userEnglish: "We cancelled the picknic."});
    assert.equal(result.meaning, "correct");
    assert.equal(result.word, "untested");
    assert.equal(result.wordTranslation, "скасовувати");
    assert.equal(result.otherWords[0].translation, "пікнік");
    assert.equal(result.otherWords[0].meaning, "an occasion when people eat a meal outdoors");
    assert.match(lastPrompt(), /Do not regenerate known dictionary metadata/);
    assert.equal(JSON.parse(requests.at(-1).input[1].content[0].text).locale, "uk-UA");

    replies.push({meaning: "correct", word: "untested", wordTranslation: {uk: "скасовувати"},
        otherWords: [{word: "picnic", meaning: "an outdoor meal", translation: "x".repeat(161), kind: "spelling"}]});
    const malformed = await evaluateTranslationPractice({exercise: {focus: "word",
        target: {word: "call off", meaning: "cancel a planned event"}}, userEnglish: "We cancelled the picknic."});
    assert.equal(malformed.wordTranslation, undefined);
    assert.equal(malformed.otherWords[0].translation, undefined);
});

test("incidental mistakes and the active word carry lexical levels independently of a B2 exercise", async () => {
    const {evaluateTranslationPractice} = await import("../core/core.js");
    replies.push({meaning: "incorrect", grammar: "correct", otherWords: [
        {word: "be late", meaning: "arrive after the expected time", kind: "word_fit", level: "A1"},
        {word: "exit", meaning: "a way out", kind: "word_fit", level: "A2"},
    ]});
    const result = await evaluateTranslationPractice({exercise: {focus: "grammar", rule: "MIXED_CONDITIONALS", level: "B2"},
        source: "Якби я вийшов через інші двері, то не запізнився б.", userEnglish: "If I had used another entrance, I would not come lately."});
    assert.deepEqual(result.otherWords.map(({word, level, levelSource}) => ({word, level, levelSource})),
        [{word: "be late", level: "A1", levelSource: "lexical"}, {word: "exit", level: "A2", levelSource: "lexical"}]);
    replies.push({meaning: "correct", word: "correct", wordLevel: "A1"});
    const active = await evaluateTranslationPractice({exercise: {focus: "word", level: "B2", target: {word: "be late", meaning: "arrive after the expected time"}},
        source: "Я запізнюся.", userEnglish: "I'll be late."});
    assert.equal(active.wordLevel, "A1");
});

test("sense metadata reclassifies old words by meaning and never invents a level for an unclassified name", async () => {
    const {translateVocabularySenses} = await import("../core/core.js");
    replies.push({translations: [
        {senseId: "late", translation: "запізнюватися", level: "A1"},
        {senseId: "lie", translation: "розташовуватися", level: "B1"},
        {senseId: "marina", translation: "Марина", level: null},
    ]});
    const result = await translateVocabularySenses({includeLevels: true, senses: [
        {senseId: "late", word: "be late", meaning: "arrive after the expected time"},
        {senseId: "lie", word: "lie", meaning: "be located somewhere"},
        {senseId: "marina", word: "marina", meaning: "a female given name"},
    ]});
    assert.equal(result.late.level, "A1");
    assert.equal(result.late.word, "be late");
    assert.equal(result.lie.level, "B1");
    assert.equal(result.marina.level, null);
    assert.equal(result.marina.levelVersion, 1);
    assert.match(lastPrompt(), /independently of the exercise/);
});

test("a missing per-word level in legacy vocabulary evaluation does not inherit the supplied B2 fallback", async () => {
    const {evaluateVocabularyUsage} = await import("../core/core.js");
    replies.push({words: [{word: "bag", correct: true, lexicalStatus: "real"}]},
        {translations: [{word: "bag", translation: "сумка"}]});
    const result = await evaluateVocabularyUsage({userAnswer: "bag", fallbackLevel: "B2"});
    assert.equal(result.words[0].level, null);
    assert.equal(result.words[0].levelVersion, 0);
});

test("generation repairs an incoherent sleep target to oversleep before validating its English example", async () => {
    const original = {word: "sleep", meaning: "oversleep; sleep longer than intended", level: "A2"};
    replies.push({text: "Я сегодня проспал.", en: ["I overslept today."], target: {
        word: "oversleep", meaning: "sleep longer than intended", translation: "проспать", level: "B1",
    }}, {verdict: "ok", targetUses: [{word: "oversleep", fragment: "overslept"}]});
    const sample = await generateTranslationSample({targetLocale: "ru-RU",
        practice: {focus: "word", target: original, recentSentences: []}});
    assert.equal(sample.target.word, "oversleep");
    assert.equal(sample.target.id, "oversleep:sleep longer than intended");
    assert.equal(sample.target.translation, "проспать");
    assert.deepEqual(sample.targetUses, [{word: "oversleep", fragment: "overslept"}]);
    const qualityInput = JSON.parse(requests.at(-1).input[1].content[0].text);
    assert.equal(qualityInput.target.word, "oversleep");
    assert.equal(qualityInput.requestedTarget.word, "sleep");
    assert.match(lastPrompt(-2), /Never invent a sense of "sleep" meaning "oversleep"/);
});

test("a generation cannot claim ordinary sleep was tested by an oversleep example or a substring of overslept", async () => {
    const input = {practice: {focus: "word", target: {word: "sleep", meaning: "rest with your eyes closed"}, recentSentences: []}};
    for (const use of [{word: "oversleep", fragment: "overslept"}, {word: "sleep", fragment: "slept"}]) {
        replies.push({text: "Я проспал.", en: ["I overslept."]}, {verdict: "ok", targetUses: [use]});
        await assert.rejects(generateTranslationSample(input), {code: "AI_PRACTICE_PAIR"});
    }
});

test("legacy generation uses oversleep even when the model omits the optional target repair", async () => {
    replies.push({text: "Я сьогодні проспав.", en: ["I overslept today."]},
        {verdict: "ok", targetUses: [{word: "oversleep", fragment: "overslept"}]});
    const sample = await generateTranslationSample({targetLocale: "uk-UA", practice: {focus: "word",
        target: {word: "sleep", meaning: "oversleep; sleep longer than intended"}, recentSentences: []}});
    assert.equal(sample.target.word, "oversleep");
    assert.equal(sample.target.translation, "проспати");
    assert.match(lastPrompt(-2), /TARGET_WORD: "oversleep"/);
    assert.equal(JSON.parse(requests.at(-1).input[1].content[0].text).target.word, "oversleep");
});

test("an already open legacy exercise evaluates the corrected target and credits a correct overslept answer", async () => {
    const {evaluateTranslationPractice} = await import("../core/core.js");
    replies.push({meaning: "correct", word: "correct", wordEvidence: {kind: "used", fragment: "overslept"}, wordLevel: "B1"});
    const result = await evaluateTranslationPractice({exercise: {focus: "word", target: {
        word: "sleep", meaning: "oversleep; sleep longer than intended"}}, source: "Я проспав.", userEnglish: "I overslept."});
    const sent = JSON.parse(requests.at(-1).input[1].content[0].text);
    assert.equal(sent.target.word, "oversleep");
    assert.equal(sent.target.meaning, "sleep longer than intended");
    assert.equal(result.target.word, "oversleep");
    assert.equal(result.word, "correct");
    assert.equal(result.wordLevel, "B1");
});

test("the generator cannot reintroduce the old sleep/oversleep mismatch after target repair", async () => {
    replies.push({text: "Я проспав.", en: ["I overslept."], target: {word: "sleep", meaning: "oversleep"}});
    await assert.rejects(generateTranslationSample({practice: {focus: "word", target: {
        word: "sleep", meaning: "oversleep; sleep longer than intended"}, recentSentences: []}}), {code: "AI_PRACTICE_PAIR"});
});

test("a quoted overslept-an-alarm use error is incorrect rather than an unused sleep target", async () => {
    const {evaluateTranslationPractice} = await import("../core/core.js");
    for (const word of ["incorrect", "untested"]) {
        replies.push({meaning: "correct", word, wordEvidence: {kind: "attempt_error", fragment: "overslept an alarm"},
            feedback: "Використай sleep through my alarm.", correctAnswer: "I slept through my alarm."});
        const result = await evaluateTranslationPractice({exercise: {focus: "word", target: {
            word: "sleep", meaning: "oversleep; sleep longer than intended"}},
            source: "Я проспав будильник.", userEnglish: "I overslept an alarm"});
        assert.equal(result.target.word, "oversleep");
        assert.equal(result.word, "incorrect");
        assert.equal(result.correctAnswer, "I slept through my alarm.");
        assert.equal(result.naturalAnswer, "");
        assert.match(lastPrompt(), /collocations and complements/);
        assert.match(lastPrompt(), /I overslept an alarm/);
    }
});

test("a valid sleep-through alternative is not blamed for failing to use the corrupt sleep target", async () => {
    const {evaluateTranslationPractice} = await import("../core/core.js");
    replies.push({meaning: "correct", word: "untested", wordEvidence: {kind: "alternative", fragment: "slept through my alarm"}});
    const result = await evaluateTranslationPractice({exercise: {focus: "word", target: {
        word: "sleep", meaning: "oversleep; sleep longer than intended"}},
        source: "Я проспав будильник.", userEnglish: "I slept through my alarm."});
    assert.equal(result.target.word, "oversleep");
    assert.equal(result.word, "untested");
    assert.equal(result.meaning, "correct");
});

test("target evidence accepts a real possessive form but cannot use a root inside a hyphenated word", async () => {
    replies.push({text: "Это сумка учителя.", en: ["That is the teacher’s bag."]},
        {verdict: "ok", targetUses: [{word: "teacher", fragment: "teacher’s"}]});
    const sample = await generateTranslationSample({targetLocale: "ru-RU", practice: {focus: "word",
        target: {word: "teacher", meaning: "a person who teaches"}, recentSentences: []}});
    assert.equal(sample.targetUses[0].word, "teacher");
    replies.push({text: "Я недоспал.", en: ["I was sleep-deprived."]},
        {verdict: "ok", targetUses: [{word: "sleep", fragment: "sleep"}]});
    await assert.rejects(generateTranslationSample({targetLocale: "ru-RU", practice: {focus: "word",
        target: {word: "sleep", meaning: "rest with your eyes closed"}, recentSentences: []}}), {code: "AI_PRACTICE_PAIR"});
});

test("the exact independently verified example counts its irregular target form even if the evaluator calls it an alternative", async () => {
    const {evaluateTranslationPractice} = await import("../core/core.js");
    const exercise = {focus: "word", target: {word: "oversleep", meaning: "sleep longer than intended"},
        examples: ["I overslept."], targetUses: [{word: "oversleep", fragment: "overslept"}]};
    for (const word of ["untested", "incorrect"]) {
        replies.push({meaning: "correct", word, wordEvidence: {kind: "alternative", fragment: "overslept"},
            feedback: "The target was not used."});
        const result = await evaluateTranslationPractice({exercise, source: "Я проспал.", userEnglish: "I overslept"});
        assert.equal(result.word, "correct");
        assert.equal(result.meaning, "correct");
        assert.equal(result.feedback, "");
    }
    replies.push({meaning: "correct", word: "untested", wordEvidence: {kind: "alternative", fragment: "slept too long"}});
    const synonym = await evaluateTranslationPractice({exercise, source: "Я проспал.", userEnglish: "I slept too long."});
    assert.equal(synonym.word, "untested");
});

test("oversleep is not silently accepted as an inflection of a healthy sleep target", async () => {
    const {evaluateTranslationPractice} = await import("../core/core.js");
    replies.push({meaning: "incorrect", word: "untested", wordEvidence: {kind: "alternative", fragment: "overslept"}});
    const result = await evaluateTranslationPractice({exercise: {focus: "word", target: {word: "sleep", meaning: "rest with your eyes closed"},
        examples: ["I slept."], targetUses: [{word: "sleep", fragment: "slept"}]}, source: "Я спал.", userEnglish: "I overslept."});
    assert.notEqual(result.word, "correct");
});

test("word-choice corrections report the intended coherent headword and do not credit the misused word", async () => {
    const {evaluateTranslationPractice} = await import("../core/core.js");
    replies.push({meaning: "incorrect", grammar: "correct", otherWords: [{
        word: "oversleep", meaning: "sleep longer than intended", kind: "word_fit", fragment: "slept",
    }], usedWords: [{word: "sleep", meaning: "rest with your eyes closed", translation: "спать", fragment: "slept", level: "A1"}]});
    const result = await evaluateTranslationPractice({exercise: {focus: "grammar", rule: "PAST_SIMPLE"},
        source: "Я проспал.", userEnglish: "I slept."});
    assert.equal(result.otherWords[0].word, "oversleep");
    assert.equal(result.otherWords[0].fragment, "slept");
    assert.deepEqual(result.usedWords, []);
});

test("a vague replacement reports the missing phrase while preserving correctly demonstrated grammar", async () => {
    const {evaluateTranslationPractice} = await import("../core/core.js");
    const correction = "If I had booked an appointment earlier, I would be at the doctor's now.";
    replies.push({meaning: "correct", grammar: "correct", otherWords: [{
        word: "book an appointment", meaning: "arrange a time to see a doctor", kind: "omission",
        sourceFragment: "записался", fragment: "done it",
    }], usedWords: [{word: "do", meaning: "perform an action", translation: "робити", fragment: "done", level: "A1"}],
        naturalAnswer: correction});
    const result = await evaluateTranslationPractice({exercise: {focus: "grammar", rule: "MIXED_CONDITIONALS", examples: [correction]},
        source: "Если бы я раньше записался, сейчас бы уже был у врача.",
        userEnglish: "If I had done it sooner, I would be at the doctors now"});
    assert.equal(result.meaning, "incorrect");
    assert.equal(result.grammar, "correct");
    assert.equal(result.word, "untested");
    assert.deepEqual(result.otherWords, [{word: "book an appointment", meaning: "arrange a time to see a doctor",
        kind: "omission", fragment: "done it", sourceFragment: "записался"}]);
    assert.deepEqual(result.usedWords, []);
    assert.equal(result.correctAnswer, correction);
    assert.equal(result.naturalAnswer, "");
});

test("a complete omission can be recorded using source evidence without an invented answer fragment", async () => {
    const {evaluateTranslationPractice} = await import("../core/core.js");
    replies.push({meaning: "incorrect", grammar: "correct", otherWords: [{
        word: "carefully", meaning: "with close attention", kind: "omission", sourceFragment: "уважно", fragment: "",
    }]});
    const result = await evaluateTranslationPractice({exercise: {focus: "grammar", rule: "PAST_SIMPLE"},
        source: "Він уважно прочитав інструкцію.", userEnglish: "He read the instructions."});
    assert.deepEqual(result.otherWords, [{word: "carefully", meaning: "with close attention", kind: "omission", sourceFragment: "уважно"}]);
    assert.equal(result.grammar, "correct");
});

test("omission reports require a complete source quote and any replacement must occur in the answer", async () => {
    const {evaluateTranslationPractice} = await import("../core/core.js");
    const input = {exercise: {focus: "grammar", rule: "MIXED_CONDITIONALS"},
        source: "Если бы я раньше записался, сейчас бы уже был у врача.",
        userEnglish: "If I had done it sooner, I would be at the doctor's now."};
    for (const evidence of [{}, {sourceFragment: "запис"}, {sourceFragment: "забронировал"},
        {sourceFragment: "записался", fragment: "done something"}]) {
        replies.push({meaning: "correct", grammar: "correct", otherWords: [{
            word: "book an appointment", meaning: "arrange a time to see a doctor", kind: "omission", ...evidence,
        }]});
        const result = await evaluateTranslationPractice(input);
        assert.deepEqual(result.otherWords, []);
        assert.equal(result.meaning, "correct");
    }
    replies.push({meaning: "uncertain", grammar: "correct", otherWords: [{
        word: "book an appointment", meaning: "arrange a time to see a doctor", kind: "omission", sourceFragment: "записался",
    }]});
    const uncertain = await evaluateTranslationPractice(input);
    assert.deepEqual(uncertain.otherWords, []);
    assert.equal(uncertain.meaning, "uncertain");
});

test("suggesting another phrasing does not itself create a lexical error for a valid paraphrase", async () => {
    const {evaluateTranslationPractice} = await import("../core/core.js");
    const naturalAnswer = "If I had booked an appointment earlier, I would be at the doctor's now.";
    replies.push({meaning: "correct", grammar: "correct", otherWords: [], naturalAnswer});
    const result = await evaluateTranslationPractice({exercise: {focus: "grammar", rule: "MIXED_CONDITIONALS"},
        source: "Если бы я раньше записался, сейчас бы уже был у врача.",
        userEnglish: "If I had arranged to see the doctor earlier, I would be at the doctor's now."});
    assert.equal(result.meaning, "correct");
    assert.equal(result.grammar, "correct");
    assert.deepEqual(result.otherWords, []);
    assert.equal(result.naturalAnswer, naturalAnswer);
});

test("a missing article is reported separately from a correctly demonstrated relative clause", async () => {
    const {evaluateTranslationPractice} = await import("../core/core.js");
    replies.push({meaning: "correct", grammar: "correct", otherGrammar: [{rule: "ARTICLES", outcome: "incorrect",
        fragment: "on table", correction: "on the table"}]});
    const result = await evaluateTranslationPractice({exercise: {focus: "grammar", rule: "RELATIVE_CLAUSES"},
        source: "Візьми книжку, яка лежить на столі", userEnglish: "Take the book that’s on table."});
    assert.equal(result.meaning, "correct");
    assert.equal(result.grammar, "correct");
    assert.deepEqual(result.otherGrammar, [{rule: "ARTICLES", outcome: "incorrect", fragment: "on table", correction: "on the table"}]);
    assert.deepEqual(result.otherWords, []);
});

test("vocabulary practice can report a grammar error without failing the correctly used target word", async () => {
    const {evaluateTranslationPractice} = await import("../core/core.js");
    replies.push({meaning: "correct", word: "correct", grammar: "incorrect", otherGrammar: [{rule: "ARTICLES",
        outcome: "incorrect", fragment: "on table", correction: "on the table"}]});
    const result = await evaluateTranslationPractice({exercise: {focus: "word", target: {word: "book", meaning: "a work you read"}},
        source: "Книжка лежить на столі.", userEnglish: "The book is on table."});
    assert.equal(result.word, "correct");
    assert.equal(result.grammar, "untested");
    assert.equal(result.otherGrammar[0].rule, "ARTICLES");
});

test("incidental grammar errors require a known distinct rule, actual answer evidence, and a real correction", async () => {
    const {evaluateTranslationPractice} = await import("../core/core.js");
    const error = {rule: "ARTICLES", outcome: "incorrect", fragment: "on table", correction: "on the table"};
    replies.push({meaning: "correct", grammar: "correct", otherGrammar: [
        {...error, rule: "UNKNOWN_RULE"}, {...error, outcome: "correct"}, {...error, fragment: "on desk"},
        {...error, correction: "on table"}, {...error, fragment: "table", correction: "  Table  "},
        {...error, rule: "RELATIVE_CLAUSES"}, error, error,
    ]});
    const input = {exercise: {focus: "grammar", rule: "RELATIVE_CLAUSES"},
        source: "Візьми книжку, яка лежить на столі.", userEnglish: "Take the book that's on table."};
    const result = await evaluateTranslationPractice(input);
    assert.deepEqual(result.otherGrammar, [error]);
    replies.push({meaning: "uncertain", grammar: "correct", otherGrammar: [error]});
    const uncertain = await evaluateTranslationPractice(input);
    assert.deepEqual(uncertain.otherGrammar, []);
    assert.equal(uncertain.grammar, "uncertain");
});

test("a clear spelling mistake in grammar reports the corrected headword without failing grammar", async () => {
    const {evaluateTranslationPractice} = await import("../core/core.js");
    replies.push({meaning: "correct", grammar: "correct", otherWords: [
        {word: "otherwise", meaning: "if not; in a different situation", kind: "spelling"},
    ]});
    const result = await evaluateTranslationPractice({exercise: {focus: "grammar", rule: "IMPERATIVES"},
        source: "Поспішай, інакше запізнишся.", userEnglish: "Hurry up, othervise you will be late."});
    assert.equal(result.grammar, "correct");
    assert.deepEqual(result.otherWords, [{word: "otherwise", meaning: "if not; in a different situation", kind: "spelling"}]);
    assert.match(lastPrompt(), /including spelling mistakes even when the sentence is understandable/);
    assert.match(lastPrompt(), /corrected real dictionary headword, never the misspelling/);
});

test("a misspelled vocabulary target is incorrect with actual evidence, while a valid alternative remains untested", async () => {
    const {evaluateTranslationPractice} = await import("../core/core.js");
    const exercise = {focus: "word", target: {word: "otherwise", meaning: "if not; in a different situation"}};
    replies.push({meaning: "correct", word: "incorrect", wordEvidence: {kind: "attempt_error", fragment: "othervise"}});
    const result = await evaluateTranslationPractice({exercise,
        source: "Поспішай, інакше запізнишся.", userEnglish: "Hurry up, othervise you will be late."});
    assert.equal(result.meaning, "correct");
    assert.equal(result.word, "incorrect");
    assert.match(lastPrompt(), /misspelling of the active vocabulary target makes word incorrect/);
    replies.push({meaning: "correct", word: "incorrect", wordEvidence: {kind: "alternative", fragment: "or else"}});
    const alternative = await evaluateTranslationPractice({exercise,
        source: "Поспішай, інакше запізнишся.", userEnglish: "Hurry up, or else you will be late."});
    assert.equal(alternative.word, "untested");
});

test("practice checking reports actual non-target vocabulary without accepting absent or article words", async () => {
    const {evaluateTranslationPractice} = await import("../core/core.js");
    replies.push({meaning: "correct", word: "correct", usedWords: [
        {word: "buy", meaning: "get something by paying", translation: "купить", fragment: "buy", level: "A1"},
        {word: "bread", meaning: "food made from flour", translation: "хлеб", fragment: "bread", level: "A1"},
        {word: "bag", meaning: "a container", translation: "сумка", fragment: "bag", level: "A1"},
        {word: "a", meaning: "article", translation: "один", fragment: "a", level: "A1"},
    ]});
    const result = await evaluateTranslationPractice({exercise: {focus: "word", target: {word: "buy", meaning: "get something by paying"}},
        source: "Я хочу купить хлеб.", userEnglish: "I want to buy some bread."});
    assert.deepEqual(result.usedWords.map((entry) => entry.word), ["buy", "bread"]);
});

test("sense translation uses the supplied meaning to distinguish book and preserves IDs", async () => {
    const {translateVocabularySenses} = await import("../core/core.js");
    replies.push({translations: [{senseId: "book:read", translation: "книга"}, {senseId: "book:reserve", translation: "забронировать"}]});
    assert.deepEqual(await translateVocabularySenses({locale: "ru-RU", senses: [
        {word: "book", senseId: "book:read", meaning: "a work you read"},
        {word: "book", senseId: "book:reserve", meaning: "reserve a place"},
    ]}), {"book:read": "книга", "book:reserve": "забронировать"});
});

test("articles never trigger vocabulary translation requests, including multi-locale requests", async () => {
    const {translateVocabularyWords, translateVocabularyWordsForLocales, evaluateVocabularyUsage} = await import("../core/core.js");
    const count = requests.length;
    assert.deepEqual(await translateVocabularyWords({words: ["a", " AN ", "THE"]}), {});
    assert.deepEqual(await translateVocabularyWordsForLocales({words: ["a", "an", "the"]}), {});
    assert.deepEqual(await evaluateVocabularyUsage({userAnswer: "A, an, THE."}), {words: [], feedback: "", translations: {}});
    await assert.rejects(generateTranslationSample({practice: {focus: "word", target: {word: "a"}}}), {code: "AI_PRACTICE_PAIR"});
    assert.equal(requests.length, count);
});

test("dictionary translation filters articles from mixed requests and unsolicited model results", async () => {
    const {translateVocabularyWords, translateVocabularyWordsForLocales} = await import("../core/core.js");
    replies.push({translations: [{word: "a", translation: "один"}, {word: "bag", translation: "сумка"},
        {word: "i", translation: "я"}, {word: "other", translation: "інший"}]});
    assert.deepEqual(await translateVocabularyWords({words: ["a", "an", "the", "bag", "I"]}), {bag: "сумка", i: "я"});
    assert.deepEqual(JSON.parse(requests.at(-1).input[1].content[0].text.split("WORDS:\n")[1]), ["i"]);
    replies.push({translations: [{word: "the", translations: {"uk-UA": "той"}},
        {word: "a lot of", translations: {"uk-UA": "багато"}}]});
    assert.deepEqual(await translateVocabularyWordsForLocales({words: ["the", "a lot of"], locales: ["uk-UA"]}),
        {"a lot of": {"uk-UA": "багато"}});
});

test("vocabulary checking omits articles while keeping pronouns and the sentence context", async () => {
    const {evaluateVocabularyUsage} = await import("../core/core.js");
    replies.push({words: ["a", "an", "the", "i", "bag"].map((word) => ({
        word, correct: true, mistakeType: null, lexicalStatus: "real", level: "A1",
    }))});
    const result = await evaluateVocabularyUsage({userAnswer: "I have a bag."});
    assert.deepEqual(result.words.map(({word}) => word), ["i", "bag"]);
    assert.deepEqual(Object.keys(result.translations), ["i", "bag"]);
    assert.match(lastPrompt(), /I have a bag\./);
    assert.equal(requests.length, 1, "already translated words do not need a second model call");
});

test("grammar generation has one rule and ignores a supplied vocabulary word", async () => {
    replies.push({text: " Я загубив гаманець. ", en: [" I've lost my wallet. "], rules: ["PAST_SIMPLE"],
        hint: "  У Present Perfect використовуємо have/has + past participle.  "}, { verdict: "ok" });
    const sample = await generateTranslationSample({
        targetRules: ["PRESENT_PERFECT", "PAST_SIMPLE"],
        vocabularyWord: "lose", level: "B1", targetLocale: "uk-UA",
        avoidSentence: "Я загубив ключі.",
    });
    assert.deepEqual(sample, {
        rules: ["PRESENT_PERFECT"], text: "Я загубив гаманець.",
        en: ["I've lost my wallet."], hint: "У Present Perfect використовуємо have/has + past participle.",
    });
    assert.match(lastPrompt(-2), /TARGET_GRAMMAR: PRESENT_PERFECT/);
    assert.doesNotMatch(lastPrompt(-2), /TARGET_WORD:|TARGET_MEANING:/);
    assert.match(lastPrompt(-2), /PREVIOUS_SENTENCE: "Я загубив ключі\."/);
    assert.doesNotMatch(lastPrompt(-2), /PAST_SIMPLE|DIVERSITY_BRIEF|PROJECT_RULES|LANGUAGE_PROFILE/);
});

test("personalized grammar exercises preserve hints while vocabulary exercises suppress unsolicited hints", async () => {
    replies.push({text: "Я зараз читаю.", en: ["I'm reading now."], hint: "Для дії, що триває зараз: am/is/are + verb-ing."}, {verdict: "ok"});
    const grammar = await generateTranslationSample({targetRules: ["PRESENT_CONT_NOW"], targetLocale: "uk-UA",
        practice: {focus: "grammar", recentSentences: []}});
    assert.equal(grammar.hint, "Для дії, що триває зараз: am/is/are + verb-ing.");
    replies.push({text: "Я купив хліб.", en: ["I bought bread."], hint: "The word is bread."}, {verdict: "ok", targetUses: [{word: "bread", fragment: "bread"}]});
    const vocabulary = await generateTranslationSample({targetLocale: "uk-UA",
        practice: {focus: "word", target: {word: "bread", meaning: "food made from flour"}, recentSentences: []}});
    assert.equal(vocabulary.hint, "");
});

test("generation tolerates an absent word and locale and rejects an unusable response", async () => {
    replies.push({text: "Можна позичити зарядку?", en: "Can I borrow a charger?"}, { verdict: "ok" });
    const sample = await generateTranslationSample({targetRules: ["CAN_CANT"], targetLocale: "null"});
    assert.deepEqual(sample.en, ["Can I borrow a charger?"]);
    assert.match(lastPrompt(-2), /SOURCE_LANGUAGE: uk-UA/);
    assert.doesNotMatch(lastPrompt(-2), /TARGET_WORD:/);
    replies.push({text: "Я чекаю."});
    await assert.rejects(generateTranslationSample({targetRules: ["PRESENT_CONT_NOW"]}), /INVALID_TRANSLATION_SAMPLE/);
    const count = requests.length;
    await assert.rejects(generateTranslationSample({targetRules: []}), /targetRules required/);
    assert.equal(requests.length, count);
});

test("quick and detailed checks receive the explicit construction requirement", async () => {
    replies.push({answer_is_correct: false});
    assert.deepEqual(await quickEvaluateAnswer({
        rules: ["PRESENT_PERFECT"], textToTranslate: "Я загубив гаманець.", userEnglish: "I lost my wallet.",
    }), {answer_is_correct: false});
    assert.match(lastPrompt(), /TARGET_GRAMMAR: Present Perfect/);
    assert.match(lastPrompt(), /actually uses TARGET_GRAMMAR/);
    replies.push({
        answer_is_correct: false, correct_answer: "I've lost my wallet.", natural_answer: null,
        tip_if_wrong: "Зміст передано правильно. Потрібно використати Present Perfect.",
        scores: [0], violated_rules: ["PRESENT_PERFECT"],
    });
    const result = await evaluateAndCoach({
        rules: ["PRESENT_PERFECT"], textToTranslate: "Я загубив гаманець.", userEnglish: "I lost my wallet.",
    });
    assert.equal(result.answer_is_correct, false);
    assert.deepEqual(result.scores, [0]);
    assert.match(lastPrompt(), /Do not call an otherwise grammatical translation ungrammatical/);
    assert.match(lastPrompt(), /no requirement to guess a hidden vocabulary word/);
});

test("personalized exercises keep the selected sense and reject repeated sentences", async () => {
    const target = { word: "lose", meaning: "be unable to find something you had" };
    const practice = { focus: "word", target, recentSentences: ["Я загубив ключі!"] };
    const input = {
        targetRules: ["PRESENT_PERFECT"], vocabularyWord: target.word,
        level: "B1", practice,
    };

    replies.push({ text: "Я загубив маминого собаку.", en: ["I've lost my mum's dog."] }, { verdict: "ok", targetUses: [{word: "lose", fragment: "lost"}] });
    const sample = await generateTranslationSample(input);
    assert.deepEqual(sample.rules, []);
    assert.equal(sample.text, "Я загубив маминого собаку.");
    assert.match(lastPrompt(-2), /TARGET_MEANING: "be unable to find something you had"/);
    assert.doesNotMatch(lastPrompt(-2), /TARGET_GRAMMAR:|PRESENT_PERFECT/);
    assert.match(lastPrompt(-2), /LEVEL: B1/);

    replies.push({ text: "Я загубив ключі.", en: ["I've lost my keys."] });
    await assert.rejects(generateTranslationSample(input), { code: "AI_PRACTICE_PAIR" });
    replies.push({ incompatible: true });
    await assert.rejects(generateTranslationSample(input), { code: "AI_PRACTICE_PAIR" });
});

test("rejection logging is silent by default and when disabled", async t => {
    const log = t.mock.method(console, "log", () => {});
    const previousLogging = process.env.LOG_TRANSLATION_REJECTIONS;
    t.after(() => {
        if (previousLogging === undefined) delete process.env.LOG_TRANSLATION_REJECTIONS;
        else process.env.LOG_TRANSLATION_REJECTIONS = previousLogging;
    });
    const {recordTranslationRejection} = await import("../core/translationRejections.js");
    delete process.env.LOG_TRANSLATION_REJECTIONS;
    await recordTranslationRejection({reason: "Rejected example"});
    process.env.LOG_TRANSLATION_REJECTIONS = "false";
    await recordTranslationRejection({reason: "Rejected example"});
    assert.equal(log.mock.callCount(), 0);
});

test("quality check sees the exact learner context and every English example", async t => {
    const log = t.mock.method(console, "log", () => {});
    const previousLogging = process.env.LOG_TRANSLATION_REJECTIONS;
    process.env.LOG_TRANSLATION_REJECTIONS = "true";
    t.after(() => {
        if (previousLogging === undefined) delete process.env.LOG_TRANSLATION_REJECTIONS;
        else process.env.LOG_TRANSLATION_REJECTIONS = previousLogging;
    });
    const practice = { focus: "word", target: { word: "book", meaning: "a work you read" }, recentSentences: [] };
    const input = { targetRules: ["COMPARATIVES"], vocabularyWord: "book", practice };
    const pair = {
        text: "Ця книжка товстіша за ту.",
        context: "Ви порівнюєте дві книжки на полиці.",
        en: ["This book is thicker than that one.", "This book is longer than that one."],
    };
    replies.push(pair, { verdict: "reject", reason: "Thicker and longer convey different properties." });
    await assert.rejects(generateTranslationSample(input), { code: "AI_PRACTICE_PAIR" });
    const {dictionary, ...reviewedPair} = JSON.parse(requests.at(-1).input[1].content[0].text);
    assert.ok(Array.isArray(dictionary));
    assert.deepEqual(reviewedPair, {
        locale: "uk-UA", ...pair, target: practice.target,
    });
    assert.equal(log.mock.callCount(), 1);
    assert.equal(log.mock.calls[0].arguments[0], "Rejected translation:");
    const rejected = log.mock.calls[0].arguments[1];
    assert.equal(rejected.text, pair.text);
    assert.deepEqual(rejected.en, pair.en);
    assert.equal(rejected.reason, "Thicker and longer convey different properties.");
    assert.equal(rejected.focus, "word");
    replies.push(pair, {});
    await assert.rejects(generateTranslationSample(input), { code: "AI_PRACTICE_PAIR" });
});

test("grammar checking ignores vocabulary targets and preserves accurate alternatives", async () => {
    const { evaluateTranslationPractice } = await import("../core/core.js");
    const input = {
        exercise: {
            focus: "grammar",
            rule: "PRESENT_PERFECT",
            target: { word: "book", meaning: "reserve a place or service in advance" },
            examples: ["I've booked a table."],
        },
        source: "Я забронював столик.",
        userEnglish: "I reserved a table.",
    };
    replies.push({ meaning: "correct", grammar: "untested", word: "untested" });
    const result = await evaluateTranslationPractice(input);
    assert.equal(result.meaning, "correct");
    assert.equal(result.grammar, "untested");
    assert.equal(result.word, "untested");
    assert.equal(JSON.parse(requests.at(-1).input[1].content[0].text).target, undefined);

    replies.push({ meaning: "correct", grammar: "incorrect", word: "untested",
        grammarEvidence: { kind: "alternative", fragment: "I reserved" },
        feedback: "The answer needs Present Perfect.", naturalAnswer: "I've booked a table." });
    const alternative = await evaluateTranslationPractice(input);
    assert.equal(alternative.grammar, "untested");
    assert.equal(alternative.feedback, "");
    assert.equal(alternative.naturalAnswer, "");

    replies.push({ grammar: "incorrect", word: "incorrect" });
    const uncertain = await evaluateTranslationPractice(input);
    assert.equal(uncertain.meaning, "uncertain");
    assert.equal(uncertain.grammar, "uncertain");
    assert.equal(uncertain.word, "untested");
});

test("word checking has no grammar requirement, even if the caller supplies a rule", async () => {
    const {evaluateTranslationPractice} = await import("../core/core.js");
    replies.push({meaning: "correct", grammar: "incorrect", word: "correct"});
    const result = await evaluateTranslationPractice({
        exercise: {focus: "word", rule: "PRESENT_PERFECT",
            target: {word: "book", meaning: "reserve a place"}, examples: ["I've booked a table."]},
        source: "Я забронював столик.", userEnglish: "I booked a table.",
    });
    assert.equal(result.meaning, "correct");
    assert.equal(result.word, "correct");
    assert.equal(result.grammar, "untested");
    const input = JSON.parse(requests.at(-1).input[1].content[0].text);
    assert.equal(input.rule, undefined);
    assert.equal(input.target.word, "book");
});

test("grammar-only failures and valid synonyms cannot mark a target word incorrect or learned", async () => {
    const {evaluateTranslationPractice} = await import("../core/core.js");
    const exercise = {focus: "word", target: {word: "book", meaning: "reserve a place"}, examples: ["I've booked a table."]};
    replies.push({meaning: "incorrect", word: "incorrect", correctAnswer: "I've booked a table."});
    const grammarError = await evaluateTranslationPractice({exercise, source: "Я забронював столик.", userEnglish: "I have book a table."});
    assert.equal(grammarError.word, "untested");
    replies.push({meaning: "correct", word: "correct", wordEvidence: {kind: "alternative", fragment: "reserved"}});
    const synonym = await evaluateTranslationPractice({exercise, source: "Я забронював столик.", userEnglish: "I've reserved a table."});
    assert.equal(synonym.word, "untested");
});

test("practice route carries the generated targets through checking", async () => {
    const previousStripeKey = process.env.STRIPE_SECRET_KEY;
    process.env.STRIPE_SECRET_KEY ||= "sk_test_unit";
    const { translationsController } = await import("../controllers/translationController.js");
    const { pool } = await import("../database/pool.js");
    const query = pool.query;
    pool.query = async (sql) => {
        assert.match(String(sql), /SELECT COUNT/);
        return { rows: [{ count: 0 }] };
    };
    const reply = async (body, method = "POST", accountId = "test-account") => {
        let result;
        let status = 200;
        await translationsController.handleTranslationRequest(
            { method, body, query: body, user: { id: accountId } },
            {
                status: (code) => {
                    status = code;
                    return { json: (data) => { result = data; } };
                },
                json: (data) => { result = data; },
            },
            (error) => { throw error; },
            { skipCoach: true },
        );
        return { status, ...result };
    };
    try {
        replies.push({text: "Я загубив ключі.", en: ["I've lost my keys."]}, {verdict: "ok"});
        const grammarTask = await reply({rules: ["PRESENT_PERFECT"], level: "A2",
            practice: {focus: "grammar", rule: "PRESENT_PERFECT", target: null}});
        assert.equal(grammarTask.status, 200);
        assert.equal(grammarTask.exercise.focus, "grammar");
        assert.equal(grammarTask.exercise.target, null);
        assert.deepEqual(grammarTask.rules, ["PRESENT_PERFECT"]);
        assert.equal(grammarTask.exercise.level, "B1");
        assert.match(requests.at(-2).input[1].content[0].text, /LEVEL: A2/);
        assert.equal(grammarTask.exercise.variantId, "affirmative");
        const generatedCalls = requests.length;
        const anotherUser = await reply({rules: ["PRESENT_PERFECT"], level: "A2", practice: {
            focus: "grammar", rule: "PRESENT_PERFECT", variantId: "affirmative", reason: "review",
        }}, "POST", "another-account");
        assert.equal(anotherUser.textToTranslate, grammarTask.textToTranslate);
        assert.equal(anotherUser.exercise.reason, "review");
        assert.notEqual(anotherUser.exercise.id, grammarTask.exercise.id);
        assert.equal(requests.length, generatedCalls, "another account reuses both generation and its quality check");
        replies.push({text: "Вона вже приготувала вечерю.", en: ["She's already made dinner."]}, {verdict: "ok"});
        const unseen = await reply({rules: ["PRESENT_PERFECT"], level: "A2", practice: {
            focus: "grammar", rule: "PRESENT_PERFECT", variantId: "affirmative", seenSentences: [grammarTask.textToTranslate],
        }});
        assert.notEqual(unseen.textToTranslate, grammarTask.textToTranslate);
        assert.equal(requests.length, generatedCalls + 2);
        const checkedCalls = requests.length;
        const grammarResult = await reply({rules: grammarTask.rules, practice: grammarTask.exercise,
            textToTranslate: grammarTask.textToTranslate, translation: "I've lost my keys."});
        assert.equal(grammarResult.assessment.grammar, "correct");
        assert.equal(grammarResult.assessment.word, "untested");
        assert.equal(requests.length, checkedCalls, "verified canonical answers are checked locally");
        replies.push({meaning: "correct", grammar: "correct", otherGrammar: [{rule: "ARTICLES", outcome: "incorrect",
            fragment: "on table", correction: "on the table"}], grammarChecks: [
            {rule: "RELATIVE_CLAUSES", variantId: "that", outcome: "correct", fragment: "that's on table"},
            {rule: "ARTICLES", variantId: "definite", outcome: "incorrect", fragment: "on table", correction: "on the table"},
        ]});
        const incidental = await reply({rules: ["RELATIVE_CLAUSES"], practice: {id: "book-on-table", focus: "grammar", rule: "RELATIVE_CLAUSES", variantId: "that"},
            textToTranslate: "Візьми книжку, яка лежить на столі.", translation: "Take the book that's on table."});
        assert.equal(incidental.assessment.grammar, "correct");
        assert.equal(incidental.assessment.otherGrammar[0].rule, "ARTICLES");
        assert.equal((await reply({rules: [], practice: {focus: "grammar", rule: "PRESENT_PERFECT"}})).status, 400);
        assert.equal((await reply({rules: [], practice: {focus: "word", target: null}})).status, 400);
        assert.equal((await reply({rules: ["ARTICLES"], practice: {focus: "grammar", rule: "ARTICLES", variantId: "these"}})).status, 400);

        replies.push({text: "Я проспал.", en: ["I overslept."], target: {
            word: "oversleep", meaning: "sleep longer than intended", translation: "проспать", level: "B1",
        }}, {verdict: "ok", targetUses: [{word: "oversleep", fragment: "overslept"}]});
        const repaired = await reply({rules: [], level: "B1", practice: {focus: "word",
            target: {word: "sleep", meaning: "oversleep; sleep longer than intended", level: "A2"}}});
        assert.equal(repaired.exercise.target.word, "oversleep");
        assert.equal(repaired.exercise.targetUses[0].word, "oversleep");
        assert.match(repaired.exercise.receiptKey, /^[a-f0-9]{64}$/);
        const beforeRepairedCheck = requests.length;
        const repairedCheck = await reply({rules: [], practice: repaired.exercise,
            textToTranslate: repaired.textToTranslate, translation: "I overslept"});
        assert.equal(repairedCheck.assessment.word, "correct");
        assert.equal(requests.length, beforeRepairedCheck, "the issued receipt verifies repaired targets without another AI check");

        const rules = [];
        const target = { word: "turn on", meaning: "make a light or device start working", level: "A2" };
        replies.push({ text: "Можеш вимкнути світло?", en: ["Can you turn on the light?"] }, { verdict: "reject" });
        const rejected = await reply({ rules, level: "A2", practice: { focus: "word", target, reason: "new" } });
        assert.equal(rejected.status, 422);
        assert.equal(rejected.code, "AI_PRACTICE_PAIR");
        assert.equal(rejected.exercise, undefined);

        replies.push({ text: "Можеш увімкнути світло?", en: ["Can you turn on the light?"] }, { verdict: "ok", targetUses: [{word: "turn on", fragment: "turn on"}] });
        const generated = await reply({ rules, level: "A2", practice: { focus: "word", target, reason: "new" } });
        assert.equal(generated.exercise.rule, null);
        assert.equal(generated.exercise.focus, "word");
        assert.deepEqual(generated.rules, []);
        assert.equal(generated.exercise.target.id, "turn on:make a light or device start working");
        assert.deepEqual(generated.exercise.examples, ["Can you turn on the light?"]);
        const wordCalls = requests.length;
        const sharedWord = await reply({rules: [], level: "A2", practice: {focus: "word", target: {...target, id: "other-users-id"}}},
            "POST", "another-word-account");
        assert.equal(sharedWord.textToTranslate, generated.textToTranslate);
        assert.notEqual(sharedWord.exercise.id, generated.exercise.id);
        assert.deepEqual(sharedWord.exercise.targetUses, generated.exercise.targetUses);
        assert.equal(requests.length, wordCalls);
        replies.push({ meaning: "correct", grammar: "correct", word: "untested" });
        const evaluated = await reply({
            rules, practice: generated.exercise, textToTranslate: generated.textToTranslate,
            translation: "Can you switch on the light?",
        });
        assert.equal(evaluated.assessment.meaning, "correct");
        assert.equal(evaluated.assessment.grammar, "untested");
        assert.equal(evaluated.assessment.word, "untested");

        const callsBeforeLegacy = requests.length;
        assert.equal((await reply({rules: ["COMPARATIVES"], level: "A2"}, "GET")).status, 410);
        assert.equal(requests.length, callsBeforeLegacy);
    } finally {
        pool.query = query;
        if (previousStripeKey === undefined) delete process.env.STRIPE_SECRET_KEY;
        else process.env.STRIPE_SECRET_KEY = previousStripeKey;
    }
});

test("reclassified C1 constructions generate with their existing targets and parts", async () => {
    for (const [rule, variantId, text, en] of [
        ["CLEFT_SENTENCES", "what", "Мені потрібна саме перерва.", "What I need is a break."],
        ["THIRD_CONDITIONAL_VARIATIONS", "might", "Якби він спробував, то, можливо, досяг би успіху.", "If he had tried, he might have succeeded."],
    ]) {
        replies.push({text, en: [en]}, {verdict: "ok"});
        const sample = await generateTranslationSample({level: "C1", targetRules: [rule], practice: {
            focus: "grammar", rule, variantId, recentSentences: [],
        }});
        assert.deepEqual(sample.rules, [rule]);
        assert.equal(sample.variantId, variantId);
        assert.match(lastPrompt(-2), /LEVEL: C1/);
    }
});


test("interactive assessment keeps the evaluation model and uses low reasoning in one request", async () => {
    const {evaluateTranslationPractice} = await import("../core/core.js");
    const {createAssessmentTiming} = await import("../core/assessmentTiming.js");
    let report;
    const timing = createAssessmentTiming({report: value => {report = value;}});
    replies.push({meaning: "correct", grammar: "incorrect", word: "untested", grammarEvidence: {kind: "attempt_error", fragment: "goed"},
        grammarChecks: [{rule: "PAST_SIMPLE", variantId: "irregular", outcome: "incorrect", fragment: "goed", correction: "went"}], feedback: "Use went.", correctAnswer: "I went home."});
    const result = await evaluateTranslationPractice({exercise: {focus: "grammar", rule: "PAST_SIMPLE", variantId: "irregular"},
        source: "Я пішов додому.", userEnglish: "I goed home.", timing}, {verifySample: async () => null});
    timing.finish({});
    assert.equal(result.grammar, "incorrect");
    assert.equal(requests.length, 1);
    assert.equal(requests[0].model, OPENAI_EVALUATION_MODEL);
    assert.equal(requests[0].reasoning.effort, "low");
    assert.equal(report.path, "ai");
    assert.equal(report.effort, "low");
    assert.ok(report.ms.ai >= 0);
    assert.ok(report.ms.dictionary >= 0);
    assert.doesNotMatch(JSON.stringify(report), /goed|додому|feedback/);
});


test("error-free assessments request empty commentary while preserving More natural and diagnostic evidence", async () => {
    const {evaluateTranslationPractice} = await import("../core/core.js");
    const exercise = {focus: "grammar", rule: "PRESENT_PERFECT"};
    for (const [grammar, answer, naturalAnswer] of [
        ["correct", "I have already finished my work.", "I've already finished my work."],
        ["untested", "I finished my work already.", ""],
    ]) {
        replies.push({meaning: "correct", grammar, feedback: "", naturalAnswer});
        const result = await evaluateTranslationPractice({exercise, source: "Я вже закінчив роботу.", userEnglish: answer},
            {verifySample: async () => null});
        assert.equal(result.meaning, "correct");assert.equal(result.grammar, grammar);
        assert.equal(result.feedback, "");assert.equal(result.naturalAnswer, naturalAnswer);
        assert.match(lastPrompt(), /Leave feedback empty for error-free answers, including valid alternatives with an untested target/);
        assert.match(lastPrompt(), /briefly explain actual errors or uncertainty/);
        assert.match(lastPrompt(), /An optional naturalAnswer may improve an already correct/);
        assert.doesNotMatch(lastPrompt(), /feedback.*about actual errors or an untested active target only/);
    }
    replies.push({meaning: "correct", grammar: "correct", feedback: "Use the definite article before table.",
        otherGrammar: [{rule: "ARTICLES", outcome: "incorrect", fragment: "on table", correction: "on the table"}]});
    const incidental = await evaluateTranslationPractice({exercise, source: "Я поклав її на стіл.", userEnglish: "I have put it on table."},
        {verifySample: async () => null});
    assert.equal(incidental.meaning, "correct");assert.equal(incidental.otherGrammar[0].rule, "ARTICLES");
    assert.equal(incidental.feedback, "Use the definite article before table.");
    replies.push({meaning: "uncertain", grammar: "untested", feedback: "Please clarify the intended meaning."});
    const uncertain = await evaluateTranslationPractice({exercise, source: "Я вже закінчив роботу.", userEnglish: "Done that thing."},
        {verifySample: async () => null});
    assert.equal(uncertain.meaning, "uncertain");assert.equal(uncertain.feedback, "Please clarify the intended meaning.");
});


test("learner situations are localized during the existing quality review for each source locale", async () => {
    for (const [locale, text, context] of [
        ["uk-UA", "Мені треба ненадовго вийти.", "Людина вибачається й каже, що ненадовго вийде з кімнати."],
        ["pl-PL", "Muszę na chwilę wyjść.", "Ktoś przeprasza i mówi, że musi na chwilę wyjść z pokoju."],
        ["de-DE", "Ich muss kurz raus.", "Jemand entschuldigt sich und verlässt kurz den Raum."],
    ]) {
        const before = requests.length;
        replies.push({text, context: "Someone needs to leave the room briefly.", en: ["I need to leave for a moment."]},
            {verdict: "ok", context});
        const task = await generateTranslationSample({targetRules: ["PRESENT_SIMPLE_FREQ"], targetLocale: locale,
            practice: {focus: "grammar", recentSentences: []}});
        assert.equal(task.context, context);assert.equal(task.contextLocale, locale);
        assert.equal(requests.length - before, 2, "Localization shares the existing generation and quality review");
        assert.match(lastPrompt(-2), /context.*entirely in SOURCE_LANGUAGE/);
        assert.match(lastPrompt(), /return "context" as the same/);
        assert.equal(JSON.parse(requests.at(-1).input[1].content[0].text).locale, locale);
    }
});
test("a situation cannot be delivered when quality review omits its localized form", async () => {
    replies.push({text: "Мені треба вийти.", context: "Someone leaves a room.", en: ["I need to leave."]}, {verdict: "ok"});
    await assert.rejects(generateTranslationSample({targetRules: ["PRESENT_SIMPLE_FREQ"], targetLocale: "uk-UA",
        practice: {focus: "grammar", recentSentences: []}}), {code: "AI_PRACTICE_PAIR"});
});


test("standalone dialogue prefixes are cleaned before the existing quality check, with no extra AI call", async () => {
    replies.push({text:'— Якщо я пізно лягаю, я погано сплю.', en:['— If I go to bed late, I sleep badly.']}, {verdict:'ok'});
    const sample = await generateTranslationSample({targetRules:['ZERO_CONDITIONAL'],targetLocale:'uk-UA',
        avoidSentence:'— Я рано встаю.',practice:{focus:'grammar',recentSentences:['— Я рано встаю.']}});
    assert.equal(sample.text,'Якщо я пізно лягаю, я погано сплю.');
    assert.equal(sample.en[0],'If I go to bed late, I sleep badly.');assert.equal(requests.length,2);
    const quality = JSON.parse(requests[1].input[1].content[0].text);
    assert.equal(quality.text,sample.text);assert.deepEqual(quality.en,sample.en);
    const prompt = requests[0].input.map(item => item.content[0].text).join('\n');
    assert.match(prompt,/Standalone sentences have no leading dialogue dash/);
    assert.doesNotMatch(prompt,/PREVIOUS_SENTENCE: "—/);
});
