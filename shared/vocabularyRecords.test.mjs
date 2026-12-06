import assert from "node:assert/strict";
import test from "node:test";
import {correctVocabularyRecord, findVocabularyRecord, mergeVocabularyRecords} from "./vocabularyRecords.mjs";
import {getVocabularyMastery} from "./vocabularyMastery.mjs";

const usage = {id: "answer-one", outcome: "correct", targeted: true, assisted: false,
    occurredAt: "2026-11-24T16:41:30.000Z", sentence: "Я хочу купить хлеб."};

test("a person's new lie/rest context learns the old object-position record without merging lie/untruth", () => {
    const old = {word: "lie", senseId: "lie:position", definition: "to be in a flat position or to be located somewhere",
        attempts: 1, mistakeCount: 1, usageHistory: [{...usage, id: "old-position-error", outcome: "incorrect"}]};
    const rest = {word: "lie", senseId: "lie:rest", definition: "rest in a horizontal position", attempts: 1, correctCount: 1,
        usageHistory: [{...usage, id: "rest-success", occurredAt: "2026-11-25T16:41:30.000Z", sentence: "Я весь день пролежала в ліжку."}]};
    const untruth = {word: "lie", senseId: "lie:untruth", definition: "say something that is not true", attempts: 1};
    const merged = mergeVocabularyRecords([old, rest, untruth]);
    assert.equal(merged.length, 2);
    const learned = findVocabularyRecord(merged, {word: "lie", senseId: old.senseId, definition: old.definition});
    assert.equal(learned.attempts, 2);
    assert.equal(learned.mistakeCount, 1);
    assert.equal(learned.usageHistory.length, 2);
    assert.equal(getVocabularyMastery(learned).status, "learned");
    assert.notEqual(findVocabularyRecord(merged, {word: "lie", definition: untruth.definition}), learned);
    assert.deepEqual(mergeVocabularyRecords([...merged, old, rest]), merged);
});

test("a misleading record ID cannot bind an untruth observation to physical lie", () => {
    const old = {word: "lie", senseId: "lie:position", definition: "be in a flat position"};
    assert.equal(findVocabularyRecord([old], {word: "lie", senseId: old.senseId, definition: "say something untrue"}), null);
});

test("the legacy sleep sense repairs itself on merge without requiring an AI correction", () => {
    const old = {word: "sleep", definition: "oversleep; sleep longer than intended", attempts: 1,
        mistakeCount: 1, translations: {"uk-UA": "спати"}, updatedAt: usage.occurredAt,
        usageHistory: [{...usage, outcome: "incorrect"}]};
    const [repaired] = mergeVocabularyRecords([old]);
    assert.equal(repaired.word, "oversleep");
    assert.equal(repaired.definition, "sleep longer than intended");
    assert.equal(repaired.translations["uk-UA"], "проспати");
    assert.ok(repaired.identityAliases.includes("sleep:oversleep; sleep longer than intended"));
    assert.equal(repaired.attempts, 1);
    assert.equal(repaired.mistakeCount, 1);
    assert.equal(repaired.updatedAt, old.updatedAt);
    assert.deepEqual(repaired.usageHistory.map(({id, outcome}) => ({id, outcome})), [{id: usage.id, outcome: "incorrect"}]);
    assert.equal(getVocabularyMastery(repaired).status, "needsPractice");
    assert.deepEqual(mergeVocabularyRecords([repaired, old, repaired]), [repaired]);
    assert.equal(old.word, "sleep");
});

