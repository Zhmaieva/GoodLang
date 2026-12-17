import assert from "node:assert/strict";
import {test} from "node:test";
import {mkdtemp, readFile, rm, writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createTranslationSamplesRepository} from "../database/repositories/translationSamplesRepository.js";

const key = "a".repeat(64);
const record = (index = 1, extra = {}) => ({id: index.toString(16).padStart(64, "0"), key, createdAt: 1000 + index,
    sample: {text: `Речення ${index}.`, en: [`Sentence ${index}.`]}, ...extra});
function database(collectionName = "good_lang_sentence_cache") {
    const rows = new Map();
    const indexes = [];
    const droppedIndexes = [];
    let hasLegacyTTL = true;
    const collection = {
        createIndex: async (...args) => {indexes.push(args);},
        dropIndex: async (name) => {
            droppedIndexes.push(name);
            if (!hasLegacyTTL) throw Object.assign(new Error("Index not found"), {code: 27});
            hasLegacyTTL = false;
        },
        updateMany: async (_query, {$unset}) => {
            for (const row of rows.values()) for (const field of Object.keys($unset)) delete row[field];
        },
        updateOne: async ({_id}, {$set, $unset}) => {
            const row = {...rows.get(_id), _id, ...structuredClone($set)};
            for (const field of Object.keys($unset || {})) delete row[field];
            rows.set(_id, row);
        },
        find: ({key, expiresAt}) => {
            let count = Infinity;
            const selected = () => [...rows.values()].filter((row) => row.key === key && (!expiresAt || row.expiresAt > expiresAt.$gt))
                .sort((a, b) => b.createdAt - a.createdAt).slice(0, count);
            return {sort() {return this;}, limit(value) {count = value; return this;}, async toArray() {return selected();},
                async *[Symbol.asyncIterator]() {yield* selected();}};
        },
    };
    return {rows, indexes, droppedIndexes, connect: async () => ({collection: (name) => {
        assert.equal(name, collectionName); return collection;
    }})};
}

test("atomic snapshots preserve concurrent writes and survive a backend restart without MongoDB", async () => {
    const directory = await mkdtemp(join(tmpdir(), "goodlang-shared-cache-"));
    try {
        const filePath = join(directory, "cache", "sentences.json");
        const repository = createTranslationSamplesRepository({archive: false,filePath, mongoEnabled: false, now: () => 2000});
        await Promise.all([repository.save(record(1)), repository.save(record(2)), repository.save(record(3, {key: "b".repeat(64)}))]);
        const persisted = JSON.parse(await readFile(filePath, "utf8"));
        assert.equal(persisted.entries.length, 3);
        const restarted = createTranslationSamplesRepository({archive: false,filePath, mongoEnabled: false, now: () => 2000});
        assert.deepEqual((await restarted.read(key)).map(({id}) => id), [record(2).id, record(1).id]);
        assert.equal((await restarted.read("b".repeat(64))).length, 1);
    } finally {await rm(directory, {recursive: true, force: true});}
});

test("MongoDB shares permanent sentences across instances without recreating a TTL index", async () => {
    const db = database();
    const first = createTranslationSamplesRepository({connect: db.connect, filePath: null, now: () => 2000});
    await first.save(record());
    await first.save(record());
    assert.equal(db.rows.size, 1);
    const otherInstance = createTranslationSamplesRepository({connect: db.connect, filePath: null, now: () => 2000});
    assert.deepEqual(await otherInstance.read(key), [record()]);
    assert.ok(db.droppedIndexes.includes("expiresAt_1"));
    assert.ok(!db.indexes.some(([fields]) => fields.expiresAt === 1));
    assert.ok([...db.rows.values()].every((row) => !Object.hasOwn(row, "expiresAt")));
});

