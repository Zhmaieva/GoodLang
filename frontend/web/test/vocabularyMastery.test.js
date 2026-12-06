import assert from "node:assert/strict";
import {beforeEach, test} from "node:test";
import {canUseTranslationExercise, chooseTranslationTargets, recordTranslationOutcome} from "../src/services/translationPractice.js";
import {vocabularyLevelMetadata} from "../../../shared/vocabularyLevels.mjs";
import {getVocabularyTranslation} from "../../../shared/vocabularyWords.mjs";
import {
    getLocalVocabularyRecords, getLocalVocabularyWords, markLocalVocabularySynced,
    buildLocalVocabularySummary, mergeVocabularyWords, recordVocabularyPracticeOutcome, saveLocalVocabularyEvaluation,
    saveVocabularySenseTranslations, buildVocabularyContext,
    correctLocalVocabularyTarget,
} from "../src/services/vocabularyService.js";

const DAY = 86400000;
const start = Date.UTC(2026, 10, 1);
const target = {id: "book:reserve", word: "book", meaning: "reserve", level: "A2"};
const task = (id, targetOverride = target) => ({id, sentence: `Речення ${id}`, focus: "word", target: targetOverride, level: "A2"});
const word = () => getLocalVocabularyWords().find((entry) => entry.senseId === target.id);

beforeEach(() => {
    const values = new Map();
    globalThis.localStorage = {
        getItem: (key) => values.get(key) ?? null,
        setItem: (key, value) => values.set(key, value),
        removeItem: (key) => values.delete(key),
    };
    globalThis.window = {localStorage: globalThis.localStorage};
});

test("failed target and incidental vocabulary keep native translations separate from English definitions", () => {
    recordTranslationOutcome(task("native-target", {id: "mean:intend", word: "mean", meaning: "intend; have in mind"}),
        {meaning: "incorrect", word: "incorrect", wordTranslation: "иметь в виду", wordLevel: "B1", otherWords: [
            {word: "picnic", meaning: "an outdoor meal", translation: "пикник", kind: "spelling", level: "A2"},
            {word: "book an appointment", meaning: "arrange a time to see a doctor", translation: "записаться на приём",
                kind: "omission", level: "A2"},
        ]}, {locale: "ru-RU", now: start});
    const records = getLocalVocabularyWords("ru-RU");
    for (const [headword, definition, translation] of [
        ["mean", "intend; have in mind", "иметь в виду"],
        ["picnic", "an outdoor meal", "пикник"],
        ["book an appointment", "arrange a time to see a doctor", "записаться на приём"],
    ]) {
        const record = records.find(({word}) => word === headword);
        assert.equal(getVocabularyTranslation(record, "ru-RU"), translation);
        assert.equal(getVocabularyTranslation(record, "uk-UA"), "");
        assert.equal(record.definition, definition);
        assert.equal(record.status, "needsPractice");
    }
});

function learn() {
    recordVocabularyPracticeOutcome(task("first"), "correct", {now: start});
}

const lieDefinition = "to be in a flat position or to be located somewhere";
const savedLie = () => ({word: "lie", senseId: "lie:position", definition: lieDefinition, attempts: 1, mistakeCount: 1,
    usageHistory: [{id: "old-lie-error", outcome: "incorrect", targeted: true, assisted: false,
        occurredAt: new Date(start).toISOString(), sentence: "Моя книга лежить на полиці."}]});

