import assert from "node:assert/strict";
import test from "node:test";
import {mergeVocabularyRecords} from "./vocabularyRecords.mjs";

const usage = {id: "answer-one", outcome: "correct", targeted: true, assisted: false,
    occurredAt: "2026-11-24T16:41:30.000Z", sentence: "Я хочу купить хлеб."};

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
