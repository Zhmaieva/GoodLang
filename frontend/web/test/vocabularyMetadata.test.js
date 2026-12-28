import assert from "node:assert/strict";
import {beforeEach, test} from "node:test";
import {refreshVocabularyMetadata} from "../src/services/vocabularyMetadata.js";
import {getLocalVocabularyWords, mergeVocabularyWords, saveLocalVocabularyEvaluation} from "../src/services/vocabularyService.js";
import {vocabularyLevelMetadata} from "../../../shared/vocabularyLevels.mjs";
import {getVocabularyTranslation} from "../../../shared/vocabularyWords.mjs";

beforeEach(() => {
    const values = new Map();
    globalThis.localStorage = {getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value),
        removeItem: (key) => values.delete(key)};
    globalThis.window = {localStorage};
});

test("opening vocabulary reclassifies legacy words, even with existing translations, without changing their history", async () => {
    const date = "2026-11-01T12:00:00.000Z";
    const levels = {"be late": "A1", exit: "A2", lie: "A2", mean: "B1"};
    mergeVocabularyWords(Object.keys(levels).map((word) => ({word, definition: `Meaning of ${word}`, level: "B2", levelSource: "evaluation",
        translations: {"uk-UA": `Переклад ${word}`}, attempts: 1, mistakeCount: 1, updatedAt: date})));
    const before = getLocalVocabularyWords();
    let calls = 0;
    const updated = await refreshVocabularyMetadata(before, {locale: "uk-UA", request: async (payload) => {
        calls += 1;
        assert.equal(payload.includeLevels, true);
        assert.ok(payload.senses.every((item) => !Object.hasOwn(item, "level")));
        return {isSuccess: true, senseTranslations: Object.fromEntries(payload.senses.map(({senseId, word}) =>
            [senseId, {word, translation: `Переклад ${word}`, ...vocabularyLevelMetadata(levels[word])}]))};
    }});
    assert.equal(calls, 1);
    for (const item of updated) {
        assert.equal(item.level, levels[item.word]);
        assert.equal(item.attempts, 1);
        assert.equal(item.previousMistakes, 1);
        assert.equal(item.status, "needsPractice");
        assert.equal(item.lastPracticeAt, date);
    }
    await refreshVocabularyMetadata(updated, {locale: "uk-UA", request: () => assert.fail("Already classified words must not be re-requested")});
});

test("metadata refresh covers every batch and retries unknown levels on the next visit", async () => {
    const records = Array.from({length: 49}, (_, index) => ({word: `sample${String.fromCharCode(97 + Math.floor(index / 26))}${String.fromCharCode(97 + index % 26)}`,
        definition: "a sample meaning", translations: {"uk-UA": "приклад"}}));
    records.push({word: "quokka", definition: "a small Australian marsupial"});
    mergeVocabularyWords(records);
    const sizes = [];
    const updated = await refreshVocabularyMetadata(getLocalVocabularyWords(), {locale: "uk-UA", request: async ({senses}) => {
        sizes.push(senses.length);
        return {isSuccess: true, senseTranslations: Object.fromEntries(senses.map(({senseId, word}) =>
            [senseId, {word, translation: word === "quokka" ? "квока" : "приклад", ...vocabularyLevelMetadata(word === "quokka" ? null : "A2")}]))};
    }});
    assert.deepEqual(sizes, [24, 24, 2]);
    assert.equal(updated.find(({word}) => word === "quokka").level, null);
    const requested = new Set();let retries = 0;
    const retry = await refreshVocabularyMetadata(updated, {locale: "uk-UA", requested, request: async ({senses}) => {
        retries++;assert.deepEqual(senses.map(item=>item.word),['quokka']);
        return {isSuccess:true,senseTranslations:{[senses[0].senseId]:{word:'quokka',translation:'квока',level:null}}};
    }});
    assert.equal(retries,1);
    await refreshVocabularyMetadata(retry, {locale:'uk-UA',requested,request:()=>assert.fail('Do not re-request an uncertain word on every refresh in the same visit')});
    const resolved = await refreshVocabularyMetadata(retry,{locale:'uk-UA',request:async({senses})=>({isSuccess:true,senseTranslations:{[senses[0].senseId]:{word:'quokka',translation:'квока',...vocabularyLevelMetadata('B2')}}})});
    assert.equal(resolved.find(item=>item.word==='quokka').level,'B2');
});

