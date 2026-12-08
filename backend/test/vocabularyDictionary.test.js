import assert from "node:assert/strict";
import {test} from "node:test";
import {createVocabularyDictionary} from "../core/vocabularyDictionary.js";
import {createPersistentValueCache} from "../core/persistentValueCache.js";

function fixture(seed = []) {
    const records = new Map();
    const repository = {read: async (key) => records.has(key) ? [structuredClone(records.get(key))] : [],
        save: async (row) => {records.set(row.key, structuredClone(row));}};
    const cache = createPersistentValueCache({namespace: "dictionary-unit", repository});
    return {records, dictionary: createVocabularyDictionary({cache, seed})};
}
const sense = (id = "one", meaning = "reserve a place") => ({senseId: id, word: "book", meaning});

test("metadata is reused across users, while a second native locale reuses the known CEFR level", async () => {
    const {dictionary} = fixture();
    let calls = 0;
    const first = await dictionary.resolve([sense()], {includeLevels: true, locale: "uk-UA", load: async () => {
        calls++; return {one: {translation: "бронювати", level: "A2"}};
    }});
    assert.equal(first.one.level, "A2");
    const other = await dictionary.resolve([sense("another-user")], {includeLevels: true, locale: "uk-UA",
        load: () => assert.fail("already shared")});
    assert.equal(other["another-user"].translation, "бронювати");
    const russian = await dictionary.resolve([sense("ru")], {includeLevels: true, locale: "ru-RU", load: async (items) => {
        calls++; assert.equal(items[0].level, "A2"); return {ru: {translation: "бронировать"}};
    }});
    assert.equal(russian.ru.level, "A2");
    assert.equal(calls, 2);
});

test("native equivalents in the seed need no AI, and missing classification is filled only once", async () => {
    const {dictionary} = fixture([{word: "book", meaning: "reserve a place", translations: {"uk-UA": "бронювати"}}]);
    assert.equal((await dictionary.resolve([sense()], {load: () => assert.fail("native translation is ready")})).one.translation, "бронювати");
    const result = await dictionary.resolve([sense()], {includeLevels: true, load: async (items) => {
        assert.equal(items[0].translation, "бронювати");
        assert.equal(items[0].level, undefined);
        return {one: {level: "A2"}};
    }});
    assert.equal(result.one.translation, "бронювати");
    assert.equal(result.one.level, "A2");
    await dictionary.resolve([sense()], {includeLevels: true, load: () => assert.fail("classification is ready")});
});

test("different senses and an explicit unknown level remain distinct", async () => {
    const {dictionary} = fixture();
    await dictionary.resolve([sense("reading", "a work you read"), sense("reserve")], {includeLevels: true, load: async () => ({
        reading: {translation: "книжка", level: "A1"}, reserve: {translation: "бронювати", level: null},
    })});
    const result = await dictionary.resolve([sense("r", "a work you read"), sense("b")], {includeLevels: true,
        load: () => assert.fail("known senses, including explicitly unclassified ones, are cached")});
    assert.equal(result.r.translation, "книжка");
    assert.equal(result.b.translation, "бронювати");
    assert.equal(result.b.level, null);
    assert.equal(result.b.levelVersion, 1);
});

test("simultaneous users and duplicate items share one batch without sharing local record IDs", async () => {
    const {dictionary, records} = fixture();
    let calls = 0;
    let finish;
    const load = () => {calls++; return new Promise((resolve) => {finish = resolve;});};
    const first = dictionary.resolve([sense("first")], {includeLevels: true, load});
    await new Promise((resolve) => setImmediate(resolve));
    const second = dictionary.resolve([sense("second"), sense("duplicate")], {includeLevels: true, load});
    finish({first: {translation: "бронювати", level: "A2"}});
    assert.equal((await first).first.translation, "бронювати");
    const result = await second;
    assert.equal(result.second.translation, "бронювати");
    assert.equal(result.duplicate.translation, "бронювати");
    assert.equal(calls, 1);
    assert.doesNotMatch(JSON.stringify([...records.values()]), /first|second|duplicate/);
});

test("confirmed meaning aliases reuse each requesting user's own record ID", async () => {
    const {dictionary, records} = fixture();
    await dictionary.resolve([{...sense(), existing: [{recordId: "user-a-record", meaning: "make a reservation", translation: "old"}]}], {
        load: async () => ({one: {translation: "бронювати", recordId: "user-a-record"}}),
    });
    const result = await dictionary.resolve([{...sense("other"), existing: [{recordId: "user-b-record",
        meaning: "make a reservation", translation: "old"}]}], {load: () => assert.fail("known alias")});
    assert.equal(result.other.recordId, "user-b-record");
    assert.doesNotMatch(JSON.stringify([...records.values()]), /user-a-record|user-b-record|senseId/);
});

test("client-provided metadata cannot poison the shared dictionary", async () => {
    const {dictionary} = fixture();
    const result = await dictionary.resolve([{...sense(), translation: "wrong", level: "C2", levelSource: "lexical", levelVersion: 1,
        existing: [{recordId: "local", meaning: "other", translation: "poison"}]}], {includeLevels: true, load: async (items) => {
        assert.equal(items[0].translation, undefined);
        assert.equal(items[0].level, undefined);
        assert.equal(items[0].existing[0].translation, "");
        return {one: {translation: "бронювати", level: "A2"}};
    }});
    assert.equal(result.one.level, "A2");
    assert.equal((await dictionary.lookup("book", "reserve a place")).translations["uk-UA"], "бронювати");
});

test("a failed metadata request releases its pending entries for retry", async () => {
    const {dictionary} = fixture();
    await assert.rejects(dictionary.resolve([sense()], {load: async () => {throw Error("offline");}}), /offline/);
    assert.equal((await dictionary.resolve([sense()], {load: async () => ({one: "бронювати"})})).one.translation, "бронювати");
});

test("observing existing lexical metadata does not replace a known dictionary sense or mix other senses", async () => {
    const {dictionary} = fixture([{word: "book", meaning: "reserve a place", level: "A2", translations: {"uk-UA": "бронювати"}}]);
    await dictionary.observe([{word: "book", meaning: "reserve a place", translation: "changed", level: "C2", levelSource: "lexical", levelVersion: 1},
        {word: "book", meaning: "a work you read", translation: "книжка", level: "A1", levelSource: "lexical", levelVersion: 1}], "uk-UA");
    assert.equal((await dictionary.lookup("book", "reserve a place")).level, "A2");
    assert.equal((await dictionary.lookup("book", "a work you read")).translations["uk-UA"], "книжка");
});
