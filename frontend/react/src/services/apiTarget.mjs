const PRODUCTION_API = 'https://api.goodlang.app';
export function isReleaseApiAllowed(baseUrl, allowLocalHttpApi = false) {
    return baseUrl.startsWith('https://') || (allowLocalHttpApi && baseUrl === 'http://192.168.18.9:3000');
}
export function resolveApiTarget({development, configured = PRODUCTION_API, autoLocal = true, hostUri, platform} = {}) {
    if (!development || !autoLocal || !hostUri) return configured;
    const host = String(hostUri).replace(/^[a-z]+:\/\//i, '').split(/[/:]/)[0];
    const local = /^(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/.test(host);
    if (!local) return configured;
    const address = platform === 'android' && /^(localhost|127\.0\.0\.1)$/.test(host) ? '10.0.2.2' : host;
    return `http://${address}:3000`;
}
