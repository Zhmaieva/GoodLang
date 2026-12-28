// Store addresses are supplied at build time after the apps are published.
export function appStoreLinks(env = import.meta.env) {
    const valid = (value, host) => {
        try {const url = new URL(value); return url.protocol === 'https:' && url.hostname === host && !url.username && !url.password ? url.href : null;}
        catch {return null;}
    };
    return {ios: valid(env.VITE_IOS_APP_URL, 'apps.apple.com'), android: valid(env.VITE_ANDROID_APP_URL, 'play.google.com')};
}
export function mobilePlatform(userAgent = '', maxTouchPoints = 0) {
    if (/android/i.test(userAgent)) return 'android';
    if (/iphone|ipad|ipod/i.test(userAgent) || /macintosh/i.test(userAgent) && maxTouchPoints > 1) return 'ios';
    return null;
}
