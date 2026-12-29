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

// Keep the panel independent of headers that can remount during page initialization.
const FIRST_VISIT_KEY = 'goodlang_get_app_dismissed_v1';
let shownThisVisit = false, panelOpen = false;
const panelListeners = new Set();
const notifyPanel = () => panelListeners.forEach(listener => listener());
export const subscribeAppDownloadPanel = listener => {panelListeners.add(listener); return () => panelListeners.delete(listener);};
export const isAppDownloadPanelOpen = () => panelOpen;
export function openAppDownloadPanel() {
    if (window.__GOODLANG_NATIVE__?.isNativeApp) return;
    shownThisVisit = true;
    panelOpen = true;
    notifyPanel();
}
export function closeAppDownloadPanel() {
    panelOpen = false;
    shownThisVisit = true;
    // Record a completed introduction only after the learner actually dismisses it.
    try {localStorage.setItem(FIRST_VISIT_KEY, 'dismissed');} catch { /* Storage is optional. */ }
    notifyPanel();
}
export function claimFirstAppDownloadVisit() {
    if (window.__GOODLANG_NATIVE__?.isNativeApp || shownThisVisit) return false;
    try {if (localStorage.getItem(FIRST_VISIT_KEY) === 'dismissed') return false;} catch {return false;}
    shownThisVisit = true;
    return true;
}
