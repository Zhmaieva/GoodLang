import { appendFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const defaultPath = fileURLToPath(new URL("../logs/rejected-translations.jsonl", import.meta.url));

export async function recordTranslationRejection(entry) {
    const path = process.env.TRANSLATION_REJECTION_LOG_PATH || defaultPath;
    try {
        await mkdir(dirname(path), { recursive: true });
        await appendFile(path, JSON.stringify({ createdAt: new Date().toISOString(), ...entry }) + "\n", "utf8");
    } catch (error) {
        console.error("Could not save rejected translation:", error.message);
    }
}
