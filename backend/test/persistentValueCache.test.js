import assert from "node:assert/strict";
import {test} from "node:test";
import {cacheDigest, createPersistentValueCache} from "../core/persistentValueCache.js";

function storage() {
    const rows = new Map();
    let reads = 0;
    return {rows, get reads() {return reads;}, read: async (key) => {
        reads++;
        return rows.has(key) ? [structuredClone(rows.get(key))] : [];
    }, save: async (row) => rows.set(row.key, structuredClone(row))};
}
const key = cacheDigest("assessment");
const result = {meaning: "correct", grammar: "incorrect", feedback: "Use come, not comes."};

test("permanent values survive time, memory reuse and restart, including legacy expiry dates", async () => {
    const repository = storage();
    let now = 1000;
    const make = () => createPersistentValueCache({namespace: "assessment-test", repository, permanent: true, now: () => now});
    const cache = make();
    await cache.set(key, result);
    assert.ok(!Object.hasOwn(repository.rows.get(key), "expiresAt"));
    const reads = repository.reads;
    now += 20 * 365 * 86400000;
    assert.deepEqual(await cache.get(key), result);
    assert.equal(repository.reads, reads);
    repository.rows.get(key).expiresAt = 2000;
    assert.deepEqual(await make().getOrCreate(key, () => assert.fail("do not pay for the same assessment again")), result);
});

test("missing permanent entries are refreshed so another instance's saved result becomes visible", async () => {
    const repository = storage();
    let now = 1000;
    const cache = createPersistentValueCache({namespace: "assessment-test", repository, permanent: true, now: () => now});
    assert.equal(await cache.get(key), null);
    repository.rows.set(key, {key, id: key, createdAt: now, sample: result});
    assert.equal(await cache.get(key), null);
    now += 60001;
    assert.deepEqual(await cache.get(key), result);
});

test("other value caches retain their configured expiry and reload after the TTL", async () => {
    const repository = storage();
    let now = 1000;
    const cache = createPersistentValueCache({namespace: "dictionary-test", repository, ttl: 100, now: () => now});
    let calls = 0;
    await cache.getOrCreate(key, async () => {calls++; return result;});
    assert.equal(repository.rows.get(key).expiresAt, 1100);
    now = 1099;
    assert.deepEqual(await cache.get(key), result);
    now = 1100;
    await cache.getOrCreate(key, async () => {calls++; return result;});
    assert.equal(calls, 2);
});

test("storage outages do not make a completed permanent assessment expire in memory", async () => {
    let now = 1000;
    const repository = {read: async () => {throw Error("offline");}, save: async () => {throw Error("offline");}};
    const cache = createPersistentValueCache({namespace: "assessment-test", repository, permanent: true, now: () => now});
    await cache.getOrCreate(key, async () => result);
    now += 20 * 365 * 86400000;
    assert.deepEqual(await cache.getOrCreate(key, () => assert.fail("still cached during outage")), result);
});