test("natural lie forms in a grammar answer find and learn the existing position record without rewriting its definition", () => {
    mergeVocabularyWords([savedLie()]);
    for (const text of ["I lay in bed all day.", "I have lain here for hours.", "She was lying on the sofa."]) {
        const context = buildVocabularyContext(text, "Інша побутова ситуація.", null, "uk-UA");
        assert.equal(context.find(({word}) => word === "lie").recordId, "lie:position");
    }
    recordTranslationOutcome({id: "bed-grammar", focus: "grammar", rule: "PAST_SIMPLE", level: "A2",
        sentence: "Я весь день пролежала у ліжку."}, {meaning: "correct", grammar: "correct", usedWords: [
        {word: "lie", meaning: "rest in a horizontal position", translation: "лежати", recordId: "lie:position", level: "A2"},
    ]}, {now: start + DAY, locale: "uk-UA"});
    const words = getLocalVocabularyWords("uk-UA");
    assert.equal(words.length, 1);
    assert.equal(words[0].senseId, "lie:position");
    assert.equal(words[0].definition, lieDefinition);
    assert.equal(words[0].status, "learned");
    assert.equal(words[0].attempts, 2);
    assert.equal(words[0].previousMistakes, 1);
    assert.equal(words[0].meaning, "лежати");
    assert.equal(words[0].mastery.dueAt, start + 15 * DAY);
    assert.equal(chooseTranslationTargets({rulePool: ["PAST_SIMPLE"], now: start + DAY}).focus, "grammar");
});

test("a varied lie vocabulary exercise keeps the original row, learning history and one-review cycle across stale sync", () => {
    const original = savedLie();
    mergeVocabularyWords([original]);
    const exercise = {id: "new-lie-context", focus: "word", target: {id: original.senseId, word: "lie", meaning: lieDefinition},
        sentence: "Я весь день пролежала у ліжку."};
    const result = {meaning: "correct", word: "correct", usedWords: [
        {word: "lie", meaning: "rest in a horizontal position", translation: "лежати", level: "A2"},
    ]};
    recordTranslationOutcome(exercise, result, {now: start + DAY});
    recordTranslationOutcome(exercise, result, {now: start + DAY + 1000});
    mergeVocabularyWords([original]);
    const [learned] = getLocalVocabularyWords();
    assert.equal(getLocalVocabularyWords().length, 1);
    assert.equal(learned.senseId, original.senseId);
    assert.equal(learned.definition, lieDefinition);
    assert.equal(learned.status, "learned");
    assert.equal(learned.attempts, 2);
    assert.equal(learned.usageHistory.length, 2);
});

test("correct lied/untruth usage stays separate even when an observation carries the physical record's ID", () => {
    mergeVocabularyWords([savedLie()]);
    recordTranslationOutcome({id: "lied-answer", focus: "grammar", rule: "PAST_SIMPLE", sentence: "Вона збрехала."},
        {meaning: "correct", grammar: "correct", usedWords: [{word: "lie", meaning: "say something untrue",
            translation: "брехати", recordId: "lie:position", level: "A2"}]}, {now: start + DAY});
    const words = getLocalVocabularyWords();
    assert.equal(words.length, 2);
    const physical = words.find((word) => word.senseId === "lie:position");
    assert.equal(physical.status, "needsPractice");
    assert.equal(physical.attempts, 1);
    assert.equal(words.find((word) => word !== physical).status, "learned");
});

test("two legacy lie meanings sharing a bare-word identity both survive saving and reopening the dictionary", () => {
    localStorage.setItem("goodlang_vocabulary_local_version", "8");
    localStorage.setItem("goodlang_vocabulary_local", JSON.stringify({
        position: {word: "lie", definition: lieDefinition, attempts: 1, mistakeCount: 1},
        untruth: {word: "lie", definition: "say something untrue", attempts: 3, mistakeCount: 1},
    }));
    const first = getLocalVocabularyWords();
    assert.equal(first.length, 2);
    assert.equal(new Set(first.map(({senseId}) => senseId)).size, 2);
    assert.equal(first.find(({definition}) => definition === lieDefinition).attempts, 1);
    assert.equal(first.find(({definition}) => definition === "say something untrue").attempts, 3);
    assert.deepEqual(getLocalVocabularyWords(), first);
});