test("a MongoDB outage backs off while file persistence and later reconnection keep working", async () => {
    const directory = await mkdtemp(join(tmpdir(), "goodlang-shared-cache-offline-"));
    try {
        const filePath = join(directory, "sentences.json");
        let calls = 0;
        let now = 2000;
        const warnings = [];
        const connect = async () => {calls++; throw Error("Database offline");};
        const repository = createTranslationSamplesRepository({connect, filePath, now: () => now, warn: (text) => warnings.push(text)});
        assert.deepEqual(await repository.read(key), []);
        await repository.save(record());
        assert.equal((await repository.read(key)).length, 1);
        assert.equal(calls, 1);
        assert.equal(warnings.length, 1);
        const restarted = createTranslationSamplesRepository({filePath, mongoEnabled: false, now: () => now});
        assert.equal((await restarted.read(key)).length, 1);
        now += 60001;
        await repository.read(key);
        assert.equal(calls, 2);
        assert.equal(warnings.length, 1);
    } finally {await rm(directory, {recursive: true, force: true});}
});

test("broken snapshots and expiry are still handled for caches with a configured TTL", async () => {
    const directory = await mkdtemp(join(tmpdir(), "goodlang-shared-cache-expiry-"));
    try {
        const filePath = join(directory, "sentences.json");
        await writeFile(filePath, "incomplete json");
        const warnings = [];
        const repository = createTranslationSamplesRepository({filePath, permanent: false, mongoEnabled: false, now: () => 2000,
            warn: (text) => warnings.push(text)});
        assert.deepEqual(await repository.read(key), []);
        await repository.save(record(1, {expiresAt: 10000}));
        assert.equal(JSON.parse(await readFile(filePath, "utf8")).entries.length, 1);
        const restarted = createTranslationSamplesRepository({filePath, permanent: false, mongoEnabled: false, now: () => 10001});
        assert.deepEqual(await restarted.read(key), []);
        assert.equal(warnings.length, 1);
    } finally {await rm(directory, {recursive: true, force: true});}
});

test("the persistent bank retains at most twelve distinct sentences per target", async () => {
    const repository = createTranslationSamplesRepository({filePath: null, mongoEnabled: false, now: () => 2000});
    for (let index = 1; index <= 16; index++) await repository.save(record(index));
    const pool = await repository.read(key);
    assert.equal(pool.length, 12);
    assert.equal(pool[0].id, record(16).id);
    assert.equal(pool.at(-1).id, record(5).id);
});

test("file write errors do not stop the shared MongoDB bank", async () => {
    const directory = await mkdtemp(join(tmpdir(), "goodlang-shared-cache-write-"));
    try {
        const db = database();
        const warnings = [];
        const repository = createTranslationSamplesRepository({connect: db.connect, filePath: directory, now: () => 2000,
            warn: (text) => warnings.push(text)});
        await repository.save(record());
        const other = createTranslationSamplesRepository({connect: db.connect, filePath: null, now: () => 2000});
        assert.deepEqual(await other.read(key), [record()]);
        assert.equal(warnings.length, 1);
    } finally {await rm(directory, {recursive: true, force: true});}
});

test("legacy snapshots remain reusable while new sentences append to the permanent archive", async () => {
    const directory = await mkdtemp(join(tmpdir(), "goodlang-permanent-sentences-"));
    try {
        const filePath = join(directory, "sentences.json");
        const legacy = record(1, {expiresAt: 2000, sample: {text: "Це книжка.", en: ["This is a book."], hint: "Use a before a singular noun."}});
        await writeFile(filePath, JSON.stringify({schema: 1, entries: [legacy]}));
        const repository = createTranslationSamplesRepository({filePath, mongoEnabled: false, now: () => 30 * 365 * 86400000});
        const {expiresAt, ...permanent} = legacy;
        assert.deepEqual(await repository.read(key), [permanent]);
        await repository.save(record(2));
        const snapshot = JSON.parse(await readFile(filePath, "utf8"));
        assert.equal(snapshot.entries.length, 1);
        const appended = (await readFile(`${filePath}.archive.jsonl`, "utf8")).trim().split("\n").filter(Boolean).map(JSON.parse);
        assert.equal(appended.length, 1);
        assert.ok(!Object.hasOwn(appended[0], "expiresAt"));
        const restarted = createTranslationSamplesRepository({filePath, mongoEnabled: false, now: () => 60 * 365 * 86400000});
        assert.equal((await restarted.read(key)).find((entry) => entry.id === legacy.id).sample.hint, legacy.sample.hint);
    } finally {await rm(directory, {recursive: true, force: true});}
});

