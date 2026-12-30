import {campaignPurchaseEventName} from './campaignAttribution.mjs';

// No native SDK is loaded or initialized before tracking authorization.
export function createMetaAnalytics({enabled, loadSdk, permissions, warn = () => {}}) {
    let started = false, pending = null, sdk, initialized = false;
    async function update(requestPermission) {
        if (!enabled) return false;
        if (pending) return pending;
        pending = (async () => {
            try {
                let {status} = await permissions.get();
                if (status === 'undetermined' && requestPermission) ({status} = await permissions.request());
                const authorized = status === 'granted';
                if (!authorized && !sdk) return false;
                sdk ||= loadSdk();
                const {Settings} = sdk;
                await Settings.setAdvertiserTrackingEnabled(authorized);
                Settings.setAdvertiserIDCollectionEnabled(authorized);
                Settings.setAutoLogAppEventsEnabled(authorized);
                if (authorized && !initialized) {
                    Settings.initializeSDK();
                    initialized = true;
                }
                return authorized;
            } catch {
                warn('Meta analytics could not initialize; the app will continue without analytics.');
                return false;
            }
        })();
        try {return await pending;} finally {pending = null;}
    }
    return {
        start() {started = true; return update(true);},
        refresh() {return started ? update(false) : Promise.resolve(false);},
        async trackPurchase(purchase, {sentenceOnly = false} = {}) {
            if (!started || !purchase || !/^(cs_[A-Za-z0-9_]+|apple_(Production|Sandbox)_\d+)$/.test(purchase.id)
                || !Number.isFinite(purchase.amount) || purchase.amount <= 0 || !/^[A-Z]{3}$/.test(purchase.currency)) return false;
            const sentenceEvent = campaignPurchaseEventName(purchase.sentenceId);
            if (sentenceOnly && !sentenceEvent) return false;
            if (!await update(false)) return false;
            try {
                const params = {fb_order_id: purchase.id, fb_content_type: 'subscription', fb_content_id: 'goodlang_monthly',
                    ...(sentenceEvent && {campaign_sentence_id: purchase.sentenceId})};
                if (sentenceOnly) {
                    // This is a conversion count, not a second revenue event.
                    sdk.AppEventsLogger.logEvent(sentenceEvent, params);
                } else sdk.AppEventsLogger.logPurchase(purchase.amount, purchase.currency, params);
                return true; // Accepted into the SDK queue; not a delivery acknowledgment.
            } catch {
                warn('Meta purchase analytics could not queue the event; it will be retried.');
                return false;
            }
        },
    };
}
