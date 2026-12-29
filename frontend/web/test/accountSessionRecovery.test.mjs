import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import {createRequire} from "node:module";

const require = createRequire(import.meta.url);
const {build} = require("esbuild");
const fixtures = {
    "logger.js": "export function logInfo(){} export function logWarning(){} export function logError(){}",
    "dataService.js": "export function getPromoCode(){return null;}",
    "events.js": "export function emit(){}",
    "reloadApp.js": "export function reloadApp(){}",
};
const bundle = await build({
    stdin: {contents: 'export {getToken} from "./accountService.js"; export {callAccountInfoApi,callTranslateAPI,callManageSubscriptionApi} from "./api.js"; export {prefetchTrainingTask} from "./trainingTaskCache.js";',
        resolveDir: new URL("../src/services/", import.meta.url).pathname, loader: "js"},
    bundle: true, write: false, format: "iife", globalName: "sessionApi", platform: "browser",
    define: {"import.meta.env": JSON.stringify({VITE_API_BASE_URL: "http://local-api.test"})},
    plugins: [{name: "isolate-unrelated-browser-services", setup(builder) {
        builder.onLoad({filter: /\.(?:js|jsx)$/}, ({path}) => {
            const contents = fixtures[path.split("/").at(-1)];
            if (contents) return {contents, loader: "js"};
        });
    }}],
});

function client(fetchImpl, token = "rejected-session") {
    const storage = new Map([["token", token], ["progress", '{"ARTICLES":3}'], ["localization", "uk-UA"], ["draft", "My answer"]]);
    const context = {Headers, Response, URL, URLSearchParams, console, performance, fetch: fetchImpl,
        setInterval() {}, window: {location: {origin: "http://client.test"}, __GOODLANG_NATIVE__: {apiBaseUrl: "http://local-api.test"}},
        localStorage: {getItem: (key) => storage.get(key) ?? null,
            setItem: (key, value) => storage.set(key, String(value)), removeItem: (key) => storage.delete(key)}};
    vm.runInNewContext(bundle.outputFiles[0].text, context);
    return {api: context.sessionApi, storage, window: context.window};
}
const json = (body, status = 200) => new Response(JSON.stringify(body), {status, headers: {"content-type": "application/json"}});

test("an invalid API session is backed up and recovered once without clearing progress or the draft", async () => {
    let signups = 0, requests = 0;
    const h = client(async (url, options) => {
        if (new URL(url).pathname === "/accounts/start") {signups++; return json({token: "new-session"}, 201);}
        requests++;
        return new Headers(options.headers).get("authorization") === "Bearer new-session"
            ? json({status: "free", appVersion: "1.4.1"}) : json({message: "Invalid token"}, 401);
    });
    assert.equal((await h.api.callAccountInfoApi()).status, "free");
    assert.equal(signups, 1);
    assert.equal(requests, 2);
    assert.equal(h.storage.get("token"), "new-session");
    assert.deepEqual(JSON.parse(h.storage.get("goodlang_previous_sessions")), ["rejected-session"]);
    assert.equal(h.storage.get("progress"), '{"ARTICLES":3}');
    assert.equal(h.storage.get("localization"), "uk-UA");
    assert.equal(h.storage.get("draft"), "My answer");
});

test("concurrent invalid requests share one new session", async () => {
    let signups = 0;
    const h = client(async (url, options) => {
        if (new URL(url).pathname === "/accounts/start") {
            signups++;
            await new Promise((resolve) => setTimeout(resolve, 5));
            return json({token: "shared-session"}, 201);
        }
        return new Headers(options.headers).get("authorization") === "Bearer shared-session"
            ? json({status: "free"}) : json({message: "Invalid token"}, 401);
    });
    const result = await Promise.all([h.api.callAccountInfoApi(), h.api.callAccountInfoApi(), h.api.callAccountInfoApi()]);
    assert.ok(result.every((account) => account.status === "free"));
    assert.equal(signups, 1);
});

