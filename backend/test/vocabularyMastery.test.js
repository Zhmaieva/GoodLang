import assert from "node:assert/strict";
import {after, mock, test} from "node:test";
import {MongoClient} from "mongodb";
import {vocabularyLevelMetadata} from "../../shared/vocabularyLevels.mjs";

const oldKey = process.env.OPENAI_API_KEY;
process.env.OPENAI_API_KEY = "unit-test-key";
const {toVocabularyItem, upsertLocalVocabularyRecords, getVocabularyForUser, buildVocabularySummary} = await import("../database/repositories/vocabularyRepository.js");
after(() => {
    mock.restoreAll();
    if (oldKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = oldKey;
});

const DAY = 86400000;
const start = Date.UTC(2026, 10, 1);
const attempt = (id, day, outcome = "correct") => ({id, outcome, targeted: true, assisted: false,
    occurredAt: new Date(start + day * DAY).toISOString(), sentence: `Sentence ${id}`});
const successes = [attempt("first", 0)];

// Exercise the repository's writes and reads without connecting to a user's database.
const documents = new Map();
const key = ({userId, word, senseId}) => `${userId}:${senseId || word}`;
const collection = {
    initializeUnorderedBulkOp() {
        const pending = [];
        return {
            find(filter) {
                return {upsert() {return this;}, updateOne(update) {pending.push({filter, update});}};
            },
            async execute() {
                for (const {filter, update} of pending) {
                    const id = key(filter);
                    const doc = documents.get(id) || {...filter, ...update.$setOnInsert};
                    Object.assign(doc, update.$set);
                    for (const [field, value] of Object.entries(update.$max || {})) {
                        if (doc[field] === undefined || value > doc[field]) doc[field] = value;
                    }
                    for (const [field, value] of Object.entries(update.$addToSet || {})) {
                        const values = value.$each || [value];
                        const previous = new Map((doc[field] || []).map((entry) => [JSON.stringify(entry), entry]));
                        for (const entry of values) previous.set(JSON.stringify(entry), entry);
                        doc[field] = [...previous.values()];
                    }
                    documents.set(id, doc);
                }
            },
        };
    },
    find({userId}) {
        return {sort() {return this;}, async toArray() {
            return [...documents.values()].filter((doc) => doc.userId === userId);
        }};
    },
};
mock.method(MongoClient.prototype, "connect", async function () {return this;});
mock.method(MongoClient.prototype, "db", () => ({collection: () => collection}));

test("sync combines related lie contexts while keeping telling an untruth separate", async () => {
    const userId = "related-lie-contexts";
    const original = {word: "lie", senseId: "lie:position", definition: "to be in a flat position or to be located somewhere",
        attempts: 1, mistakeCount: 1, usageHistory: [attempt("lie-error", 0, "incorrect")]};
    await upsertLocalVocabularyRecords(userId, [original], new Date(start));
    await upsertLocalVocabularyRecords(userId, [
        {word: "lie", senseId: "lie:rest", definition: "rest in a horizontal position", attempts: 1, correctCount: 1,
            usageHistory: [attempt("lie-bed-success", 1)]},
        {word: "lie", senseId: "lie:untruth", definition: "say something untrue", attempts: 1, correctCount: 1,
            usageHistory: [attempt("lied-success", 1)]},
    ], new Date(start + DAY));
    await upsertLocalVocabularyRecords(userId, [original], new Date(start + 2 * DAY));
    const words = await getVocabularyForUser(userId);
    assert.equal(words.length, 2);
    const physical = words.find((word) => word.senseId === "lie:position" || word.identityAliases?.includes("lie:position"));
    assert.equal(physical.status, "learned");
    assert.equal(physical.attempts, 2);
    assert.equal(physical.previousMistakes, 1);
    assert.equal(physical.usageHistory.length, 2);
    assert.equal(words.find((word) => word !== physical).senseId, "lie:untruth");
});

test("API reads and synchronization exclude personal-name senses without excluding the same common noun", async () => {
    const userId = "personal-name-filter-account";
    const name = {userId, word: "marina", senseId: "marina:name", definition: "a female given name corresponding to Марина", captureVersion: 5};
    documents.set(key(name), name);
    await upsertLocalVocabularyRecords(userId, [
        {word: "rose", definition: "a female given name", attempts: 3, mistakeCount: 3},
        {word: "marina", senseId: "marina:harbour", definition: "a harbour for yachts", attempts: 1, mistakeCount: 1},
    ]);
    const words = await getVocabularyForUser(userId);
    assert.equal(words.length, 1);
    assert.equal(words[0].definition, "a harbour for yachts");
    assert.equal(buildVocabularySummary(words).needsPractice.value, 1);
    assert.equal(documents.has(key(name)), true);
    assert.equal([...documents.values()].some((doc) => doc.userId === userId && doc.word === "rose"), false);
});

test("reassessed lexical levels survive storage and stale lesson-level uploads without altering practice", async () => {
    const userId = "lexical-level-account";
    const old = {word: "be late", senseId: "late:arrive", definition: "arrive after the expected time",
        level: "B2", levelSource: "evaluation", attempts: 1, mistakeCount: 1, usageHistory: [attempt("late-error", 0, "incorrect")]};
    await upsertLocalVocabularyRecords(userId, [old], new Date(start));
    assert.equal((await getVocabularyForUser(userId))[0].level, null);
    await upsertLocalVocabularyRecords(userId, [{...old, ...vocabularyLevelMetadata("A1")}], new Date(start + DAY));
    await upsertLocalVocabularyRecords(userId, [old], new Date(start + 2 * DAY));
    const [restored] = await getVocabularyForUser(userId);
    assert.equal(restored.level, "A1");
    assert.equal(restored.levelSource, "lexical");
    assert.equal(restored.attempts, 1);
    assert.equal(restored.previousMistakes, 1);
    assert.equal(restored.status, "needsPractice");
    assert.equal(new Date(restored.lastPracticeAt).getTime(), start);
});

test("a corrected headword remains canonical across sync while preserving the old record's history and counts", async () => {
    const userId = "target-correction-account";
    const old = {word: "sleep", definition: "oversleep; sleep longer than intended", attempts: 1, mistakeCount: 1,
        translations: {"ru-RU": "спать"}, usageHistory: [attempt("sleep-error", 0, "incorrect")]};
    documents.set(key({...old, userId}), {...old, userId, captureVersion: 5});
    const corrected = (await getVocabularyForUser(userId))[0];
    assert.equal(corrected.word, "oversleep");
    assert.equal(corrected.attempts, 1);
    await upsertLocalVocabularyRecords(userId, [corrected], new Date(start + DAY));
    await upsertLocalVocabularyRecords(userId, [old], new Date(start + 2 * DAY));
    const words = await getVocabularyForUser(userId);
    assert.equal(words.length, 1);
    assert.equal(words[0].word, "oversleep");
    assert.equal(words[0].status, "needsPractice");
    assert.equal(words[0].attempts, 1);
    assert.equal(words[0].translations["ru-RU"], "проспать");
    assert.equal(words[0].targetCorrections[0].word, "sleep");
});

test("backend learns from one confirmed correct use rather than unverified old streaks or aggregate accuracy", () => {
    assert.equal(toVocabularyItem({word: "book", attempts: 50, correctCount: 50, correctStreak: 50}).status, "inProgress");
    const learned = toVocabularyItem({word: "book", usageHistory: successes});
    assert.equal(learned.status, "learned");
    assert.equal(learned.mastery.dueAt, start + 14 * DAY);
});

test("API statuses and summary distinguish learning words from confirmed mistakes, including legacy records", async () => {
    const userId = "mistake-status-account";
    await upsertLocalVocabularyRecords(userId, [
        {word: "bread", attempts: 1, correctCount: 1, status: "needsPractice", displayStatus: "needsPractice",
            usageHistory: [attempt("bread-correct", 0)]},
        {word: "bag", attempts: 4, correctCount: 3, previousMistakes: 1},
        {word: "water", usageHistory: [attempt("water-error", 0, "incorrect")]},
        {word: "phone", usageHistory: [{...attempt("hinted-error", 0, "incorrect"), assisted: true}]},
        {word: "book", usageHistory: successes},
    ]);
    const words = await getVocabularyForUser(userId);
    assert.equal(words.find((word) => word.word === "bread").status, "learned");
    assert.equal(words.find((word) => word.word === "phone").displayStatus, "inProgress");
    assert.deepEqual(words.filter((word) => word.status === "needsPractice").map((word) => word.word), ["bag", "water"]);
    assert.equal(toVocabularyItem({word: "bag", mistakeCount: 1}).status, "needsPractice");
    assert.equal(toVocabularyItem({word: "bag", lastMistakeAt: new Date(start)}).status, "needsPractice");
    const summary = buildVocabularySummary(words);
    assert.equal(summary.needsPractice.value, 2);
    assert.equal(summary.learnedWords.value, 2);
});

test("stored articles are excluded from API results, summaries and incoming synchronization", async () => {
    const userId = "article-test-account";
    for (const word of ["a", "AN", "the", "i", "bag"]) {
        documents.set(key({userId, word}), {userId, word, attempts: 1, captureVersion: 5});
    }
    await upsertLocalVocabularyRecords(userId, [{word: "a", attempts: 50}]);
    assert.equal(documents.get(key({userId, word: "a"})).attempts, 1);
    assert.deepEqual((await getVocabularyForUser(userId)).map(({word}) => word), ["i", "bag"]);
    assert.equal(buildVocabularySummary([{word: "a", status: "learned"}, {word: "bag", status: "learned"}]).learnedWords.value, 1);
});

test("sync merges device histories without losing newer mistakes or mixing word senses", async () => {
    const base = {word: "book", senseId: "book:reserve", meaning: "reserve", level: "A2"};
    await upsertLocalVocabularyRecords("test-account", [{...base, usageHistory: successes}], new Date(start + 4 * DAY));
    assert.equal((await getVocabularyForUser("test-account"))[0].status, "learned");
    await upsertLocalVocabularyRecords("test-account", [{...base, usageHistory: [attempt("error", 5, "incorrect")]}], new Date(start + 5 * DAY));
    await upsertLocalVocabularyRecords("test-account", [{...base, usageHistory: successes}], new Date(start + 6 * DAY));
    await upsertLocalVocabularyRecords("test-account", [{...base, senseId: "book:reading", meaning: "a work you read", usageHistory: successes}]);
    const words = await getVocabularyForUser("test-account");
    const reserve = words.find((word) => word.senseId === base.senseId);
    assert.equal(reserve.status, "needsPractice");
    assert.equal(reserve.usageHistory.length, 2);
    assert.equal(reserve.mastery.dueAt, start + 5 * DAY);
    assert.equal(words.find((word) => word.senseId === "book:reading").status, "learned");
});

test("legacy and sense statistics remain merged across repeated synchronization", async () => {
    const userId = "legacy-duplicate-account";
    documents.set(key({userId, word: "buy"}), {userId, word: "buy", meaning: "купить", attempts: 2, correctCount: 2, captureVersion: 5});
    await upsertLocalVocabularyRecords(userId, [{word: "buy", senseId: "buy:купить", meaning: "купить", attempts: 1, correctCount: 1,
        usageHistory: [attempt("purchase", 0)]}]);
    let words = await getVocabularyForUser(userId);
    assert.equal(words.length, 1);
    assert.equal(words[0].attempts, 3);
    await upsertLocalVocabularyRecords(userId, words);
    words = await getVocabularyForUser(userId);
    assert.equal(words.length, 1);
    assert.equal(words[0].attempts, 3);
});

test("server synchronization preserves a completed final review and restarts only for a new error", async () => {
    const userId = "single-review-account";
    const base = {word: "buy", senseId: "buy:purchase", meaning: "purchase", level: "A1"};
    const firstHistory = [attempt("initial-error", 0, "incorrect"), attempt("corrected", 1)];
    await upsertLocalVocabularyRecords(userId, [{...base, usageHistory: firstHistory}]);
    let [word] = await getVocabularyForUser(userId);
    assert.equal(word.status, "learned");
    assert.equal(word.mastery.dueAt, start + 15 * DAY);
    await upsertLocalVocabularyRecords(userId, [{...base, usageHistory: [attempt("final-review", 15)]}]);
    await upsertLocalVocabularyRecords(userId, [{...base, usageHistory: firstHistory}]);
    [word] = await getVocabularyForUser(userId);
    assert.equal(word.status, "learned");
    assert.equal(word.mastery.reviewedAt, start + 15 * DAY);
    assert.equal(word.mastery.dueAt, null);
    assert.equal(word.attempts, 3);
    await upsertLocalVocabularyRecords(userId, [word]);
    const completed = {...word};
    await upsertLocalVocabularyRecords(userId, [{...base, usageHistory: [attempt("new-error", 20, "incorrect")]}]);
    await upsertLocalVocabularyRecords(userId, [completed]);
    [word] = await getVocabularyForUser(userId);
    assert.equal(word.status, "needsPractice");
    assert.equal(word.mastery.reviewedAt, null);
    assert.equal(word.mastery.dueAt, start + 20 * DAY);
    await upsertLocalVocabularyRecords(userId, [{...base, usageHistory: [attempt("new-correction", 21)]}]);
    [word] = await getVocabularyForUser(userId);
    assert.equal(word.status, "learned");
    assert.equal(word.mastery.dueAt, start + 35 * DAY);
});
