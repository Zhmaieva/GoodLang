import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import {createRequire} from "node:module";
import {createNativeApiBridge, installWebViewApiBridge, isLocalApiBaseUrl} from "../src/nativeApiBridge.mjs";
import {addNativeContext} from "../src/embeddedApp.mjs";

const api = "http://192.168.0.15:3000";

function harness(fetchImpl, {apiBaseUrl = api, compiledInstaller = null} = {}) {
    const messages = [];
    const responses = [];
    const direct = [];
    const window = {
        location: {href: "https://goodlang.app/trainer"},
        fetch: async (...args) => { direct.push(args); return new Response("direct"); },
        history: {replaceState() {}},
    };
    const native = createNativeApiBridge({apiBaseUrl, fetchImpl, onResponse: (message) => {
        responses.push(message);
        window.__GOODLANG_API_BRIDGE_RESULT__(message);
    }});
    window.ReactNativeWebView = {postMessage: (text) => {
        const message = JSON.parse(text);
        messages.push(message);
        native.handleMessage(message);
    }};
    const html = addNativeContext("<head></head>", {apiBaseUrl, safeAreaInsets: {bottom: 0}});
    const script = compiledInstaller ? `(${compiledInstaller.toString()})(${JSON.stringify(apiBaseUrl)})`
        : html.match(/<script>([\s\S]*?)<\/script>/)[1];
    vm.runInNewContext(script, {window, URL, Request, Response, Uint8Array, DOMException, setTimeout, clearTimeout,
        document: {documentElement: {classList: {add() {}}, style: {setProperty() {}}}}});
    return {window, native, messages, responses, direct};
}

test("only local HTTP development APIs enable native transport", () => {
    for (const host of ["192.168.0.15", "10.0.1.2", "172.16.0.1", "172.31.255.1", "127.0.0.1", "localhost"]) {
        assert.equal(isLocalApiBaseUrl(`http://${host}:3000`), true, host);
    }
    for (const value of ["https://api.goodlang.app", "https://192.168.0.15:3000", "http://192.168.evil.test", "http://10.example.com", "http://172.32.0.1", "http://8.8.8.8", "http://user:pass@192.168.0.15:3000", null, "invalid"]) {
        assert.equal(isLocalApiBaseUrl(value), false, String(value));
    }
});

test("the actual embedded bootstrap forwards a practice POST with its authorization and JSON intact", async () => {
    const calls = [];
    const h = harness(async (url, options) => {
        calls.push({url, options});
        return new Response(JSON.stringify({textToTranslate: "Я читаю книжку.", exercise: {variantId: "affirmative"}}), {
            status: 200, headers: {"content-type": "application/json", "x-request-id": "fixture-id"},
        });
    });
    const body = JSON.stringify({practice: {focus: "grammar", rule: "PRESENT_SIMPLE_FREQ", variantId: "affirmative"}});
    const response = await h.window.fetch(api + "/translations/practice", {method: "POST",
        headers: {Authorization: "Bearer fixture-token", "Content-Type": "application/json"}, body});
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, api + "/translations/practice");
    assert.equal(calls[0].options.method, "POST");
    assert.equal(calls[0].options.headers.authorization, "Bearer fixture-token");
    assert.equal(calls[0].options.body, body);
    assert.equal(calls[0].options.credentials, "omit");
    assert.equal(response.headers.get("x-request-id"), "fixture-id");
    assert.equal((await response.clone().json()).textToTranslate, "Я читаю книжку.");
    assert.equal((await response.json()).exercise.variantId, "affirmative");
    assert.equal(h.direct.length, 0);
});

test("authentication, quota and server errors retain their HTTP status and body", async () => {
    for (const status of [401, 429, 500, 503]) {
        let calls = 0;
        const h = harness(async () => {
            calls++;
            return new Response(JSON.stringify({message: "fixture error", code: "fixture_code"}), {status,
                headers: {"content-type": "application/json"}});
        });
        const response = await h.window.fetch(api + "/translations/practice", {method: "POST", body: "{}"});
        assert.equal(response.status, status);
        assert.equal(response.ok, false);
        assert.equal((await response.json()).code, "fixture_code");
        assert.equal(calls, 1, "transport must not silently retry model requests");
    }
});

test("GET, empty responses and PDF bytes retain fetch response behavior", async () => {
    const bytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0, 0xff]);
    const h = harness(async (url, options) => {
        assert.equal(options.body, undefined);
        return url.endsWith("/empty") ? new Response(null, {status: 204})
            : new Response(bytes, {headers: {"content-type": "application/pdf"}});
    });
    assert.equal(await (await h.window.fetch(api + "/empty")).text(), "");
    const pdf = await h.window.fetch(new Request(api + "/files/pdf/example"));
    assert.deepEqual(new Uint8Array(await pdf.arrayBuffer()), bytes);
});

test("HTTPS and other hosts keep the regular WebView fetch", async () => {
    const h = harness(() => assert.fail("Unrelated requests must not use native transport"));
    for (const url of ["https://api.goodlang.app/accounts/info", "https://goodlang.app/image.png", "http://192.168.0.16:3000/health/", "http://192.168.0.15:4000/health/", "http://192.168.0.15.evil.test:3000/health/"]) {
        assert.equal(await (await h.window.fetch(url)).text(), "direct");
    }
    assert.equal(h.direct.length, 5);
    assert.equal(h.messages.length, 0);
});

