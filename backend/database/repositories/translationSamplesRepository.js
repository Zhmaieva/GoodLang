import "../../config/env.js";
import {appendFile, mkdir, open, readFile, rename, writeFile} from "node:fs/promises";
import {createInterface} from "node:readline";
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
    collectionName = COLLECTION, permanent = collectionName === COLLECTION,
    archive = permanent && collectionName === COLLECTION,
    maxKeys = MAX_KEYS, poolSize = POOL_SIZE, label = "Sentence cache",
    warn = (message) => console.warn(message)} = {}) {
    const pools = new Map();
    const warned = new Set();
    let loaded;
    let fileBlocked = false;
    const archivePath = filePath ? `${filePath}.archive.jsonl` : null;
    let writes = Promise.resolve();
    let collectionPromise;
    let retryMongoAt = 0;
    const report = (kind) => {
        if (warned.has(kind)) return;
        warned.add(kind);
        warn(`${label}: ${kind} storage unavailable; keeping other cache storage active.`);
    };

    const available = (entry) => permanent || entry.expiresAt > now();
    const withoutExpiry = ({expiresAt, ...entry}) => entry;

    function remember(entry) {
        if (!entry || !/^[a-f0-9]{64}$/.test(entry.key) || !/^[a-f0-9]{64}$/.test(entry.id)
            || !Number.isFinite(entry.createdAt) || !available(entry) || !entry.sample) return;
        if (permanent) entry = withoutExpiry(entry);
        const prior = (pools.get(entry.key) || []).find((item) => item.id === entry.id);
        if (prior && prior.createdAt > entry.createdAt) return;
        const items = (pools.get(entry.key) || []).filter((item) => item.id !== entry.id && available(item));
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
            } catch (error) {if (error.code === "EISDIR") fileBlocked = true; if (error.code !== "ENOENT") report("file");}
        })();
        return loaded;
    }

    async function mongo(operation) {
        if (!mongoEnabled || now() < retryMongoAt) return null;
        try {
            collectionPromise ||= (async () => {
                const collection = (await connect()).collection(collectionName);
                await collection.createIndex({key: 1, createdAt: -1});
                if (permanent) {
                    // Migrate retained AI results before serving them. A permanent bank must not
                    // retain a TTL index that could delete paid results after a restart.
                    try {await collection.dropIndex("expiresAt_1");}
                    catch (error) {if (error.code !== 27 && error.codeName !== "IndexNotFound") throw error;}
                    await collection.updateMany({expiresAt: {$exists: true}}, {$unset: {expiresAt: ""}});
                } else {
                    await collection.createIndex({expiresAt: 1}, {expireAfterSeconds: 0});
                }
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
            const entries = [...pools.values()].flat().filter(available);
            const temporary = `${filePath}.${process.pid}.tmp`;
            try {
                await mkdir(dirname(filePath), {recursive: true});
                await writeFile(temporary, JSON.stringify({schema: 1, entries}), {mode: 0o600});
                await rename(temporary, filePath);
            } catch {report("file");}
        });
        await writes;
    }

    // The durable bank is separate from the bounded hot pools. Stream old records
    // rather than loading the entire bank into memory or discarding paid examples.
    async function* iterate(key, {includeMongo = true} = {}) {
        await load();
        async function* mongoEntries() {
            const cursor = await mongo((collection) => collection.find(permanent ? {key} : {key, expiresAt: {$gt: new Date(now())}})
                .sort({createdAt: -1}));
            if (cursor) {
                try {
                    for await (const row of cursor) yield {id: row._id, key: row.key, sample: row.sample,
                        createdAt: new Date(row.createdAt).getTime(), ...(!permanent && {expiresAt: new Date(row.expiresAt).getTime()})};
                } catch {
                    collectionPromise = null; retryMongoAt = now() + 60000; report("MongoDB");
                } finally {try {await cursor.close?.();} catch { /* A close failure must not discard a valid cached result. */ }}
            }
        }
        const localFirst = collectionName === COLLECTION;
        if (includeMongo && localFirst) {
            // Migrate the permanent shared bank in the background. A local hit must
            // never wait for an optional database to connect or recover.
            void mongo(() => null);
        }
        if (includeMongo && !localFirst) yield* mongoEntries();
        // Read old snapshots without truncating them when the new archive grows.
        if (filePath && !fileBlocked) {
            try {
                const data = JSON.parse(await readFile(filePath, "utf8"));
                if (data.schema === 1 && Array.isArray(data.entries)) {
                    for (const entry of data.entries) if (entry?.key === key && available(entry)) {
                        yield permanent ? withoutExpiry(entry) : entry;
                    }
                }
            } catch (error) {if (error.code !== "ENOENT") report("file");}
        }
        if (archivePath && !fileBlocked) {
            let stream, lines;
            try {
                const file = await open(archivePath, "r");
                stream = file.createReadStream({encoding: "utf8"});
                lines = createInterface({input: stream, crlfDelay: Infinity});
                for await (const line of lines) {
                    if (!line.trim()) continue;
                    let entry;
                    try {entry = JSON.parse(line);} catch {continue;}
                    if (entry?.key === key && available(entry)) yield permanent ? withoutExpiry(entry) : entry;
                }
            } catch (error) {if (error.code !== "ENOENT") report("file");}
            finally {lines?.close(); stream?.destroy();}
        }
        for (const entry of pools.get(key) || []) if (available(entry)) yield entry;
        if (includeMongo && localFirst) yield* mongoEntries();
    }

    async function read(key) {
        await load();
        if (archive) {
            // A direct MongoDB hit already has the newest revision. File fallback scans
            // all revisions but retains only the bounded hot pool in memory.
            const rows = await mongo((collection) => collection.find(permanent ? {key} : {key, expiresAt: {$gt: new Date(now())}})
                .sort({createdAt: -1}).limit(poolSize).toArray());
            if (rows?.length) {
                for (const row of rows) remember({id: row._id, key: row.key, sample: row.sample,
                    createdAt: new Date(row.createdAt).getTime(), ...(!permanent && {expiresAt: new Date(row.expiresAt).getTime()})});
            } else for await (const entry of iterate(key, {includeMongo: false})) remember(entry);
            return structuredClone((pools.get(key) || []).filter(available));
        }
        const rows = await mongo((collection) => collection.find(permanent ? {key} : {key, expiresAt: {$gt: new Date(now())}})
            .sort({createdAt: -1}).limit(poolSize).toArray());
        for (const row of rows || []) remember({id: row._id, key: row.key, sample: row.sample,
            createdAt: new Date(row.createdAt).getTime(),
            ...(!permanent && {expiresAt: new Date(row.expiresAt).getTime()})});
        return structuredClone((pools.get(key) || []).filter(available));
    }

    async function save(entry) {
        await load();
        remember(entry);
        if (archive) {
            if (archivePath && !fileBlocked) {
                writes = writes.then(async () => {
                    try {
                        await mkdir(dirname(archivePath), {recursive: true});
                        // A leading newline isolates a truncated last write after a crash.
                        await appendFile(archivePath, `\n${JSON.stringify(permanent ? withoutExpiry(entry) : entry)}\n`, {mode: 0o600});
                    } catch {report("file");}
                });
                await writes;
            }
        } else await persist();
        await mongo((collection) => collection.updateOne({_id: entry.id}, {
            $set: {key: entry.key, sample: entry.sample, createdAt: new Date(entry.createdAt),
                ...(!permanent && {expiresAt: new Date(entry.expiresAt)})},
            ...(permanent && {$unset: {expiresAt: ""}}),
        }, {upsert: true}));
    }

    return {read, save, ...(archive && {iterate})};
}
