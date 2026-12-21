import assert from "node:assert/strict";
import {test} from "node:test";
import {createMongoConnection} from "../database/mongo.js";
import {createTranslationSamplesRepository} from "../database/repositories/translationSamplesRepository.js";

function connection({env = {}, now, connect = async () => {}} = {}) {
    const state = {attempts: 0, database: {}};
    class Client {
        constructor(uri, options) {state.uri = uri; state.options = options;}
        async connect() {state.attempts++; await connect();}
        db(name) {state.name = name; return state.database;}
    }
    return {state, connectDB: createMongoConnection({env, Client, now})};
}

test("local and configured Mongo hosts both fail fast rather than using the 30-second driver default", async () => {
    for (const env of [{}, {MONGO_HOST: "mongo.example", MONGO_USER: "user@name", MONGO_PASS: "pass:word", MONGO_DB: "practice"}]) {
        const {state, connectDB} = connection({env});
        assert.deepEqual(state.options, {serverSelectionTimeoutMS: 1000, connectTimeoutMS: 1000, socketTimeoutMS: 1000});
        await connectDB();
        assert.equal(state.name, env.MONGO_DB || "good_lang");
        assert.equal(state.uri, env.MONGO_HOST
            ? "mongodb://user%40name:pass%3Aword@mongo.example:27017/practice?authSource=admin"
            : "mongodb://127.0.0.1:27017");
    }
});

test("Mongo timeouts can be configured, but invalid values cannot disable the deadline", () => {
    for (const [value, expected] of [["2500", 2500], ["0", 1000], ["-1", 1000], ["invalid", 1000], ["Infinity", 1000]]) {
        const {state} = connection({env: {MONGO_TIMEOUT_MS: value}});
        assert.ok(Object.values(state.options).every(timeout => timeout === expected));
    }
});

test("concurrent repositories share one connection attempt and reuse the connected database", async () => {
    let release;
    const ready = new Promise(resolve => {release = resolve;});
    const {state, connectDB} = connection({connect: () => ready});
    const calls = [connectDB(), connectDB(), connectDB()];
    await Promise.resolve();
    assert.equal(state.attempts, 1);
    release();
    for (const db of await Promise.all(calls)) assert.equal(db, state.database);
    assert.equal(await connectDB(), state.database);
    assert.equal(state.attempts, 1);
});

test("an outage has one shared cooldown across sentence and assessment caches, then recovers", async () => {
    let now = 0;
    let offline = true;
    const error = Error("Mongo unavailable");
    const {state, connectDB} = connection({now: () => now, connect: async () => {if (offline) throw error;}});
    const repositories = ["good_lang_sentence_cache", "good_lang_practice_assessments_v1", "good_lang_exercise_receipts_v1"]
        .map(collectionName => createTranslationSamplesRepository({connect: connectDB, collectionName, filePath: null,
            now: () => now, warn: () => {}}));
    for (const repository of repositories) assert.deepEqual(await repository.read("a".repeat(64)), []);
    assert.equal(state.attempts, 1);
    now = 59999;
    await assert.rejects(connectDB(), error);
    assert.equal(state.attempts, 1);
    now = 60000;
    offline = false;
    assert.equal(await connectDB(), state.database);
    assert.equal(state.attempts, 2);
});

test("concurrent connection failures reject all callers without starting duplicate attempts", async () => {
    const error = Error("Mongo unavailable");
    const {state, connectDB} = connection({connect: async () => {throw error;}});
    const results = await Promise.allSettled([connectDB(), connectDB(), connectDB()]);
    assert.ok(results.every(result => result.status === "rejected" && result.reason === error));
    await assert.rejects(connectDB(), error);
    assert.equal(state.attempts, 1);
});
