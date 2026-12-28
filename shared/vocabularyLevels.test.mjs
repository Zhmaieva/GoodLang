import assert from "node:assert/strict";
import {test} from "node:test";
import {getVocabularyLevelMetadata, hasVocabularyLevelAssessment, normalizeVocabularyLevel, vocabularyLevelMetadata} from "./vocabularyLevels.mjs";
import {mergeVocabularyRecords} from "./vocabularyRecords.mjs";

test("only lexical CEFR assessments are trusted, and missing levels have no default", () => {
    assert.equal(normalizeVocabularyLevel(" a1 "), "A1");
    for (const value of [undefined, "", "Advanced", "B3", 2]) {
        assert.equal(normalizeVocabularyLevel(value), null);
        assert.equal(hasVocabularyLevelAssessment(vocabularyLevelMetadata(value)), false);
    }
    assert.equal(hasVocabularyLevelAssessment(vocabularyLevelMetadata("A1")), true);
    assert.equal(hasVocabularyLevelAssessment(vocabularyLevelMetadata(null)), false);
    assert.equal(vocabularyLevelMetadata(null).level, null);
    assert.equal(getVocabularyLevelMetadata({level: "B2", levelSource: "evaluation"}).level, null);
});

test("a lexical level survives newer legacy lesson-level data without losing history or counters", () => {
    const legacy = {word: "be late", meaning: "arrive after the expected time", level: "B2", levelSource: "evaluation",
        attempts: 3, mistakeCount: 1, updatedAt: "2026-11-29T12:00:00.000Z"};
    const reassessed = {...legacy, ...vocabularyLevelMetadata("A1"), updatedAt: "2026-11-28T12:00:00.000Z"};
    const [old] = mergeVocabularyRecords([legacy]);
    assert.equal(old.level, null);
    assert.equal(old.attempts, 3);
    for (const records of [[legacy, reassessed], [reassessed, legacy]]) {
        const [merged] = mergeVocabularyRecords(records);
        assert.equal(merged.level, "A1");
        assert.equal(merged.levelSource, "lexical");
        assert.equal(merged.attempts, 3);
        assert.equal(merged.mistakeCount, 1);
    }
});

test("levels stay attached to individual senses, including an explicitly unclassified sense", () => {
    const records = mergeVocabularyRecords([
        {word: "mean", senseId: "mean:express", definition: "express or signify", ...vocabularyLevelMetadata("A2")},
        {word: "mean", senseId: "mean:intend", definition: "intend", ...vocabularyLevelMetadata("B1")},
        {word: "marina", definition: "a female given name", ...vocabularyLevelMetadata(null)},
    ]);
    assert.equal(records.find(({senseId}) => senseId === "mean:express").level, "A2");
    assert.equal(records.find(({senseId}) => senseId === "mean:intend").level, "B1");
    assert.equal(records.find(({word}) => word === "marina").level, null);
    assert.equal(hasVocabularyLevelAssessment(records.find(({word}) => word === "marina")), false);
});

test('early is repaired to A1 without losing vocabulary history or counters', () => {
    for (const level of [null, undefined, 'C1']) {
        const [word] = mergeVocabularyRecords([{word:'early', definition:'задосвіта/рано', level, levelSource:'lexical', levelVersion:1, attempts:4,mistakeCount:2}]);
        assert.equal(word.level,'A1');assert.equal(word.attempts,4);assert.equal(word.mistakeCount,2);
    }
});