test("opening the dictionary repairs the screenshot's raw local record and persists the repair without changing attempts", () => {
    const bad = {word: "sleep", definition: "oversleep; sleep longer than intended", attempts: 1, mistakeCount: 1,
        updatedAt: new Date(start).toISOString()};
    const healthy = {word: "sleep", senseId: "sleep:rest", definition: "rest with your eyes closed", attempts: 3};
    localStorage.setItem("goodlang_vocabulary_local_version", "8");
    localStorage.setItem("goodlang_vocabulary_local", JSON.stringify({sleep: bad, "sleep:rest": healthy}));
    const words = getLocalVocabularyWords("uk-UA");
    const repaired = words.find(({word}) => word === "oversleep");
    assert.equal(repaired.definition, "sleep longer than intended");
    assert.equal(repaired.meaning, "проспати");
    assert.equal(repaired.attempts, 1);
    assert.equal(repaired.status, "needsPractice");
    assert.equal(words.find(({word}) => word === "sleep").definition, healthy.definition);
    const saved = JSON.parse(localStorage.getItem("goodlang_vocabulary_local"));
    assert.equal(saved.sleep, undefined);
    assert.equal(saved[repaired.senseId].word, "oversleep");
    mergeVocabularyWords([bad]);
    assert.equal(getLocalVocabularyWords().filter(({word}) => word === "oversleep").length, 1);
    assert.equal(getLocalVocabularyWords().find(({word}) => word === "oversleep").attempts, 1);
});

test("legacy personal-name senses are hidden from the dictionary, sync and queue while common senses keep their history", () => {
    const personal = {word: "marina", senseId: "marina:name", definition: "a female given name corresponding to Марина",
        attempts: 1, mistakeCount: 1, usageHistory: [{id: "old-name", occurredAt: new Date(start).toISOString(), outcome: "incorrect"}]};
    localStorage.setItem("goodlang_vocabulary_local_version", "8");
    localStorage.setItem("goodlang_vocabulary_local", JSON.stringify({"marina:name": personal}));
    assert.deepEqual(getLocalVocabularyWords(), []);
    assert.deepEqual(getLocalVocabularyRecords(), []);
    assert.equal(chooseTranslationTargets({rulePool: ["PAST_SIMPLE"], knownWords: [personal], now: start}).focus, "grammar");
    assert.equal(canUseTranslationExercise({id: "old-name-task", focus: "word", target: {id: personal.senseId, word: "marina", meaning: personal.definition}},
        undefined, {now: start}), false);
    saveLocalVocabularyEvaluation({exerciseId: "new-name", words: [{word: "marina", meaning: personal.definition, isRealEnglishWord: true, correct: true}]});
    saveLocalVocabularyEvaluation({exerciseId: "harbour", words: [{word: "marina", senseId: "marina:harbour", meaning: "a harbour for yachts",
        isRealEnglishWord: true, correct: true, level: "B2"}], targeted: true});
    const [common] = getLocalVocabularyWords();
    assert.equal(common.definition, "a harbour for yachts");
    assert.equal(common.attempts, 1);
    assert.equal(getLocalVocabularyRecords().length, 1);
    assert.equal(JSON.parse(localStorage.getItem("goodlang_vocabulary_local"))["marina:name"].attempts, 1);
});

test("new lexical errors use their own level and never inherit B2 from a grammar or word exercise", () => {
    recordTranslationOutcome({id: "advanced-grammar", focus: "grammar", rule: "MIXED_CONDITIONALS", level: "B2", sentence: "Я запізнюся."},
        {meaning: "incorrect", grammar: "correct", otherWords: [
            {word: "be late", meaning: "arrive after the expected time", kind: "word_fit", level: "A1"},
            {word: "exit", meaning: "a way out", kind: "word_fit"},
        ]}, {now: start});
    const words = getLocalVocabularyWords();
    assert.equal(words.find(({word}) => word === "be late").level, "A1");
    assert.equal(words.find(({word}) => word === "exit").level, null);
    assert.ok(words.every(({status}) => status === "needsPractice"));
    recordTranslationOutcome({id: "advanced-word", focus: "word", level: "B2", sentence: "Я мав на увазі саме це.",
        target: {id: "mean:intend", word: "mean", meaning: "intend", level: "B2"}},
        {meaning: "correct", word: "correct", wordLevel: "B1"}, {now: start});
    assert.equal(getLocalVocabularyWords().find(({word}) => word === "mean").level, "B1");
});

