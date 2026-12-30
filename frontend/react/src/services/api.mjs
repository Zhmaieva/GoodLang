import base64 from 'base-64';
export class ApiError extends Error {
    constructor(message, status = 0, data = {}) {super(message); this.name = 'ApiError'; this.status = status; this.data = data; this.code = data.code;}
}
export function createApiClient({baseUrl, session, fetchImpl = globalThis.fetch, timeout = 65000}) {
    const origin = new URL(baseUrl);
    if (!['https:', 'http:'].includes(origin.protocol) || !origin.hostname || origin.username || origin.password || /^[a-z]+:\/\/[^/?#]*@/i.test(baseUrl)) throw new Error('Invalid API address.');
    const base = baseUrl.replace(/\/$/, '');
    let initializing = null, recovering = null;
    async function token() {
        const saved = await session.get();
        if (saved?.token) return saved.token;
        if (!initializing) initializing = request('/accounts/start', {method: 'POST', body: {}, auth: false})
            .then(async data => {
                if (!data.token) throw new ApiError('Could not start your session.');
                // A sign-in may finish while anonymous initialization is in flight.
                const current = await session.get();
                if (!current?.token) await session.set({token: data.token, owner: current?.owner || `guest-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, anonymous: true});
                return (await session.get()).token;
            }).finally(() => {initializing = null;});
        return initializing;
    }
    async function request(path, {method = 'GET', body, signal, auth = true, recovered = false} = {}) {
        if (!path.startsWith('/') || path.startsWith('//')) throw new Error('Invalid API path.');
        const controller = new AbortController();
        const abort = () => controller.abort();
        signal?.addEventListener('abort', abort, {once: true});
        if (signal?.aborted) abort();
        let timedOut = false;
        const timer = setTimeout(() => {timedOut = true; abort();}, timeout);
        try {
            const bearer = auth ? await token() : null;
            if (controller.signal.aborted) throw Object.assign(new Error('Request cancelled.'), {name: 'AbortError'});
            const response = await fetchImpl(base + path, {method, signal: controller.signal,
                headers: {Accept: 'application/json', ...(body !== undefined && {'Content-Type': 'application/json'}),
                    ...(bearer && {Authorization: `Bearer ${bearer}`})}, ...(body !== undefined && {body: JSON.stringify(body)})});
            const data = await response.json().catch(() => ({}));
            if (!response.ok) {
                const current = auth && response.status === 401 ? await session.get() : null;
                if (!recovered && current?.anonymous && (data.message || data.error) === 'Invalid token') {
                    // The authentication middleware rejected the request before any AI work.
                    // Replace only guest credentials, retaining their local progress partition.
                    if (!recovering) recovering = (async () => {
                        const latest = await session.get();
                        if (latest?.token === bearer && latest.anonymous) await session.set({...latest, token: ''});
                        return token();
                    })().finally(() => {recovering = null;});
                    await recovering;
                    return await request(path, {method, body, signal: controller.signal, auth, recovered: true});
                }
                const message = response.status === 401 && !current?.anonymous
                    ? 'Your session expired. Log out from Profile and sign in again.'
                    : data.error || data.message || `Request failed (${response.status}).`;
                throw new ApiError(message, response.status, data);
            }
            return {...data, isSuccess: true};
        } catch (error) {
            if (timedOut) throw new ApiError('This is taking longer than expected. Check your connection and try again.', 0, {code: 'TIMEOUT'});
            if (error instanceof ApiError || error.name === 'AbortError') throw error;
            throw new ApiError('Could not connect to GoodLang. Check your internet connection and try again.');
        } finally {clearTimeout(timer); signal?.removeEventListener('abort', abort);}
    }
    return {request, token,
        practice: (body, options) => request('/translations/practice', {method: 'POST', body, ...options}),
        campaign: (body, options) => request('/translations/campaign', {method: 'POST', body, ...options}),
        account: () => request('/accounts/info'),
        vocabularyTranslations: (body, options) => request('/vocabulary/translations', {method: 'POST', body, ...options}),
        sendCode: body => request('/accounts/send-code', {method: 'POST', body}),
        verifyCode: body => request('/accounts/verify-code', {method: 'POST', body}),
        sync: (body, options) => request('/data-sync', {method: 'POST', body, ...options}),
        managePlan: () => request('/payments/manage'),
        subscribe: body => request('/payments/create-checkout-session', {method: 'POST', body: {...body, client: 'native'}}),
        checkoutStatus: id => request(`/payments/checkout-status?session_id=${encodeURIComponent(id)}`),
        appleProduct: () => request('/payments/apple/product'),
        appleIntent: body => request('/payments/apple/intent', {method:'POST',body}),
        appleVerify: body => request('/payments/apple/verify', {method:'POST',body}),
    };
}

// Claims only name the local progress partition. The server verifies all authentication.
export function accountStorageOwner(token, fallback) {
    try {
        const parts = String(token).split('.');
        if (parts.length !== 3) return fallback;
        const claims = JSON.parse(base64.decode(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
        const id = String(claims.id ?? '');
        return /^[a-z0-9_.:-]{1,160}$/i.test(id) ? `account:${id}` : fallback;
    } catch {return fallback;}
}
