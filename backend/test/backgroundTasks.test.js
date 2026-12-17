import assert from "node:assert/strict";
import test from "node:test";
import {createBackgroundTasks} from "../core/backgroundTasks.js";
import {createPersistentValueCache, cacheDigest} from "../core/persistentValueCache.js";
import {createVocabularyDictionary} from "../core/vocabularyDictionary.js";

const gate = () => {let resolve;const promise = new Promise(done => {resolve = done;});return {promise, resolve};};

test("deferred writes return immediately, reuse hot results and survive a drained restart", {timeout: 3000}, async () => {
    const saved = new Map(), started = gate(), release = gate();
    const jobs = createBackgroundTasks();
    const repository = {read: async key => saved.has(key) ? [saved.get(key)] : [], save: async row => {
        started.resolve();await release.promise;saved.set(row.key, row);
    }};
    const make = () => createPersistentValueCache({namespace: "deferred-unit", repository, permanent: true, writeBehind: true, background: jobs});
    const cache = make(), key = cacheDigest("one"), value = {feedback: "Use went.", meaning: "correct"};
    try {
        assert.deepEqual(await cache.getOrCreate(key, async () => value), value);
        assert.deepEqual(cache.peek(key), value);
        assert.deepEqual(await cache.getOrCreate(key, () => assert.fail("cached without another AI request")), value);
        await started.promise;
        assert.equal(saved.size, 0);
    } finally {release.resolve();await jobs.drain();}
    assert.deepEqual(await make().getOrCreate(key, () => assert.fail("saved across restart")), value);
});

test("same-key writes preserve order and drain includes child saves", async () => {
    const jobs = createBackgroundTasks();const events=[];
    jobs.run("first", async()=>{events.push(1);jobs.run("child",()=>events.push(3));}, {key:"same"});
    jobs.run("second",()=>events.push(2), {key:"same"});
    await jobs.drain();
    assert.ok(events.indexOf(1)<events.indexOf(2));assert.ok(events.includes(3));assert.equal(jobs.size,0);
});

test("safe writes retry but failed progress is logged once without an unhandled rejection", async () => {
    const errors=[];const jobs=createBackgroundTasks({report:(label,error)=>errors.push([label,error.message]),retryDelay:()=>0});
    let attempts=0;
    jobs.run("idempotent cache",()=>{if(++attempts<3)throw Error("temporary");}, {retries:2});
    jobs.run("progress",()=>{throw Error("offline");});
    await jobs.drain();assert.equal(attempts,3);assert.deepEqual(errors,[["progress","offline"]]);
});

test("cached dictionary metadata can be read without storage I/O", async () => {
    let reads=0;
    const cache=createPersistentValueCache({namespace:"warm-unit",permanent:true,repository:{read:async()=>{reads++;return[];},save:async()=>{}}});
    const dictionary=createVocabularyDictionary({cache,seed:[{word:"book",meaning:"reserve a place",translations:{"uk-UA":"бронювати"},level:"A2"}]});
    assert.equal(dictionary.lookupCached("book","reserve a place").translations["uk-UA"],"бронювати");
    assert.equal(reads,0);
    await dictionary.observe([{word:"book",meaning:"a work you read",translation:"книжка",level:"A1",levelSource:"lexical",levelVersion:1}],"uk-UA");
    const prior=reads;assert.equal(dictionary.lookupCached("book","a work you read").translations["uk-UA"],"книжка");assert.equal(reads,prior);
});