test("old fallback levels can be corrected on a duplicate evaluation without adding an attempt", () => {
    const occurredAt = new Date(start).toISOString();
    localStorage.setItem("goodlang_vocabulary_local_version", "8");
    localStorage.setItem("goodlang_vocabulary_local", JSON.stringify({lie: {word: "lie", definition: "be in a flat position",
        level: "B2", levelSource: "evaluation", attempts: 1, mistakeCount: 1, lastPracticeAt: occurredAt,
        usageHistory: [{id: "old-lie", occurredAt, outcome: "incorrect", sentence: "Книжка лежить на столі."}]}}));
    assert.equal(getLocalVocabularyWords()[0].level, null);
    saveLocalVocabularyEvaluation({exerciseId: "old-lie", now: start + DAY,
        words: [{word: "lie", meaning: "be in a flat position", isRealEnglishWord: true, outcome: "incorrect", level: "A2"}]});
    const [corrected] = getLocalVocabularyWords();
    assert.equal(corrected.level, "A2");
    assert.equal(corrected.attempts, 1);
    assert.equal(corrected.previousMistakes, 1);
    assert.equal(corrected.lastPracticeAt, occurredAt);
    assert.equal(corrected.status, "needsPractice");
    mergeVocabularyWords([{word: "lie", definition: "be in a flat position", level: "B2", levelSource: "evaluation",
        updatedAt: new Date(start + 2 * DAY).toISOString()}]);
    assert.equal(getLocalVocabularyWords()[0].level, "A2");
});

test("an omitted provider level stays pending through both observed words and active target recording", () => {
    const unassessed = {word: "chair", meaning: "a seat for one person", translation: "стілець", ...vocabularyLevelMetadata(undefined)};
    recordTranslationOutcome({id: "chair-grammar", focus: "grammar", rule: "MIXED_CONDITIONALS", level: "B2", sentence: "Я купив стілець."},
        {meaning: "correct", grammar: "correct", usedWords: [unassessed]}, {now: start});
    assert.equal(getLocalVocabularyWords()[0].levelVersion, 0);
    recordTranslationOutcome({id: "chair-word", focus: "word", level: "B2", sentence: "Це мій стілець.",
        target: {id: "chair", word: "chair", meaning: unassessed.meaning, level: "B2"}},
        {meaning: "correct", word: "correct", usedWords: [unassessed]}, {now: start + 1000});
    assert.equal(getLocalVocabularyWords()[0].level, null);
    assert.equal(getLocalVocabularyWords()[0].levelVersion, 0);
});

test("sleep with oversleep meaning is repaired in the dictionary, learns from overslept and survives stale sync", () => {
    const old = {word: "sleep", senseId: "sleep:oversleep", definition: "oversleep; sleep longer than intended",
        translations: {"ru-RU": "спать"}, attempts: 1, mistakeCount: 1, lastPracticeAt: new Date(start).toISOString(),
        usageHistory: [{id: "old-sleep-error", occurredAt: new Date(start).toISOString(), outcome: "incorrect", targeted: false,
            sentence: "Я заснул.", assisted: false}]};
    mergeVocabularyWords([old], "ru-RU");
    const original = {id: old.senseId, word: old.word, meaning: old.definition};
    const fixed = {id: "oversleep:longer", word: "oversleep", meaning: "sleep longer than intended", translation: "проспать", level: "B1"};
    const repaired = correctLocalVocabularyTarget(original, fixed, {locale: "ru-RU", now: start + DAY});
    assert.equal(repaired.word, "oversleep");
    assert.equal(repaired.meaning, "проспать");
    assert.equal(repaired.attempts, 1);
    assert.equal(repaired.lastPracticeAt, old.lastPracticeAt);
    assert.equal(repaired.status, "needsPractice");
    const exercise = {id: "overslept-check", focus: "word", target: fixed, level: "B1", sentence: "Я проспал."};
    recordTranslationOutcome(exercise, {meaning: "correct", word: "correct"}, {locale: "ru-RU", now: start + DAY});
    mergeVocabularyWords([old], "ru-RU");
    assert.equal(getLocalVocabularyWords("ru-RU").length, 1);
    const result = getLocalVocabularyWords("ru-RU")[0];
    assert.equal(result.word, "oversleep");
    assert.equal(result.status, "learned");
    assert.equal(result.attempts, 2);
    assert.equal(result.mastery.dueAt, start + 15 * DAY);
    assert.equal(result.translations["ru-RU"], "проспать");
    assert.equal(canUseTranslationExercise({id: "old-cache", focus: "word", target: original}, undefined, {now: start + DAY}), false);
});

