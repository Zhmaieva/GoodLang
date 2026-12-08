import {createHash} from "node:crypto";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {createTranslationSamplesRepository} from "../database/repositories/translationSamplesRepository.js";

export const cacheDigest = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const DEFAULT_DIRECTORY = fileURLToPath(new URL("../.cache/", import.meta.url));

export function createPersistentValueCache({namespace, repository, now = Date.now, ttl = 365 * 86400000,
    maxKeys = 10000} = {}) {
    const store = repository || createTranslationSamplesRepository({
        collectionName: `good_lang_${namespace}`, label: namespace, poolSize: 1, maxKeys,
        filePath: join(process.env.AI_CACHE_DIR || DEFAULT_DIRECTORY, `${namespace}.json`),
        mongoEnabled: (process.env.AI_CACHE_MONGO ?? process.env.SENTENCE_CACHE_MONGO) !== "false",
    });
    const memory = new Map();
    const pending = new Map();
    const updates = new Map();
    const remember = (key, value, expiresAt) => {
        memory.delete(key);
        memory.set(key, {value: structuredClone(value), expiresAt});
        while (memory.size > maxKeys) memory.delete(memory.keys().next().value);
    };
    async function get(key) {
        const current = memory.get(key);
        if (current?.expiresAt > now()) return structuredClone(current.value);
        let rows = [];
        try {rows = await store.read(key);} catch { /* Optional storage must not stop practice. */ }
        const record = rows.find((row) => row.key === key && row.expiresAt > now());
        const value = record?.sample ?? null;
        remember(key, value, record?.expiresAt ?? now() + 60000);
        return structuredClone(value);
    }
    async function set(key, value) {
        const createdAt = now();
        remember(key, value, createdAt + ttl);
        try {await store.save({id: key, key, createdAt, expiresAt: createdAt + ttl, sample: structuredClone(value)});} catch { /* Memory remains usable. */ }
        return structuredClone(value);
    }
    function update(key, transform) {
        const job = (updates.get(key) || Promise.resolve()).catch(() => {}).then(async () => {
            const prior = await get(key);
            const value = await transform(prior);
            return value === prior ? structuredClone(prior) : set(key, value);
        });
        updates.set(key, job);
        return job.finally(() => {if (updates.get(key) === job) updates.delete(key);});
    }
    async function getOrCreate(key, load, cacheable = () => true) {
        const cached = await get(key);
        if (cached !== null && cacheable(cached)) return cached;
        if (pending.has(key)) return structuredClone(await pending.get(key));
        const job = (async () => {
            const value = await load();
            if (cacheable(value)) await set(key, value);
            return value;
        })();
        pending.set(key, job);
        try {return structuredClone(await job);} finally {if (pending.get(key) === job) pending.delete(key);}
    }
    return {get, set, update, getOrCreate};
}