test("correcting sleep/oversleep preserves history and counts, and stale sleep records cannot reappear", () => {
    const old = {word: "sleep", definition: "oversleep; sleep longer than intended", attempts: 4, correctCount: 2,
        mistakeCount: 2, translations: {"ru-RU": "спать"}, usageHistory: [{...usage, correct: false, outcome: "incorrect"}]};
    const corrected = correctVocabularyRecord(old, {word: "oversleep", meaning: "sleep longer than intended",
        translation: "проспать", level: "B1"}, {locale: "ru-RU"});
    assert.equal(corrected.word, "oversleep");
    assert.equal(corrected.attempts, 4);
    assert.equal(corrected.usageHistory[0].outcome, "incorrect");
    const records = mergeVocabularyRecords([old, corrected, old, corrected]);
    assert.equal(records.length, 1);
    assert.equal(records[0].word, "oversleep");
    assert.equal(records[0].attempts, 4);
    assert.equal(records[0].correctCount, 2);
    assert.equal(records[0].mistakeCount, 2);
    assert.equal(records[0].translations["ru-RU"], "проспать");
    assert.equal(getVocabularyMastery(records[0]).status, "needsPractice");
});

test("a correction does not absorb the ordinary sleep sense or unrelated words", () => {
    const old = {word: "sleep", senseId: "sleep:oversleep", definition: "oversleep; sleep longer than intended", mistakeCount: 1};
    const corrected = correctVocabularyRecord(old, {word: "oversleep", meaning: "sleep longer than intended"});
    const healthy = {word: "sleep", senseId: "sleep:rest", definition: "rest with your eyes closed", attempts: 3, correctCount: 3};
    const merged = mergeVocabularyRecords([old, healthy, corrected]);
    assert.equal(merged.length, 2);
    assert.equal(merged.find((record) => record.word === "sleep").senseId, "sleep:rest");
    assert.equal(merged.find((record) => record.word === "sleep").attempts, 3);
    assert.equal(correctVocabularyRecord(old, {word: "a", meaning: "an article"}), null);
});

test("a confirmed oversleep observation survives merging an old untested sleep result from the same exercise", () => {
    const old = {word: "sleep", definition: "oversleep", attempts: 1, mistakeCount: 1,
        usageHistory: [{...usage, outcome: "untested"}]};
    const corrected = correctVocabularyRecord(old, {word: "oversleep", meaning: "sleep longer than intended", translation: "проспать"}, {locale: "ru-RU"});
    const observed = {word: "oversleep", definition: "sleep longer than intended", translations: {"ru-RU": "проспать"},
        attempts: 1, correctCount: 1, usageHistory: [usage]};
    const merged = mergeVocabularyRecords([corrected, observed, old]);
    assert.equal(merged.length, 1);
    assert.equal(merged[0].attempts, 2);
    assert.equal(merged[0].usageHistory[0].outcome, "correct");
    assert.equal(getVocabularyMastery(merged[0]).status, "learned");
});

test("legacy buy with two attempts and its new sense with one attempt become one record with three", () => {
    const old = {word: "buy", meaning: "купить", attempts: 2, correctCount: 2};
    const sense = {word: "buy", senseId: "buy:купить", meaning: "купить", attempts: 1, correctCount: 1, usageHistory: [usage]};
    const [merged] = mergeVocabularyRecords([old, sense]);
    assert.equal(mergeVocabularyRecords([old, sense]).length, 1);
    assert.equal(merged.attempts, 3);
    assert.equal(merged.correctCount, 3);
    assert.equal(merged.usageHistory.length, 1);
    assert.equal(mergeVocabularyRecords([merged, old, sense, merged])[0].attempts, 3);
});

test("context translations reconcile old localized entries without merging distinct meanings", () => {
    const records = [
        {word: "book", meaning: "книга", attempts: 2},
        {word: "book", senseId: "book:read", definition: "a work you read", translations: {"ru-RU": "книга"}, attempts: 1},
        {word: "book", senseId: "book:reserve", definition: "reserve a place", translations: {"ru-RU": "забронировать"}, attempts: 1},
    ];
    const merged = mergeVocabularyRecords(records);
    assert.equal(merged.length, 2);
    assert.equal(merged.find((entry) => entry.senseId === "book:read").attempts, 3);
    assert.equal(merged.find((entry) => entry.senseId === "book:reserve").attempts, 1);
});

test("replicas of the same legacy record do not double its old counts", () => {
    const old = {word: "bread", meaning: "хлеб", attempts: 1, correctCount: 1};
    assert.equal(mergeVocabularyRecords([old, old])[0].attempts, 1);
});