test("failed and cancelled refreshes release pending keys for a later retry", async () => {
    mergeVocabularyWords([{word: "lie", definition: "be in a flat position"}]);
    const words = getLocalVocabularyWords();
    const requested = new Set();
    await assert.rejects(refreshVocabularyMetadata(words, {requested, request: async () => {throw new Error("Offline");}}), /Offline/);
    assert.equal(requested.size, 0);
    await refreshVocabularyMetadata(words, {requested, isCancelled: () => true, request: () => assert.fail("Cancelled request")});
    assert.equal(requested.size, 0);
});

test("missing native translations are filled before level-only updates without changing practice", async () => {
    const date = "2026-12-05T13:00:00.000Z";
    mergeVocabularyWords([
        ...Array.from({length: 24}, (_, index) => ({word: `word${String.fromCharCode(97 + index)}`,
            definition: "a sample meaning", translations: {"uk-UA": "слово"}})),
        {word: "picnic", definition: "an occasion when people eat a meal outdoors", ...vocabularyLevelMetadata("A2"),
            attempts: 1, mistakeCount: 1, lastPracticeAt: date},
    ]);
    const before = getLocalVocabularyWords().find(({word}) => word === "picnic");
    assert.equal(getVocabularyTranslation(before, "uk-UA"), "");
    const batches = [];
    const updated = await refreshVocabularyMetadata(getLocalVocabularyWords(), {request: async ({senses}) => {
        batches.push(senses);
        return {isSuccess: true, senseTranslations: Object.fromEntries(senses.map(({senseId, word}) =>
            [senseId, {word, translation: word === "picnic" ? "пікнік" : "слово", ...vocabularyLevelMetadata("A2")}]))};
    }});
    assert.equal(batches[0][0].word, "picnic");
    const picnic = updated.find(({word}) => word === "picnic");
    assert.equal(getVocabularyTranslation(picnic, "uk-UA"), "пікнік");
    assert.equal(picnic.definition, before.definition);
    assert.equal(picnic.attempts, before.attempts);
    assert.equal(picnic.status, before.status);
    assert.equal(picnic.lastPracticeAt, before.lastPracticeAt);
});

test("partial metadata responses leave untranslated words eligible for retry and accept matching language variants", async () => {
    mergeVocabularyWords([
        {word: "picnic", definition: "an outdoor meal", ...vocabularyLevelMetadata("A2")},
        {word: "call off", definition: "cancel an event", ...vocabularyLevelMetadata("A2")},
        {word: "lie", definition: "be in a flat position", translations: {"uk-UA": "лежати"}, ...vocabularyLevelMetadata("A2")},
    ]);
    const requested = new Set();
    const first = await refreshVocabularyMetadata(getLocalVocabularyWords(), {locale: "uk", requested, request: async ({senses}) => {
        assert.deepEqual(senses.map(({word}) => word).sort(), ["call off", "picnic"]);
        const picnic = senses.find(({word}) => word === "picnic");
        return {isSuccess: true, senseTranslations: {[picnic.senseId]: {word: "picnic", translation: "пікнік"}}};
    }});
    assert.ok(!requested.has("uk:call off"));
    await refreshVocabularyMetadata(first, {locale: "uk", requested, request: async ({senses}) => {
        assert.deepEqual(senses.map(({word}) => word), ["call off"]);
        return {isSuccess: true, senseTranslations: {[senses[0].senseId]: {word: "call off", translation: "скасовувати"}}};
    }});
    assert.equal(getVocabularyTranslation(getLocalVocabularyWords().find(({word}) => word === "call off"), "uk"), "скасовувати");
});

test("a late metadata response preserves a lexical assessment and practice recorded while the request was running", async () => {
    mergeVocabularyWords([{word: "be late", definition: "arrive after the expected time", attempts: 1, mistakeCount: 1}]);
    const updated = await refreshVocabularyMetadata(getLocalVocabularyWords(), {locale: "uk-UA", request: async ({senses}) => {
        saveLocalVocabularyEvaluation({exerciseId: "meanwhile", sentence: "Я запізнюся.", targeted: true,
            words: [{word: "be late", meaning: "arrive after the expected time", isRealEnglishWord: true, outcome: "correct", level: "A1"}]});
        return {isSuccess: true, senseTranslations: {[senses[0].senseId]: {word: "be late", translation: "запізнюватися", ...vocabularyLevelMetadata("B2")}}};
    }});
    assert.equal(updated[0].level, "A1");
    assert.equal(updated[0].attempts, 2);
    assert.equal(updated[0].status, "learned");
});
