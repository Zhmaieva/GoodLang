import OpenAI from "openai";
import {config} from "dotenv";
import {fileURLToPath} from "node:url";

// Support both repository-root and backend-directory launch commands.
config({
    path: [
        fileURLToPath(new URL("../.env", import.meta.url)),
        fileURLToPath(new URL("../../.env", import.meta.url)),
    ],
    quiet: true,
});

let client;

export function getOpenAIClient() {
    const apiKey = process.env.OPENAI_API_KEY?.trim();
    if (!apiKey) {
        throw Object.assign(new Error("Set OPENAI_API_KEY in backend/.env and restart the backend."), {
            code: "AI_NOT_CONFIGURED",
        });
    }
    client ??= new OpenAI({apiKey});
    return client;
}