test("a valid session makes no sign-up request", async () => {
    let calls = 0;
    const h = client(async (url) => {calls++; assert.ok(url.includes("/accounts/info")); return json({status: "paid"});}, "valid-session");
    assert.equal((await h.api.callAccountInfoApi()).status, "paid");
    assert.equal(calls, 1);
    assert.equal(h.storage.get("token"), "valid-session");
    assert.equal(h.storage.has("goodlang_previous_sessions"), false);
});

test("unrelated authentication errors never replace a session", async () => {
    let calls = 0;
    const h = client(async () => {calls++; return json({message: "Invalid verification code"}, 401);});
    await assert.rejects(h.api.callAccountInfoApi(), /Server error: 401/);
    assert.equal(calls, 1);
    assert.equal(h.storage.get("token"), "rejected-session");
});

test("the web app does not replace a session through the native development recovery", async () => {
    let calls = 0;
    const h = client(async () => {calls++; return json({message: "Invalid token"}, 401);});
    delete h.window.__GOODLANG_NATIVE__;
    await assert.rejects(h.api.callAccountInfoApi(), /Server error: 401/);
    assert.equal(calls, 1);
    assert.equal(h.storage.get("token"), "rejected-session");
});

test("a rejected replacement is not retried repeatedly", async () => {
    let signups = 0, requests = 0;
    const h = client(async (url) => {
        if (new URL(url).pathname === "/accounts/start") {signups++; return json({token: "also-rejected"}, 201);}
        requests++;
        return json({message: "Invalid token"}, 401);
    });
    await assert.rejects(h.api.callAccountInfoApi(), /Server error: 401/);
    assert.equal(signups, 1);
    assert.equal(requests, 2);
});

test("a login completed during recovery is retained", async () => {
    let finishSignup;
    const h = client(async (url, options) => {
        if (new URL(url).pathname === "/accounts/start") return await new Promise((resolve) => {finishSignup = () => resolve(json({token: "anonymous-session"}, 201));});
        return new Headers(options.headers).get("authorization") === "Bearer logged-in-session"
            ? json({status: "paid"}) : json({message: "Invalid token"}, 401);
    });
    const account = h.api.callAccountInfoApi();
    for (let attempt = 0; !finishSignup && attempt < 100; attempt++) await new Promise((resolve) => setTimeout(resolve, 1));
    assert.equal(typeof finishSignup, "function");
    h.storage.set("token", "logged-in-session");
    finishSignup();
    assert.equal((await account).status, "paid");
    assert.equal(h.storage.get("token"), "logged-in-session");
});

test("session recovery preserves the in-flight task and generates only one authorized exercise", async () => {
    let generations = 0, signups = 0;
    const h = client(async (url, options) => {
        if (new URL(url).pathname === "/accounts/start") {signups++; return json({token: "new-session"}, 201);}
        if (new Headers(options.headers).get("authorization") !== "Bearer new-session") return json({message: "Invalid token"}, 401);
        generations++;
        return json({allowed: true, textToTranslate: "Я вдома.", rules: ["TO_BE"]});
    });
    const task = await h.api.prefetchTrainingTask("session-recovery-task", () => h.api.callTranslateAPI({
        practice: {focus: "grammar", rule: "TO_BE"}, rules: ["TO_BE"], level: "A1",
    }));
    assert.equal(task?.textToTranslate, "Я вдома.");
    assert.equal(signups, 1);
    assert.equal(generations, 1);
});

test("billing errors retain the unavailable capability code and server message", async () => {
    const h=client(async()=>json({code:'BILLING_PORTAL_UNAVAILABLE',error:'Online billing is unavailable.'},400),'valid-session');
    await assert.rejects(h.api.callManageSubscriptionApi(),error=>error.code==='BILLING_PORTAL_UNAVAILABLE'&&error.status===400&&error.message==='Online billing is unavailable.');
});
