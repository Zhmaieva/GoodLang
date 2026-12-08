import assert from "node:assert/strict";
import {test} from "node:test";
import {mkdtemp, readFile, rm, writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createTranslationSamplesRepository} from "../database/repositories/translationSamplesRepository.js";

const key = "a".repeat(64);
const record = (index = 1, extra = {}) => ({id: index.toString(16).padStart(64, "0"), key, createdAt: 1000 + index,
    expiresAt: 10000, sample: {text: `Речення ${index}.`, en: [`Sentence ${index}.`]}, ...extra});
function database() {
    const rows = new Map();
    const indexes = [];
    const collection = {
        createIndex: async (...args) => {indexes.push(args);},
        updateOne: async ({_id}, {$set}) => {rows.set(_id, {_id, ...structuredClone($set)});},
        find: ({key, expiresAt}) => ({sort() {return this;}, limit() {return this;}, async toArray() {
            return [...rows.values()].filter((row) => row.key === key && row.expiresAt > expiresAt.$gt)
                .sort((a, b) => b.createdAt - a.createdAt).slice(0, 12);
        }}),
    };
    return {rows, indexes, connect: async () => ({collection: (name) => {
        assert.equal(name, "good_lang_sentence_cache"); return collection;
    }})};
}

test("atomic snapshots preserve concurrent writes and survive a backend restart without MongoDB", async () => {
    const directory = await mkdtemp(join(tmpdir(), "goodlang-shared-cache-"));
    try {
        const filePath = join(directory, "cache", "sentences.json");
        const repository = createTranslationSamplesRepository({filePath, mongoEnabled: false, now: () => 2000});
        await Promise.all([repository.save(record(1)), repository.save(record(2)), repository.save(record(3, {key: "b".repeat(64)}))]);
        const persisted = JSON.parse(await readFile(filePath, "utf8"));
        assert.equal(persisted.entries.length, 3);
        const restarted = createTranslationSamplesRepository({filePath, mongoEnabled: false, now: () => 2000});
        assert.deepEqual((await restarted.read(key)).map(({id}) => id), [record(2).id, record(1).id]);
        assert.equal((await restarted.read("b".repeat(64))).length, 1);
    } finally {await rm(directory, {recursive: true, force: true});}
});

test("MongoDB shares sentences across backend instances and indexes expiration", async () => {
    const db = database();
    const first = createTranslationSamplesRepository({connect: db.connect, filePath: null, now: () => 2000});
    await first.save(record());
    await first.save(record());
    assert.equal(db.rows.size, 1);
    const otherInstance = createTranslationSamplesRepository({connect: db.connect, filePath: null, now: () => 2000});
    assert.deepEqual(await otherInstance.read(key), [record()]);
    assert.ok(db.indexes.some(([fields, settings]) => fields.expiresAt === 1 && settings.expireAfterSeconds === 0));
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

test("broken snapshot files and expired records do not become training exercises", async () => {
    const directory = await mkdtemp(join(tmpdir(), "goodlang-shared-cache-expiry-"));
    try {
        const filePath = join(directory, "sentences.json");
        await writeFile(filePath, "incomplete json");
        const warnings = [];
        const repository = createTranslationSamplesRepository({filePath, mongoEnabled: false, now: () => 2000,
            warn: (text) => warnings.push(text)});
        assert.deepEqual(await repository.read(key), []);
        await repository.save(record());
        assert.equal(JSON.parse(await readFile(filePath, "utf8")).entries.length, 1);
        const restarted = createTranslationSamplesRepository({filePath, mongoEnabled: false, now: () => 10001});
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
