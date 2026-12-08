import assert from "node:assert/strict";
import {test} from "node:test";
import {containsVocabularyWord, isCompatibleVocabularyUse, vocabularyUsageFamily,
    sameVocabularyUsageFamily, differentVocabularyUsageFamilies, vocabularyDictionaryCandidates} from "./vocabularyUsage.mjs";

const position = {word: "lie", meaning: "to be in a flat position or to be located somewhere"};
const rest = {word: "lie", meaning: "rest in a horizontal position"};
const untruth = {word: "lie", meaning: "say something that is not true"};

test("dictionary lookup candidates preserve compounds and irregular headwords without proving word use", () => {
    const candidates = vocabularyDictionaryCandidates("I overslept. She was calling and booked a table.");
    for (const word of ["i", "oversleep", "be", "call", "book"]) assert.ok(candidates.includes(word));
    assert.equal(vocabularyDictionaryCandidates("I overslept.").includes("sleep"), false);
});

test("related physical lie uses share a family while telling an untruth stays separate", () => {
    assert.equal(vocabularyUsageFamily(position), "lie:position");
    assert.equal(sameVocabularyUsageFamily(position, rest), true);
    assert.equal(sameVocabularyUsageFamily(position, {word: "lie", meaning: "remain in bed"}), true);
    assert.equal(differentVocabularyUsageFamilies(position, untruth), true);
    assert.equal(vocabularyUsageFamily({word: "lie", meaning: "be in a flat position or tell an untruth"}), null);
    assert.equal(vocabularyUsageFamily({word: "book", meaning: "reserve a place"}), null);
});

test("proof accepts lie's physical inflections without accepting the unrelated lied form", () => {
    for (const fragment of ["lie", "lies", "lying", "lay", "lain"]) assert.equal(isCompatibleVocabularyUse(position, fragment), true);
    assert.equal(isCompatibleVocabularyUse(position, "lied"), false);
    assert.equal(isCompatibleVocabularyUse(untruth, "lied"), true);
    assert.equal(isCompatibleVocabularyUse(untruth, "lay"), false);
    assert.equal(isCompatibleVocabularyUse(position, "I lay in bed all day", {allowContext: true}), true);
    assert.equal(isCompatibleVocabularyUse(position, "laid"), false);
    assert.equal(isCompatibleVocabularyUse({word: "have", meaning: "possess"}, "I've"), true);
});

test("context matching finds irregular and phrase forms without confusing roots and compounds", () => {
    for (const answer of ["I lay in bed all day.", "I have lain here for hours.", "She is lying on the sofa."]) {
        assert.equal(containsVocabularyWord(answer, "lie"), true);
    }
    assert.equal(containsVocabularyWord("I got up early.", "get up"), true);
    assert.equal(containsVocabularyWord("She was late.", "be late"), true);
    assert.equal(containsVocabularyWord("I booked an appointment.", "book an appointment"), true);
    assert.equal(containsVocabularyWord("That book’s cover is blue.", "book"), true);
    assert.equal(containsVocabularyWord("I overslept.", "oversleep"), true);
    assert.equal(containsVocabularyWord("I overslept.", "sleep"), false);
    assert.equal(containsVocabularyWord("I'm sleep-deprived.", "sleep"), false);
    assert.equal(containsVocabularyWord("I believe you.", "lie"), false);
    assert.equal(isCompatibleVocabularyUse({word: "sleep", meaning: "rest"}, "overslept"), false);
});