test("the reported previously accepted overslept observation merges into the corrected record without losing its evidence", () => {
    mergeVocabularyWords([{word: "sleep", definition: "oversleep; sleep longer than intended", attempts: 1, mistakeCount: 1}]);
    const oldTarget = {id: "sleep", word: "sleep", meaning: "oversleep; sleep longer than intended"};
    const exercise = {id: "reported-check", focus: "word", target: oldTarget, level: "B1", sentence: "Я проспал."};
    recordTranslationOutcome(exercise, {meaning: "correct", word: "untested", usedWords: [
        {word: "oversleep", meaning: "sleep longer than intended", translation: "проспать", level: "B1"},
    ]}, {locale: "ru-RU", now: start});
    const repaired = correctLocalVocabularyTarget(oldTarget, {word: "oversleep", meaning: "sleep longer than intended",
        translation: "проспать", level: "B1"}, {locale: "ru-RU", now: start + DAY});
    assert.equal(getLocalVocabularyWords().length, 1);
    assert.equal(repaired.status, "learned");
    assert.equal(repaired.attempts, 2);
    assert.equal(repaired.correctCount, 1);
    assert.equal(repaired.usageHistory.find((entry) => entry.id === exercise.id).outcome, "correct");
    assert.equal(repaired.mastery.dueAt, start + 14 * DAY);
});

test("the reported bread/buy sentence increments both words once and migrates the old buy counter", () => {
    localStorage.setItem("goodlang_vocabulary_local_version", "8");
    localStorage.setItem("goodlang_vocabulary_local", JSON.stringify({
        buy: {word: "buy", meaning: "купить", attempts: 2, correctCount: 2},
        bread: {word: "bread", meaning: "хлеб", attempts: 1, correctCount: 1},
    }));
    const exercise = {id: "bread-buy-answer", focus: "word", level: "A1", sentence: "Я хочу купить хлеб.",
        target: {id: "buy:get something by paying for it", word: "buy", meaning: "get something by paying for it", level: "A1"}};
    const result = {meaning: "correct", word: "correct", usedWords: [
        {word: "buy", meaning: "get something by paying for it", translation: "купить", level: "A1"},
        {word: "bread", meaning: "food made from flour and baked", translation: "хлеб", level: "A1"},
    ]};
    recordTranslationOutcome(exercise, result, {locale: "ru-RU", now: start});
    recordTranslationOutcome(exercise, result, {locale: "ru-RU", now: start + 1000});
    const words = getLocalVocabularyWords("ru-RU");
    assert.equal(words.filter((entry) => entry.word === "buy").length, 1);
    assert.equal(words.find((entry) => entry.word === "buy").attempts, 3);
    assert.equal(words.find((entry) => entry.word === "bread").attempts, 2);
    assert.equal(words.find((entry) => entry.word === "bread").mastery.successfulUses, 1);
    assert.equal(words.find((entry) => entry.word === "buy").mastery.successfulUses, 1);
});

test("the first confirmed correct use during a grammar exercise marks a word learned", () => {
    recordTranslationOutcome({id: "grammar-bread", focus: "grammar", rule: "PRESENT_SIMPLE",
        sentence: "Я купив хліб."}, {grammar: "correct", meaning: "correct", usedWords: [
        {word: "bread", meaning: "food made from flour", translation: "хліб", level: "A1"},
    ]}, {locale: "uk-UA", now: start});
    assert.equal(getLocalVocabularyWords()[0].word, "bread");
    assert.equal(getLocalVocabularyWords()[0].status, "learned");
    assert.equal(getLocalVocabularyWords()[0].attempts, 1);
    assert.equal(getLocalVocabularyWords()[0].mastery.dueAt, start + 14 * DAY);
});

