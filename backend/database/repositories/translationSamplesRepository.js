import "../../config/env.js";
import {mkdir, readFile, rename, writeFile} from "node:fs/promises";
import {dirname} from "node:path";
import {fileURLToPath} from "node:url";
import {connectDB} from "../mongo.js";

const DEFAULT_FILE = fileURLToPath(new URL("../../.cache/translation-sentences-v1.json", import.meta.url));
const COLLECTION = "good_lang_sentence_cache";
const MAX_KEYS = 2000;
const POOL_SIZE = 12;

// MongoDB shares the bank across backend instances. The local snapshot also works without MongoDB.
export function createTranslationSamplesRepository({connect = connectDB, now = Date.now,
    filePath = process.env.SENTENCE_CACHE_PATH || DEFAULT_FILE,
    mongoEnabled = process.env.SENTENCE_CACHE_MONGO !== "false",
    collectionName = COLLECTION, maxKeys = MAX_KEYS, poolSize = POOL_SIZE, label = "Sentence cache",
    warn = (message) => console.warn(message)} = {}) {
    const pools = new Map();
    const warned = new Set();
    let loaded;
    let writes = Promise.resolve();
    let collectionPromise;
    let retryMongoAt = 0;
    const report = (kind) => {
        if (warned.has(kind)) return;
        warned.add(kind);
        warn(`${label}: ${kind} storage unavailable; keeping other cache storage active.`);
    };

    function remember(entry) {
        if (!entry || !/^[a-f0-9]{64}$/.test(entry.key) || !/^[a-f0-9]{64}$/.test(entry.id)
            || !Number.isFinite(entry.createdAt) || !(entry.expiresAt > now()) || !entry.sample) return;
        const items = (pools.get(entry.key) || []).filter((item) => item.id !== entry.id && item.expiresAt > now());
        pools.delete(entry.key);
        pools.set(entry.key, [...items, entry].sort((a, b) => b.createdAt - a.createdAt).slice(0, poolSize));
        while (pools.size > maxKeys) pools.delete(pools.keys().next().value);
    }

    function load() {
        loaded ||= (async () => {
            if (!filePath) return;
            try {
                const data = JSON.parse(await readFile(filePath, "utf8"));
                if (data.schema !== 1 || !Array.isArray(data.entries)) return;
                for (const entry of data.entries.slice(-maxKeys * poolSize)) remember(entry);
            } catch (error) {if (error.code !== "ENOENT") report("file");}
        })();
        return loaded;
    }

    async function mongo(operation) {
        if (!mongoEnabled || now() < retryMongoAt) return null;
        try {
            collectionPromise ||= (async () => {
                const collection = (await connect()).collection(collectionName);
                await collection.createIndex({key: 1, createdAt: -1});
                await collection.createIndex({expiresAt: 1}, {expireAfterSeconds: 0});
                return collection;
            })();
            return await operation(await collectionPromise);
        } catch {
            collectionPromise = null;
            retryMongoAt = now() + 60000;
            report("MongoDB");
            return null;
        }
    }

    async function persist() {
        if (!filePath) return;
        writes = writes.then(async () => {
            const entries = [...pools.values()].flat().filter((entry) => entry.expiresAt > now());
            const temporary = `${filePath}.${process.pid}.tmp`;
            try {
                await mkdir(dirname(filePath), {recursive: true});
                await writeFile(temporary, JSON.stringify({schema: 1, entries}), {mode: 0o600});
                await rename(temporary, filePath);
            } catch {report("file");}
        });
        await writes;
    }

    async function read(key) {
        await load();
        const rows = await mongo((collection) => collection.find({key, expiresAt: {$gt: new Date(now())}})
            .sort({createdAt: -1}).limit(poolSize).toArray());
        for (const row of rows || []) remember({id: row._id, key: row.key, sample: row.sample,
            createdAt: new Date(row.createdAt).getTime(), expiresAt: new Date(row.expiresAt).getTime()});
        return structuredClone((pools.get(key) || []).filter((entry) => entry.expiresAt > now()));
    }

    async function save(entry) {
        await load();
        remember(entry);
        await persist();
        await mongo((collection) => collection.updateOne({_id: entry.id}, {$set: {key: entry.key, sample: entry.sample,
            createdAt: new Date(entry.createdAt), expiresAt: new Date(entry.expiresAt)}}, {upsert: true}));
    }

    return {read, save};
}
