import assert from "node:assert/strict";
import {beforeEach, test} from "node:test";
import {buildLocalVocabularySummary, getLocalVocabularyWords, saveLocalVocabularyEvaluation} from "../src/services/vocabularyService.js";
import {vocabularyLevelMetadata} from "../../../shared/vocabularyLevels.mjs";

const words = ["bread", "chair", "table", "window", "garden", "street", "house", "river", "mountain", "forest",
    "ocean", "island", "bridge", "station", "village", "valley", "desert", "field", "lake", "beach"];
const start = Date.UTC(2026, 11, 14);
let id;
beforeEach(() => {
    const values = new Map();
    globalThis.localStorage = {getItem: (key) => values.get(key) ?? null,
        setItem: (key, value) => values.set(key, String(value)), removeItem: (key) => values.delete(key)};
    globalThis.window = {localStorage};
    id = 0;
});
function check(word, level, outcome, assisted = false) {
    id += 1;
    saveLocalVocabularyEvaluation({exerciseId: `level-check-${id}`, sentence: `Sentence ${id}.`,
        now: start + id * 1000, assisted, targeted: true,
        words: [{word, level, outcome, isRealEnglishWord: true}]});
}
const summary = () => buildLocalVocabularySummary(getLocalVocabularyWords()).vocabularyLevel;
function band(level, correct = 5, count = 10, assisted = false) {
    words.slice(0, count).forEach((word, i) => check(word, level, i < correct ? "correct" : "incorrect", assisted));
}

test("no vocabulary evidence remains Still assessing rather than assigning Beginner", () => {
    assert.equal(summary().value, "Still assessing");
});
test("one advanced word cannot establish a level regardless of repeated successful checks", () => {
    for (let i = 0; i < 30; i++) check("bread", "C1", "correct");
    assert.equal(summary().value, "Still assessing");
});
test("ten distinct checked words and five correct establish the level at the boundary", () => {
    band("C1", 4, 9);
    assert.equal(summary().value, "Still assessing");
    check(words[9], "C1", "incorrect");
    assert.equal(summary().value, "Still assessing");
    check(words[4], "C1", "correct");
    assert.equal(summary().value, "Advanced");
    assert.equal(summary().progress, 50);
});
for (const [level, expected] of [["A1", "Beginner"], ["A2", "Beginner"], ["B1", "Intermediate"],
    ["B2", "Intermediate"], ["C1", "Advanced"], ["C2", "Advanced"]]) {
    test(`${level} uses the same group as the catalogue filter (${expected})`, () => {
        band(level);
        assert.equal(summary().value, expected);
    });
}
test("larger samples still require at least half the different words to be correct", () => {
    band("C1", 5, 20);
    assert.equal(summary().value, "Still assessing");
    words.slice(5, 10).forEach((word) => check(word, "C1", "correct"));
    assert.equal(summary().value, "Advanced");
});
test("hinted checks contribute exactly like checks without a hint", () => {
    band("C1", 5, 10, true);
    assert.equal(summary().value, "Advanced");
    assert.equal(summary().progress, 50);
});
test("the latest decisive check counts once and later neutral observations do not replace it", () => {
    band("B2");
    check(words[0], "B2", "seen", true);
    check(words[1], "B2", "uncertain");
    assert.equal(summary().value, "Intermediate");
    check(words[0], "B2", "incorrect", true);
    assert.equal(summary().value, "Still assessing");
    check(words[5], "B2", "correct", true);
    assert.equal(summary().value, "Intermediate");
});
test("revealing examples and uncertain checks cannot satisfy the minimum number of checked words", () => {
    words.forEach((word, i) => check(word, "C1", i % 2 ? "uncertain" : "seen", true));
    assert.equal(summary().value, "Still assessing");
});
test("a supported lower level stays visible while higher groups lack enough different words", () => {
    band("B2");
    check("ocean", "C1", "correct");
    assert.equal(summary().value, "Intermediate");
    words.slice(10).forEach((word, i) => check(word, "C1", i < 5 ? "correct" : "incorrect"));
    assert.equal(summary().value, "Advanced");
});
test("unknown or legacy exercise-derived lexical levels do not establish Advanced", () => {
    localStorage.setItem("goodlang_vocabulary_local_version", "8");
    localStorage.setItem("goodlang_vocabulary_local", JSON.stringify(Object.fromEntries(words.map((word, i) =>
        [word, {word, attempts: 1, correctCount: 1, level: "C1", levelSource: "evaluation",
            ...(i % 2 ? vocabularyLevelMetadata(null) : {})}]))));
    assert.equal(summary().value, "Still assessing");
});
test("multiple senses of one headword do not count as ten different words", () => {
    localStorage.setItem("goodlang_vocabulary_local_version", "8");
    localStorage.setItem("goodlang_vocabulary_local", JSON.stringify(Object.fromEntries(words.slice(0, 10).map((_, i) =>
        [`bank:${i}`, {word: "bank", senseId: `bank:${i}`, definition: `Separate meaning ${i}`, ...vocabularyLevelMetadata("C1"),
            usageHistory: [{id: `sense-${i}`, outcome: "correct", assisted: i % 2 === 0, occurredAt: new Date(start + i * 1000).toISOString()}]}]))));
    assert.equal(summary().value, "Still assessing");
});
