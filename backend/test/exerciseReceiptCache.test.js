import assert from "node:assert/strict";
import {test} from "node:test";
import {createPersistentValueCache} from "../core/persistentValueCache.js";
import {createExerciseReceiptCache} from "../core/exerciseReceiptCache.js";
const input = {cacheVersion: 2, locale: "uk-UA", source: "Це книжка.",
    exercise: {id: "user-a", focus: "grammar", rule: "ARTICLES", variantId: "indefinite", generationLevel: "A1", sampleKey: "a".repeat(64), context: ""},
    sample: {rules: ["ARTICLES"], variantId: "indefinite", en: ["This is a book."], userAnswer: "private answer", target: {id: "private record"}}};
function fixture() {
    const rows = new Map();
    const make = () => createExerciseReceiptCache({cache: createPersistentValueCache({namespace: "receipt-unit", permanent: true,
        repository: {read: async key => rows.has(key) ? [structuredClone(rows.get(key))] : [], save: async row => rows.set(row.key, row)}})});
    return {rows, make};
}
test("issued examples survive restart and ignore browser-supplied answers and personal IDs", async () => {
    const {rows, make} = fixture();const key = await make().record(input);
    const exercise = {...input.exercise, id: "user-b", receiptKey: key, examples: ["This are a book."]};
    const verified = await make().verified({...input, exercise});assert.deepEqual(verified.en, input.sample.en);
    assert.doesNotMatch(JSON.stringify([...rows.values()]), /private|user-a|user-b|userAnswer/);
});
test("a receipt cannot establish trust for another sentence, context, target, level, locale or version", async () => {
    const cache = fixture().make(), receiptKey = await cache.record(input), exercise = {...input.exercise, receiptKey};
    for (const change of [{source: "Інший зміст."}, {locale: "ru-RU"}, {cacheVersion: 3},
        ...[{context: "Another context"}, {rule: "TO_BE"}, {variantId: "definite"}, {generationLevel: "B2"},
            {sampleKey: "b".repeat(64)}, {receiptKey: "c".repeat(64)}].map(changes => ({exercise: {...exercise, ...changes}}))]) {
        assert.equal(await cache.verified({...input, exercise, ...change}), null);
    }
});
test("repaired word targets can retain a trusted example even when they cannot enter the shared sentence pool", async () => {
    const cache = fixture().make();const repaired = {...input, exercise: {focus: "word", generationLevel: "B1",
        target: {word: "oversleep", meaning: "sleep longer than intended", id: "private"}},
        source: "Я проспав.", sample: {rules: [], en: ["I overslept."], targetUses: [{word: "oversleep", fragment: "overslept"}]}};
    const receiptKey = await cache.record(repaired);
    assert.equal((await cache.verified({...repaired, exercise: {...repaired.exercise, receiptKey}})).en[0], "I overslept.");
    assert.equal(await cache.verified({...repaired, exercise: {...repaired.exercise, receiptKey, target: {word: "sleep", meaning: "rest"}}}), null);
});

test("issued receipts remain recoverable after memory eviction and backend restart", async () => {
    const {mkdtemp, rm} = await import("node:fs/promises");const {tmpdir} = await import("node:os");const {join} = await import("node:path");
    const {createTranslationSamplesRepository} = await import("../database/repositories/translationSamplesRepository.js");
    const directory = await mkdtemp(join(tmpdir(), "goodlang-receipts-"));
    try {
        const make = () => createExerciseReceiptCache({cache: createPersistentValueCache({namespace: "receipts-unit", permanent: true, maxKeys: 1,
            repository: createTranslationSamplesRepository({collectionName: "receipts-unit", permanent: true, archive: true,
                poolSize: 1, maxKeys: 1, mongoEnabled: false, filePath: join(directory, "receipts.json")})})});
        const cache = make(), receiptKey = await cache.record(input);
        await cache.record({...input, source: "Інше речення.", sample: {...input.sample, en: ["Another sentence."]}});
        const verified = await make().verified({...input, exercise: {...input.exercise, receiptKey}});
        assert.deepEqual(verified.en, input.sample.en);
    } finally {await rm(directory, {recursive: true, force: true});}
});

test("malformed stored receipts are not trusted and can be repaired on the next delivery", async () => {
    const {make, rows} = fixture();const key = await make().record(input);
    rows.get(key).sample = {sample: {en: ["An unbound client answer."]}};
    assert.equal(await make().verified({...input, exercise: {...input.exercise, receiptKey: key}}), null);
    await make().record(input);
    assert.deepEqual((await make().verified({...input, exercise: {...input.exercise, receiptKey: key}})).en, input.sample.en);
});


test("a receipt issued before dash repair still verifies the cleaned source and keeps all other bindings", async () => {
    const {cacheDigest} = await import('../core/persistentValueCache.js');
    const {EXERCISE_RECEIPT_VERSION} = await import('../core/exerciseReceiptCache.js');
    const bound = {cacheVersion:2, locale:'uk-UA', source:'— Це книжка.', context:'', focus:'grammar', rule:'ARTICLES',
        variantId:'indefinite', target:null, generationLevel:'A1', sampleKey:'a'.repeat(64)};
    const sample = {rules:['ARTICLES'], text:bound.source, context:'', variantId:'indefinite', en:['— This is a book.']};
    const receiptKey = cacheDigest([EXERCISE_RECEIPT_VERSION, bound, sample]);
    const cache = createExerciseReceiptCache({cache:{get:async () => ({binding:bound, sample})}});
    const exercise = {...input.exercise, receiptKey};
    const verified = await cache.verified({...input, exercise});
    assert.equal(verified.text, input.source);assert.deepEqual(verified.en, input.sample.en);
    assert.equal(await cache.verified({...input, exercise, source:'Це не книжка.'}), null);
    assert.equal(await cache.verified({...input, exercise:{...exercise, rule:'TO_BE'}}), null);
    sample.en[0] = 'An altered example.';
    assert.equal(await cache.verified({...input, exercise}), null, 'The original stored proof is still checked');
});