test("rechecking an old answer fills missing incidental usage without counting buy twice", () => {
    localStorage.setItem("goodlang_vocabulary_local_version", "8");
    localStorage.setItem("goodlang_vocabulary_local", JSON.stringify({
        buy: {word: "buy", meaning: "купить", attempts: 2, correctCount: 2},
        "buy:купить": {word: "buy", senseId: "buy:купить", meaning: "купить", attempts: 1, correctCount: 1,
            usageHistory: [{id: "existing-answer", outcome: "correct", targeted: true, occurredAt: new Date(start).toISOString(), sentence: "Я хочу купить хлеб."}]},
        bread: {word: "bread", meaning: "хлеб", attempts: 1, correctCount: 1},
    }));
    recordTranslationOutcome({id: "existing-answer", focus: "word", target: {id: "buy:купить", word: "buy", meaning: "купить"},
        sentence: "Я хочу купить хлеб."}, {meaning: "correct", word: "correct", usedWords: [
        {word: "bread", meaning: "food made from flour and baked", translation: "хлеб", level: "A1"},
    ]}, {locale: "ru-RU", now: start + 1000});
    assert.equal(getLocalVocabularyWords().filter((entry) => entry.word === "buy").length, 1);
    assert.equal(getLocalVocabularyWords().find((entry) => entry.word === "buy").attempts, 3);
    assert.equal(getLocalVocabularyWords().find((entry) => entry.word === "bread").attempts, 2);
});

test("known record identities reconcile translation variants without creating another buy", () => {
    mergeVocabularyWords([{word: "buy", meaning: "купить", attempts: 2, correctCount: 2}]);
    const known = buildVocabularyContext("I want to buy some bread.", "Я хочу купить хлеб.", "buy", "ru-RU");
    assert.equal(known[0].recordId, "buy");
    recordTranslationOutcome({id: "variant", focus: "word", sentence: "Я хочу купить хлеб.",
        target: {id: "buy:pay", word: "buy", meaning: "get something by paying"}}, {
        word: "correct", usedWords: [{word: "buy", meaning: "acquire by paying", translation: "покупать", recordId: "buy"}],
    }, {locale: "ru-RU", now: start});
    assert.equal(getLocalVocabularyWords().length, 1);
    assert.equal(getLocalVocabularyWords()[0].attempts, 3);
});

test("translated sense definitions merge existing bag duplicates and retain their old attempts", () => {
    mergeVocabularyWords([{word: "bag", meaning: "сумка", attempts: 4},
        {word: "bag", senseId: "bag:container", definition: "a container for carrying things", meaning: "a container for carrying things", attempts: 1}]);
    assert.equal(getLocalVocabularyWords().length, 2);
    const merged = saveVocabularySenseTranslations({"bag:container": "сумка"}, "ru-RU");
    assert.equal(merged.length, 1);
    assert.equal(merged[0].attempts, 5);
    assert.equal(merged[0].meaning, "сумка");
    mergeVocabularyWords([{word: "bag", meaning: "сумка", attempts: 4}]);
    assert.equal(getLocalVocabularyWords().length, 1);
    assert.equal(getLocalVocabularyWords()[0].attempts, 5);
});

test("a confirmed equivalent sense merges alternate translations without guessing by word alone", () => {
    mergeVocabularyWords([{word: "bag", meaning: "сумка", attempts: 4},
        {word: "bag", senseId: "bag:container", meaning: "a container for carrying things", attempts: 1}]);
    const words = saveVocabularySenseTranslations({"bag:container": {translation: "пакет", recordId: "bag"}}, "ru-RU");
    assert.equal(words.length, 1);
    assert.equal(words[0].attempts, 5);
});

