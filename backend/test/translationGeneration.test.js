import assert from "node:assert/strict";
import test, {after} from "node:test";
import {mkdtemp, readFile, rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";

// Capture SDK requests without sending paid requests or exposing credentials.
const requests = [];
const replies = [];
const originalFetch = globalThis.fetch;
const originalApiKey = process.env.OPENAI_API_KEY;
const originalLogPath = process.env.TRANSLATION_REJECTION_LOG_PATH;
const logDirectory = await mkdtemp(join(tmpdir(), "goodlang-rejections-"));
process.env.TRANSLATION_REJECTION_LOG_PATH = join(logDirectory, "rejected.jsonl");
process.env.OPENAI_API_KEY = "unit-test-key";
after(async () => {
    globalThis.fetch = originalFetch;
    if (originalApiKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = originalApiKey;
    if (originalLogPath === undefined) delete process.env.TRANSLATION_REJECTION_LOG_PATH;
    else process.env.TRANSLATION_REJECTION_LOG_PATH = originalLogPath;
    await rm(logDirectory, {recursive: true, force: true});
});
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
const {generateTranslationSample, evaluateAndCoach, quickEvaluateAnswer} = await import("../core/core.js");

function lastPrompt(offset = -1) {
    return requests.at(offset).input.map((item) => item.content[0].text).join("\n");
}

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

test("a generation cannot claim sleep was tested by an oversleep example or a substring of overslept", async () => {
    const input = {practice: {focus: "word", target: {word: "sleep", meaning: "oversleep"}, recentSentences: []}};
    for (const use of [{word: "oversleep", fragment: "overslept"}, {word: "sleep", fragment: "slept"}]) {
        replies.push({text: "Я проспал.", en: ["I overslept."]}, {verdict: "ok", targetUses: [use]});
        await assert.rejects(generateTranslationSample(input), {code: "AI_PRACTICE_PAIR"});
    }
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
    assert.deepEqual(JSON.parse(requests.at(-1).input[1].content[0].text.split("WORDS:\n")[1]), ["bag", "i"]);
    replies.push({translations: [{word: "the", translations: {"uk-UA": "той"}},
        {word: "a lot of", translations: {"uk-UA": "багато"}}]});
    assert.deepEqual(await translateVocabularyWordsForLocales({words: ["the", "a lot of"], locales: ["uk-UA"]}),
        {"a lot of": {"uk-UA": "багато"}});
});

test("vocabulary checking omits articles while keeping pronouns and the sentence context", async () => {
    const {evaluateVocabularyUsage} = await import("../core/core.js");
    replies.push({words: ["a", "an", "the", "i", "bag"].map((word) => ({
        word, correct: true, mistakeType: null, lexicalStatus: "real", level: "A1",
    }))}, {translations: [{word: "i", translation: "я"}, {word: "bag", translation: "сумка"}]});
    const result = await evaluateVocabularyUsage({userAnswer: "I have a bag."});
    assert.deepEqual(result.words.map(({word}) => word), ["i", "bag"]);
    assert.deepEqual(Object.keys(result.translations), ["i", "bag"]);
    assert.match(lastPrompt(-2), /I have a bag\./);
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

test("quality check sees the exact learner context and every English example", async () => {
    const practice = { focus: "word", target: { word: "book", meaning: "a work you read" }, recentSentences: [] };
    const input = { targetRules: ["COMPARATIVES"], vocabularyWord: "book", practice };
    const pair = {
        text: "Ця книжка товстіша за ту.",
        context: "Ви порівнюєте дві книжки на полиці.",
        en: ["This book is thicker than that one.", "This book is longer than that one."],
    };
    replies.push(pair, { verdict: "reject", reason: "Thicker and longer convey different properties." });
    await assert.rejects(generateTranslationSample(input), { code: "AI_PRACTICE_PAIR" });
    assert.deepEqual(JSON.parse(requests.at(-1).input[1].content[0].text), {
        locale: "uk-UA", ...pair, target: practice.target,
    });
    const entries = (await readFile(process.env.TRANSLATION_REJECTION_LOG_PATH, "utf8")).trim().split("\n").map(JSON.parse);
    const rejected = entries.at(-1);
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
    const reply = async (body, method = "POST") => {
        let result;
        let status = 200;
        await translationsController.handleTranslationRequest(
            { method, body, query: body, user: { id: "test-account" } },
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
        replies.push({meaning: "correct", grammar: "correct", word: "incorrect"});
        const grammarResult = await reply({rules: grammarTask.rules, practice: grammarTask.exercise,
            textToTranslate: grammarTask.textToTranslate, translation: "I've lost my keys."});
        assert.equal(grammarResult.assessment.grammar, "correct");
        assert.equal(grammarResult.assessment.word, "untested");
        replies.push({meaning: "correct", grammar: "correct", otherGrammar: [{rule: "ARTICLES", outcome: "incorrect",
            fragment: "on table", correction: "on the table"}]});
        const incidental = await reply({rules: ["RELATIVE_CLAUSES"], practice: {id: "book-on-table", focus: "grammar", rule: "RELATIVE_CLAUSES"},
            textToTranslate: "Візьми книжку, яка лежить на столі.", translation: "Take the book that's on table."});
        assert.equal(incidental.assessment.grammar, "correct");
        assert.equal(incidental.assessment.otherGrammar[0].rule, "ARTICLES");
        assert.equal((await reply({rules: [], practice: {focus: "grammar", rule: "PRESENT_PERFECT"}})).status, 400);
        assert.equal((await reply({rules: [], practice: {focus: "word", target: null}})).status, 400);

        replies.push({text: "Я проспал.", en: ["I overslept."], target: {
            word: "oversleep", meaning: "sleep longer than intended", translation: "проспать", level: "B1",
        }}, {verdict: "ok", targetUses: [{word: "oversleep", fragment: "overslept"}]});
        const repaired = await reply({rules: [], level: "B1", practice: {focus: "word",
            target: {word: "sleep", meaning: "oversleep; sleep longer than intended", level: "A2"}}});
        assert.equal(repaired.exercise.target.word, "oversleep");
        assert.equal(repaired.exercise.targetUses[0].word, "oversleep");
        replies.push({meaning: "correct", word: "untested", wordEvidence: {kind: "alternative", fragment: "overslept"}});
        const repairedCheck = await reply({rules: [], practice: repaired.exercise,
            textToTranslate: repaired.textToTranslate, translation: "I overslept"});
        assert.equal(repairedCheck.assessment.word, "correct");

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
        replies.push({ meaning: "correct", grammar: "correct", word: "untested" });
        const evaluated = await reply({
            rules, practice: generated.exercise, textToTranslate: generated.textToTranslate,
            translation: "Can you switch on the light?",
        });
        assert.equal(evaluated.assessment.meaning, "correct");
        assert.equal(evaluated.assessment.grammar, "untested");
        assert.equal(evaluated.assessment.word, "untested");

        replies.push(
            { text: "Ця книжка товстіша за ту.", en: ["This book is longer than that one."] }, { verdict: "reject" },
            { text: "Ця сумка важча за ту.", en: ["This bag is heavier than that one."] }, { verdict: "ok" },
        );
        const retried = await reply({ rules: ["COMPARATIVES"], level: "A2" }, "GET");
        assert.equal(retried.textToTranslate, "Ця сумка важча за ту.");
    } finally {
        pool.query = query;
        if (previousStripeKey === undefined) delete process.env.STRIPE_SECRET_KEY;
        else process.env.STRIPE_SECRET_KEY = previousStripeKey;
    }
});
