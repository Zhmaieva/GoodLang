import assert from "node:assert/strict";
import {test} from "node:test";
import {createPersistentValueCache} from "../core/persistentValueCache.js";
import {createTranslationQualityCache} from "../core/translationQualityCache.js";
const input = {cacheVersion: 2, dictionaryVersion: 1, model: "review-model", locale: "uk-UA", text: "Це книжка.",
    en: ["This is a book."], context: "", focus: "grammar", rule: "ARTICLES", variant: {id: "indefinite", instruction: "Use a/an."}};
function fixture() {
    const rows = new Map();
    const make = () => createTranslationQualityCache({cache: createPersistentValueCache({namespace: "quality-unit", permanent: true,
        repository: {read: async (key) => rows.has(key) ? [structuredClone(rows.get(key))] : [], save: async (row) => rows.set(row.key, row)}})});
    return {make, rows};
}
test("approved evidence and rejected pairs are reused across restarts without sharing mutable data", async () => {
    const {make, rows} = fixture();
    const ok = {verdict: "ok", evidence: {exampleEvidence: [{grammarChecks: [], usedWords: [{word: "book", meaning: "a work you read", fragment: "book"}]}]}};
    await make().review(input, async () => ok);
    const hit = await make().review(input, () => assert.fail("already reviewed"));
    hit.evidence.exampleEvidence[0].usedWords[0].word = "changed";
    assert.deepEqual(await make().review(input, () => assert.fail("still reviewed")), ok);
    const rejected = {...input, text: "Неприродне речення."};
    await make().review(rejected, async () => ({verdict: "reject", reason: "Unnatural source."}));
    assert.equal((await make().review(rejected, () => assert.fail("known rejection"))).reason, "Unnatural source.");
    assert.ok([...rows.values()].every((row) => !Object.hasOwn(row, "expiresAt")));
});
test("context, every answer, target, locale and reviewer versions separate quality decisions", async () => {
    const cache = fixture().make();let calls = 0;
    for (const change of [{}, {locale: "pl-PL"}, {context: "Another situation."}, {en: ["This is a book?"]},
        {variant: {id: "definite"}}, {rule: "TO_BE"}, {model: "new-model"}, {cacheVersion: 3}, {dictionaryVersion: 2},
        {focus: "word", target: {word: "book", meaning: "reserve a place"}},
        {focus: "word", target: {word: "book", meaning: "a work you read"}}]) {
        await cache.review({...input, ...change}, async () => {calls++; return {verdict: "ok", evidence: {}};});
    }
    assert.equal(calls, 11);
});
test("concurrent reviews share work; transport failures and invalid verdicts remain retryable", async () => {
    const cache = fixture().make();let calls = 0;
    const load = async () => {calls++; await new Promise(resolve => setImmediate(resolve)); return {verdict: "reject", reason: "Bad pair."};};
    await Promise.all([cache.review(input, load), cache.review(input, load)]);assert.equal(calls, 1);
    const other = {...input, text: "Інший приклад."};
    await assert.rejects(cache.review(other, async () => {throw Error("offline");}), /offline/);
    await cache.review(other, async () => ({verdict: "invalid", reason: "No verdict."}));
    await cache.review(other, load);assert.equal(calls, 2);
});

test("a persisted word review without verified target-use evidence is reviewed again", async () => {
    const {make, rows} = fixture();const wordInput = {...input, focus: "word", target: {word: "book", meaning: "a work you read"}};
    const good = {verdict: "ok", evidence: {targetUses: [{word: "book", fragment: "book"}]}};
    await make().review(wordInput, async () => good);
    for (const row of rows.values()) row.sample = {verdict: "ok", evidence: {}};
    let calls = 0;
    await make().review(wordInput, async () => {calls++;return good;});assert.equal(calls, 1);
});