test("old article records disappear from vocabulary, counts, sync and cached exercises", () => {
    localStorage.setItem("goodlang_vocabulary_local_version", "8");
    const entries = ["a", "AN", "the", "i", "bag"].map((word) => [word, {word, attempts: 1, correctCount: 1}]);
    localStorage.setItem("goodlang_vocabulary_local", JSON.stringify(Object.fromEntries(entries)));
    assert.deepEqual(getLocalVocabularyWords().map(({word}) => word), ["i", "bag"]);
    assert.deepEqual(getLocalVocabularyRecords().map(({word}) => word), ["i", "bag"]);
    assert.equal(buildLocalVocabularySummary(getLocalVocabularyWords()).needsPractice.value, 0);
    assert.equal(canUseTranslationExercise({id: "cached-article", focus: "word", target: {word: "a"}}), false);
});

test("articles from new evaluations or remote data never enter the vocabulary", () => {
    saveLocalVocabularyEvaluation({words: ["a", "an", "the", "i", "bag"].map((word) => ({
        word, correct: true, isRealEnglishWord: true,
    }))});
    mergeVocabularyWords([{word: "the", meaning: "той", status: "learned"}]);
    assert.deepEqual(getLocalVocabularyWords().map(({word}) => word), ["i", "bag"]);
});

test("practice and the vocabulary page use the same per-sense status", () => {
    for (const [id, day] of [["first", 0], ["second", 1], ["third", 4]]) {
        recordTranslationOutcome(task(id), {word: "correct", grammar: "incorrect"}, {now: start + day * DAY});
        assert.equal(word().status, "learned");
        assert.equal(word().mastery.dueAt, start + 14 * DAY);
    }
    const other = {...target, id: "book:reading", meaning: "a work you read"};
    recordTranslationOutcome(task("other-sense", other), {word: "incorrect"}, {now: start + 5 * DAY});
    assert.equal(word().status, "learned");
    assert.equal(getLocalVocabularyWords().find((entry) => entry.senseId === other.id).status, "needsPractice");
});

test("assistance and valid synonyms stay neutral, and duplicate checks count only once", () => {
    recordTranslationOutcome(task("first"), {word: "correct"}, {now: start});
    recordTranslationOutcome(task("hinted"), {word: "correct"}, {now: start + DAY, wordHint: true});
    recordTranslationOutcome(task("revealed"), {word: "seen"}, {now: start + DAY, assisted: true});
    recordTranslationOutcome(task("synonym"), {word: "untested"}, {now: start + DAY});
    recordTranslationOutcome(task("first"), {word: "correct"}, {now: start + 4 * DAY});
    assert.equal(word().mastery.successfulUses, 1);
    assert.equal(word().status, "learned");
    assert.equal(word().attempts, 1);
    assert.equal(word().mastery.dueAt, start + 14 * DAY);
});

test("legacy counters are preserved without granting unsupported learned status", () => {
    localStorage.setItem("goodlang_vocabulary_local_version", "8");
    localStorage.setItem("goodlang_vocabulary_local", JSON.stringify({[target.id]: {
        ...target, senseId: target.id, attempts: 50, correctCount: 50, correctStreak: 50,
    }}));
    assert.equal(word().status, "inProgress");
    assert.equal(word().attempts, 50);
    assert.equal(word().correctCount, 50);
});

