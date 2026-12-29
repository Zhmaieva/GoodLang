import "../config/env.js";
import { MongoClient } from "mongodb";

export function createMongoConnection({env = process.env, Client = MongoClient, now = Date.now} = {}) {
    const user = encodeURIComponent(env.MONGO_USER);
    const pass = encodeURIComponent(env.MONGO_PASS);
    const host = env.MONGO_HOST;
    const port = env.MONGO_PORT || "27017";
    const dbName = env.MONGO_DB || "good_lang";
    const configuredTimeout = Number(env.MONGO_TIMEOUT_MS);
    const timeoutMS = Number.isSafeInteger(configuredTimeout) && configuredTimeout > 0 ? configuredTimeout : 1000;

    const uri = host
        ? `mongodb://${user}:${pass}@${host}:${port}/${dbName}?authSource=admin`
        : "mongodb://192.168.1.166:27017?socketTimeoutMS=1000&connectTimeoutMS=1000&serverSelectionTimeoutMS=1000";
    // Apply the same deadline to configured hosts and the local fallback. Driver
    // defaults otherwise make an unavailable configured host block for 30 seconds.
    const client = new Client(uri, {serverSelectionTimeoutMS: timeoutMS, connectTimeoutMS: timeoutMS, socketTimeoutMS: timeoutMS});
    let db;
    let connecting;
    let lastError;
    let retryAt = 0;

    return async function connectDB() {
        if (db) return db;
        if (lastError && now() < retryAt) throw lastError;

        // All repositories share one attempt and outage cooldown, so visiting
        // several caches in a request does not pay the connection timeout again.
        connecting ||= Promise.resolve().then(() => client.connect()).then(() => {
            db = client.db(dbName);
            lastError = null;
            return db;
        }).catch((error) => {
            lastError = error;
            retryAt = now() + 60000;
            throw error;
        }).finally(() => {connecting = null;});
        return connecting;
    };
}

export const connectDB = createMongoConnection();
