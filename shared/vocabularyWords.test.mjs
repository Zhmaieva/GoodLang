import assert from "node:assert/strict";
import {test} from "node:test";
import {isVocabularyExcluded, isVocabularyPersonalName} from "./vocabularyWords.mjs";

test("personal names are excluded by their sense or explicit classification, not their spelling", () => {
    assert.equal(isVocabularyExcluded({word: "marina", meaning: "a female given name corresponding to Марина"}), true);
    assert.equal(isVocabularyPersonalName({word: "smith", isPersonalName: true}), true);
    assert.equal(isVocabularyExcluded({word: "marina", meaning: "a harbour for yachts"}), false);
    assert.equal(isVocabularyExcluded({word: "rose", meaning: "a flower"}), false);
    assert.equal(isVocabularyExcluded({word: "will", meaning: "determination to do something"}), false);
    assert.equal(isVocabularyExcluded({word: "name", meaning: "a word by which a person is known"}), false);
    assert.equal(isVocabularyExcluded({word: "given name", meaning: "a personal name given at birth"}), false);
    assert.equal(isVocabularyExcluded({word: "I", meaning: "the person speaking"}), false);
    assert.equal(isVocabularyExcluded({word: "a", meaning: "indefinite article"}), true);
});