test("cached weak statuses are recalculated without clearing history and summaries count only real mistakes", () => {
    localStorage.setItem("goodlang_vocabulary_local_version", "8");
    localStorage.setItem("goodlang_vocabulary_local", JSON.stringify({
        bread: {word: "bread", attempts: 2, correctCount: 2, status: "needsPractice", displayStatus: "needsPractice",
            usageHistory: [{id: "bread-correct", outcome: "correct", targeted: true,
                occurredAt: new Date(start).toISOString(), sentence: "Я купив хліб."}]},
        bag: {word: "bag", attempts: 4, correctCount: 3, mistakeCount: 1},
    }));
    recordTranslationOutcome(task("uncertain"), {word: "uncertain"}, {now: start});
    recordTranslationOutcome(task("hinted-error"), {word: "incorrect"}, {now: start + DAY, wordHint: true});
    const words = getLocalVocabularyWords();
    const bread = words.find((entry) => entry.word === "bread");
    assert.equal(bread.status, "learned");
    assert.equal(bread.attempts, 2);
    assert.equal(bread.correctCount, 2);
    assert.equal(bread.usageHistory.length, 1);
    assert.equal(word().status, "inProgress");
    assert.deepEqual(words.filter((entry) => entry.status === "needsPractice").map((entry) => entry.word), ["bag"]);
    const summary = buildLocalVocabularySummary(words);
    assert.equal(summary.needsPractice.value, 1);
    assert.equal(summary.learnedWords.value, 1);
});

test("remote histories survive reloads and a stale device cannot erase newer failures", () => {
    learn();
    const learned = {...word(), updatedAt: new Date(start + 4 * DAY).toISOString()};
    localStorage.removeItem("goodlang_vocabulary_local");
    mergeVocabularyWords([learned]);
    assert.equal(word().status, "learned");
    recordTranslationOutcome(task("failure"), {word: "incorrect"}, {now: start + 5 * DAY});
    mergeVocabularyWords([learned]);
    assert.equal(word().status, "needsPractice");
    assert.equal(word().mastery.successfulUses, 0);
    assert.equal(word().usageHistory.length, 2);
});

test("an in-flight synchronization does not mark a newly recorded answer as synchronized", () => {
    recordVocabularyPracticeOutcome(task("first"), "correct", {now: start});
    const sent = getLocalVocabularyRecords();
    recordVocabularyPracticeOutcome(task("second"), "correct", {now: start + DAY});
    markLocalVocabularySynced(sent);
    assert.equal(getLocalVocabularyRecords()[0]._synced, false);
    markLocalVocabularySynced(getLocalVocabularyRecords());
    assert.equal(getLocalVocabularyRecords()[0]._synced, true);
});

test("the picker continues grammar until a learned word is due", () => {
    learn();
    const settings = {state: {nextFocus: "word", position: 0, recent: [], grammar: {}, vocabulary: {}},
        rulePool: ["PAST_SIMPLE"], level: "A2", random: () => 0};
    const early = chooseTranslationTargets({...settings, now: start + 14 * DAY - 1});
    assert.equal(early.focus, "grammar");
    assert.equal(early.target, null);
    assert.equal(word().status, "learned");
    const due = chooseTranslationTargets({...settings, now: start + 14 * DAY});
    assert.equal(due.target.id, target.id);
    assert.equal(word().status, "learned");
});

test("cached vocabulary keeps its attempts while old learning intervals are replaced by the final review", () => {
    localStorage.setItem("goodlang_vocabulary_local_version", "8");
    const usageHistory = [0, 1, 4, 25].map((day, index) => ({id: `old-${index}`, outcome: "correct", targeted: true,
        occurredAt: new Date(start + day * DAY).toISOString(), sentence: `Старе речення ${index}`}));
    localStorage.setItem("goodlang_vocabulary_local", JSON.stringify({[target.id]: {
        ...target, senseId: target.id, attempts: 4, correctCount: 4, status: "needsPractice",
        mastery: {version: 2, dueAt: start + 55 * DAY}, usageHistory,
    }}));
    const restored = word();
    assert.equal(restored.status, "learned");
    assert.equal(restored.mastery.version, 3);
    assert.equal(restored.mastery.dueAt, null);
    assert.equal(restored.mastery.reviewedAt, start + 25 * DAY);
    assert.equal(restored.attempts, 4);
    assert.equal(restored.correctCount, 4);
    assert.equal(restored.usageHistory.length, 4);
    const selected = chooseTranslationTargets({state: {nextFocus: "word", position: 0, recent: [], grammar: {}, vocabulary: {}},
        rulePool: ["PAST_SIMPLE"], now: start + 365 * DAY});
    assert.equal(selected.focus, "grammar");
});