test("native code rejects messages outside the configured API even when the WebView check is bypassed", async () => {
    const responses = [];
    const bridge = createNativeApiBridge({apiBaseUrl: api + "/api", fetchImpl: () => assert.fail("Invalid origin"),
        onResponse: (message) => responses.push(message)});
    for (const url of ["https://example.com", api + "/other", api + "/apievil", "http://user:pass@192.168.0.15:3000/api/test"]) {
        assert.equal(bridge.handleMessage({type: "goodlang:api-request", id: url, request: {url}}), true);
    }
    assert.equal(responses.length, 4);
    assert.ok(responses.every((response) => response.error));
    assert.equal(createNativeApiBridge({apiBaseUrl: "https://api.goodlang.app"}).handleMessage({type: "goodlang:api-request"}), false);
});

test("an already aborted request never reaches native networking", async () => {
    const h = harness(() => assert.fail("Aborted request"));
    const controller = new AbortController();
    controller.abort();
    await assert.rejects(h.window.fetch(api + "/translations/practice", {signal: controller.signal}), {name: "AbortError"});
    assert.equal(h.messages.length, 0);
});

test("cancelling fetch aborts the native request and ignores its eventual result", async () => {
    let nativeSignal;
    const h = harness(async (_url, options) => {
        nativeSignal = options.signal;
        return await new Promise((_resolve, reject) => nativeSignal.addEventListener("abort", () => reject(new Error("aborted"))));
    });
    const controller = new AbortController();
    const request = h.window.fetch(api + "/translations/practice", {method: "POST", body: "{}", signal: controller.signal});
    const rejected = assert.rejects(request, {name: "AbortError"});
    await new Promise(setImmediate);
    controller.abort();
    await rejected;
    assert.equal(nativeSignal.aborted, true);
    assert.equal(h.messages.at(-1).type, "goodlang:api-cancel");
    assert.equal(h.responses.length, 0);
});

test("concurrent requests resolve to their own response even when completion order differs", async () => {
    let releaseFirst;
    const h = harness(async (url) => {
        if (url.endsWith("/first")) await new Promise((resolve) => { releaseFirst = resolve; });
        return new Response(url.split("/").at(-1));
    });
    const first = h.window.fetch(api + "/first");
    const second = h.window.fetch(api + "/second");
    assert.equal(await (await second).text(), "second");
    releaseFirst();
    assert.equal(await (await first).text(), "first");
});

test("native connection failures remain network errors", async () => {
    const h = harness(async () => { throw new Error("Network request failed"); });
    await assert.rejects(h.window.fetch(api + "/accounts/info"), {name: "TypeError", message: "Network request failed"});
});

test("reloading the embedded document cancels all native requests without publishing stale responses", async () => {
    const signals = [];
    const responses = [];
    const bridge = createNativeApiBridge({apiBaseUrl: api, onResponse: (response) => responses.push(response),
        fetchImpl: async (_url, {signal}) => {
            signals.push(signal);
            return await new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(new Error("cancelled"))));
        }});
    for (const id of ["old-document:1", "old-document:2"]) {
        bridge.handleMessage({type: "goodlang:api-request", id, request: {url: api + "/accounts/info", method: "GET"}});
    }
    bridge.cancelAll();
    await new Promise(setImmediate);
    assert.equal(signals.length, 2);
    assert.ok(signals.every((signal) => signal.aborted));
    assert.equal(responses.length, 0);
});

test("bootstrap without a local API or native wrapper leaves fetch intact", () => {
    const fetch = () => {};
    const window = {fetch};
    vm.runInNewContext(`(${installWebViewApiBridge.toString()})(null)`, {window});
    assert.equal(window.fetch, fetch);
    vm.runInNewContext(`(${installWebViewApiBridge.toString()})(${JSON.stringify(api)})`, {window});
    assert.equal(window.fetch, fetch);
});

test("the installer remains self-contained after Expo's Metro/Babel transforms", async () => {
    const require = createRequire(import.meta.url);
    const babel = require("@babel/core");
    const result = babel.transformFileSync(new URL("../src/nativeApiBridge.mjs", import.meta.url).pathname, {
        babelrc: false, configFile: false, presets: [require.resolve("babel-preset-expo")],
        caller: {name: "metro", platform: "ios", supportsStaticESM: false}, sourceType: "module",
    });
    const exports = {};
    vm.runInNewContext(result.code, {exports, require});
    const h = harness(async () => new Response('{"message":"healthy"}', {headers: {"content-type": "application/json"}}), {
        compiledInstaller: exports.installWebViewApiBridge,
    });
    const response = await h.window.fetch(api + "/health/", {method: "POST", body: "{}"});
    assert.equal((await response.json()).message, "healthy");
    assert.equal(h.direct.length, 0);
});

test("the actual document installs the bridge when Hermes cannot stringify functions", async () => {
    const original = Object.getOwnPropertyDescriptor(Function.prototype, "toString");
    let h;
    try {
        Object.defineProperty(Function.prototype, "toString", {configurable: true, value() {
            return "function installWebViewApiBridge(a0) { [bytecode] }";
        }});
        h = harness(async () => new Response('{"message":"healthy"}', {headers: {"content-type": "application/json"}}));
    } finally {
        Object.defineProperty(Function.prototype, "toString", original);
    }
    assert.equal(typeof h.window.__GOODLANG_API_BRIDGE_RESULT__, "function");
    const response = await h.window.fetch(api + "/health/");
    assert.equal((await response.json()).message, "healthy");
    assert.equal(h.direct.length, 0);
});