test("MongoDB migration removes old expiry dates before reading legacy sentences", async () => {
    const db = database();
    const legacy = record(1, {sample: {text: "Це книжка.", en: ["This is a book."], hint: "Use a."}});
    const {id, createdAt, ...fields} = legacy;
    db.rows.set(id, {_id: id, ...fields, createdAt: new Date(createdAt), expiresAt: new Date(2000)});
    const repository = createTranslationSamplesRepository({connect: db.connect, filePath: null, now: () => 20 * 365 * 86400000});
    assert.deepEqual(await repository.read(key), [legacy]);
    assert.ok(!Object.hasOwn(db.rows.get(id), "expiresAt"));
    assert.deepEqual(db.droppedIndexes, ["expiresAt_1"]);
    const restarted = createTranslationSamplesRepository({connect: db.connect, filePath: null, now: () => 40 * 365 * 86400000});
    assert.deepEqual(await restarted.read(key), [legacy]);
});

test("expiring value caches keep their MongoDB TTL index and still reject expired results", async () => {
    const db = database();
    let now = 2000;
    const repository = createTranslationSamplesRepository({connect: db.connect, filePath: null, permanent: false, now: () => now});
    const entry = record(1, {expiresAt: 10000});
    await repository.save(entry);
    assert.deepEqual(await repository.read(key), [entry]);
    assert.deepEqual(db.droppedIndexes, []);
    assert.ok(db.indexes.some(([fields, settings]) => fields.expiresAt === 1 && settings.expireAfterSeconds === 0));
    now = 10001;
    assert.deepEqual(await repository.read(key), []);
});

test("assessment collections can retire their old TTL without changing other cache policies", async () => {
    const collectionName = "good_lang_practice_assessments_v1";
    const db = database(collectionName);
    const saved = record(1, {sample: {feedback: "Use come, not comes.", grammar: "incorrect"}});
    const {id, createdAt, ...fields} = saved;
    db.rows.set(id, {_id: id, ...fields, createdAt: new Date(createdAt), expiresAt: new Date(2000)});
    const repository = createTranslationSamplesRepository({collectionName, permanent: true, connect: db.connect, filePath: null,
        now: () => 20 * 365 * 86400000});
    assert.deepEqual(await repository.read(key), [saved]);
    assert.deepEqual(db.droppedIndexes, ["expiresAt_1"]);
    assert.ok(!Object.hasOwn(db.rows.get(id), "expiresAt"));
    await repository.save(saved);
    assert.ok(!Object.hasOwn(db.rows.get(id), "expiresAt"));
    assert.ok(!db.indexes.some(([fields]) => fields.expiresAt === 1));
});

test("the append-only bank survives hot-pool/key eviction and a truncated last write", async () => {
    const {appendFile} = await import("node:fs/promises");
    const directory = await mkdtemp(join(tmpdir(), "goodlang-archive-"));
    try {
        const filePath = join(directory, "sentences.json");
        const make = () => createTranslationSamplesRepository({filePath, mongoEnabled: false, poolSize: 2, maxKeys: 1});
        const repository = make();
        for (let i = 1; i <= 20; i++) await repository.save(record(i));
        await appendFile(`${filePath}.archive.jsonl`, '{"partial":');
        await repository.save(record(21, {key: "b".repeat(64)}));
        const restarted = make();let count = 0;
        for await (const entry of restarted.iterate(key)) {assert.equal(entry.key, key);count++;}
        assert.equal(count, 20);
        assert.equal((await restarted.read(key)).length, 2);
        assert.equal((await restarted.read("b".repeat(64)))[0].id, record(21).id);
    } finally {await rm(directory, {recursive: true, force: true});}
});

test("MongoDB archive scans include sentences beyond the most recent twelve", async () => {
    const db = database();const repository = createTranslationSamplesRepository({connect: db.connect, filePath: null, poolSize: 2, maxKeys: 1});
    for (let i = 1; i <= 20; i++) await repository.save(record(i));
    const restarted = createTranslationSamplesRepository({connect: db.connect, filePath: null, poolSize: 2, maxKeys: 1});
    const ids = new Set();for await (const entry of restarted.iterate(key)) ids.add(entry.id);
    assert.equal(ids.size, 20);
    assert.equal((await restarted.read(key)).length, 2);
});
