import assert from "node:assert/strict";
import test from "node:test";
import {getOpenAIClient} from "../core/openaiClient.js";
import {errorHandler} from "../middleware/errorHandler.js";

test("missing OpenAI configuration fails locally without contacting the provider", () => {
    const previous = process.env.OPENAI_API_KEY;
    delete process.env.OPENAI_API_KEY;
    try {
        assert.throws(getOpenAIClient, {code: "AI_NOT_CONFIGURED"});
    } finally {
        if (previous !== undefined) process.env.OPENAI_API_KEY = previous;
    }
});

test("missing and rejected provider keys return an actionable 503 without disclosing credentials", (t) => {
    const logged = [];
    t.mock.method(console, "error", (...values) => logged.push(values.join(" ")));
    for (const [code, publicCode] of [["AI_NOT_CONFIGURED", "AI_NOT_CONFIGURED"], ["invalid_api_key", "AI_AUTHENTICATION_FAILED"]]) {
        let status;
        let body;
        const response = {
            status(value) {status = value; return this;},
            json(value) {body = value; return this;},
        };
        errorHandler({code, message: "secret-test-credential", stack: "secret-test-credential"}, {path: "/translations"}, response, () => {});
        assert.equal(status, 503);
        assert.equal(body.code, publicCode);
        assert.doesNotMatch(JSON.stringify(body), /secret-test-credential/);
    }
    assert.doesNotMatch(logged.join("\n"), /secret-test-credential/);
});
