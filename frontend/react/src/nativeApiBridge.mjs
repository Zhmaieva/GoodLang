export function isLocalApiBaseUrl(value) {
    try {
        const url = new URL(value);
        const parts = url.hostname.split(".").map(Number);
        const localHost = url.hostname === "localhost" || (/^\d+\.\d+\.\d+\.\d+$/.test(url.hostname)
            && parts.every((part) => part >= 0 && part <= 255)
            && (parts[0] === 10 || parts[0] === 127 || (parts[0] === 192 && parts[1] === 168)
                || (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31)));
        return url.protocol === "http:" && !url.username && !url.password && localHost;
    } catch {
        return false;
    }
}

export function createNativeApiBridge({apiBaseUrl, onResponse, fetchImpl = globalThis.fetch}) {
    const base = isLocalApiBaseUrl(apiBaseUrl) ? new URL(apiBaseUrl) : null;
    const pending = new Map();
    const matchesApi = (value) => {
        try {
            const url = new URL(value);
            return base && url.origin === base.origin && !url.username && !url.password
                && (url.pathname === base.pathname || url.pathname.startsWith(base.pathname.replace(/\/$/, "") + "/"));
        } catch {
            return false;
        }
    };

    async function run(message) {
        const {id, request} = message;
        if (typeof id !== "string" || !id || pending.has(id)) return;
        if (!matchesApi(request?.url)) {
            onResponse({id, error: "The request does not match the local API address."});
            return;
        }
        const controller = new AbortController();
        pending.set(id, controller);
        try {
            const response = await fetchImpl(request.url, {
                method: request.method,
                headers: request.headers,
                body: request.body ?? undefined,
                credentials: request.credentials === "include" ? "include" : "omit",
                signal: controller.signal,
            });
            const headers = {};
            response.headers.forEach((value, key) => { headers[key] = value; });
            const type = response.headers.get("content-type") || "";
            const binary = type && !/^(?:text\/|application\/(?:[\w.+-]*json|[\w.+-]*xml|javascript|x-www-form-urlencoded))/i.test(type);
            const body = binary ? Array.from(new Uint8Array(await response.arrayBuffer())) : await response.text();
            if (!controller.signal.aborted) onResponse({id, status: response.status, headers, body});
        } catch (error) {
            if (!controller.signal.aborted) onResponse({id, error: error?.message || "Could not reach the local API."});
        } finally {
            if (pending.get(id) === controller) pending.delete(id);
        }
    }

    return {
        handleMessage(message) {
            if (!base) return false;
            if (message?.type === "goodlang:api-cancel") {
                pending.get(message.id)?.abort();
                return true;
            }
            if (message?.type !== "goodlang:api-request") return false;
            void run(message);
            return true;
        },
        cancelAll() {
            for (const controller of pending.values()) controller.abort();
            pending.clear();
        },
    };
}

// Serialized into the embedded document before its application starts.
// Keep this function self-contained: it runs in the WebView, not React Native.
export function installWebViewApiBridge(apiBaseUrl) {
    if (!apiBaseUrl || !window.ReactNativeWebView || typeof window.fetch !== "function") return;
    const base = new URL(apiBaseUrl);
    const directFetch = window.fetch.bind(window);
    const pending = new Map();
    const session = Date.now().toString(36) + Math.random().toString(36).slice(2);
    let sequence = 0;
    const post = (message) => window.ReactNativeWebView.postMessage(JSON.stringify(message));
    const complete = (id, settle) => {
        const entry = pending.get(id);
        if (!entry) return;
        pending.delete(id);
        clearTimeout(entry.timer);
        entry.signal.removeEventListener("abort", entry.abort);
        settle(entry);
    };
    window.__GOODLANG_API_BRIDGE_RESULT__ = (message) => {
        complete(message.id, ({resolve, reject}) => {
            if (message.error) return reject(new TypeError(message.error));
            try {
                const body = [204, 205, 304].includes(message.status) ? null
                    : Array.isArray(message.body) ? new Uint8Array(message.body) : message.body;
                resolve(new Response(body, {status: message.status, headers: message.headers}));
            } catch (error) {
                reject(error);
            }
        });
    };
    window.fetch = function (input, options) {
        let url;
        try {
            url = new URL(typeof input === "string" || input instanceof URL ? input : input.url, window.location.href);
        } catch {
            return directFetch(input, options);
        }
        const prefix = base.pathname.replace(/\/$/, "") + "/";
        if (url.origin !== base.origin || !(url.pathname === base.pathname || url.pathname.startsWith(prefix))) {
            return directFetch(input, options);
        }
        let request;
        try { request = new Request(input, options); }
        catch (error) { return Promise.reject(error); }
        if (request.signal.aborted) return Promise.reject(request.signal.reason || new DOMException("Aborted", "AbortError"));
        const id = session + ":" + (++sequence);
        return new Promise((resolve, reject) => {
            const abort = () => {
                complete(id, (entry) => entry.reject(request.signal.reason || new DOMException("Aborted", "AbortError")));
                post({type: "goodlang:api-cancel", id});
            };
            const timer = setTimeout(() => {
                complete(id, (entry) => entry.reject(new TypeError("The local API request timed out.")));
                post({type: "goodlang:api-cancel", id});
            }, 120000);
            pending.set(id, {resolve, reject, signal: request.signal, abort, timer});
            request.signal.addEventListener("abort", abort, {once: true});
            Promise.resolve().then(() => ["GET", "HEAD"].includes(request.method) ? null : request.text()).then((body) => {
                if (!pending.has(id)) return;
                post({type: "goodlang:api-request", id, request: {
                    url: url.href, method: request.method,
                    headers: Object.fromEntries(request.headers.entries()), body,
                    credentials: request.credentials,
                }});
            }).catch((error) => complete(id, (entry) => entry.reject(error)));
        });
    };
}
