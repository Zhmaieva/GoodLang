import {campaignPurchaseEventName} from './campaignAttribution.mjs';

const attributionWindow = 30 * 24 * 60 * 60 * 1000;
export function createSubscriptionAnalytics({store, prefix, getOwner, checkoutStatus, analytics, now = Date.now, warn = () => {}}) {
    let tail = Promise.resolve(), refreshing = null;
    function serial(job) {
        const result = tail.then(job).catch(() => {warn('Subscription analytics is temporarily unavailable.'); return false;});
        tail = result; return result;
    }
    const read = async key => JSON.parse(await store.getItem(key) || 'null');
    async function campaign() {
        const saved = await read(`${prefix}:entry`);
        return saved && now() >= saved.at && now() - saved.at <= attributionWindow && campaignPurchaseEventName(saved.id) ? saved.id : null;
    }
    return {
        recordEntry(id) {return serial(async () => {
            if (!campaignPurchaseEventName(id)) return false;
            await store.setItem(`${prefix}:entry`, JSON.stringify({id, at: now()})); return true;
        });},
        campaign() {return serial(campaign);},
        rememberApplePurchase(purchase) {return serial(async () => {
            if (!/^apple_(Production|Sandbox)_\d+$/.test(purchase?.id)) return false;
            const owner = await getOwner(); if (!owner) return false;
            const key = `${prefix}:purchases:${owner}`, entries = await read(key) || [];
            if (!entries.some(entry => entry.id === purchase.id)) {
                // Meta's native SDK automatically records StoreKit purchases.
                // Only queue the sentence companion; do not record revenue twice.
                entries.push({id:purchase.id,purchase,purchaseLogged:true});
                await store.setItem(key,JSON.stringify(entries));
            }
            return true;
        });},
        remember(id) {return serial(async () => {
            if (!/^cs_[A-Za-z0-9_]+$/.test(id)) return false;
            const owner = await getOwner(); if (!owner) return false;
            const key = `${prefix}:purchases:${owner}`, entries = await read(key) || [];
            if (!entries.some(entry => entry.id === id)) {
                entries.push({id}); await store.setItem(key, JSON.stringify(entries));
            }
            return true;
        });},
        refresh() {
            if (refreshing) return refreshing;
            refreshing = (async () => {
                const owner = await getOwner(); if (!owner) return false;
                const key = `${prefix}:purchases:${owner}`, entries = await serial(async () => await read(key) || []);
                if (!entries) return false;
                for (const entry of entries) {
                    if (entry.done) continue;
                    // Stripe requests run outside the storage queue so analytics never
                    // delays creating/opening another checkout. Merge into fresh state
                    // when saving to preserve checkouts added while a request is in flight.
                    const save = () => serial(async () => {
                        const latest = await read(key) || [], index = latest.findIndex(item => item.id === entry.id);
                        if (index < 0) return false;
                        latest[index] = entry; await store.setItem(key, JSON.stringify(latest)); return true;
                    });
                    try {
                        if (!entry.purchase) {
                            const result = await checkoutStatus(entry.id);
                            if (await getOwner() !== owner) return false;
                            if (['expired', 'no_payment'].includes(result.status)) {entry.done = true; await save(); continue;}
                            if (result.status !== 'paid' || result.purchase?.id !== entry.id) continue;
                            entry.purchase = result.purchase; if (!await save()) continue;
                        }
                        if (await getOwner() !== owner) return false;
                        if (!entry.purchaseLogged) {
                            if (!await analytics.trackPurchase(entry.purchase)) continue;
                            entry.purchaseLogged = true; if (!await save()) continue;
                        }
                        if (await getOwner() !== owner) return false;
                        if (!entry.sentenceLogged && campaignPurchaseEventName(entry.purchase.sentenceId)) {
                            if (!await analytics.trackPurchase(entry.purchase, {sentenceOnly: true})) continue;
                            entry.sentenceLogged = true; await save();
                        }
                        entry.done = true; await save();
                    } catch (error) {
                        if (['INVALID_CHECKOUT_SESSION', 'CHECKOUT_NOT_FOUND'].includes(error.code)) {entry.done = true; await save();}
                        // Network/SDK failures stay pending for a later foreground or launch.
                    }
                }
                return true;
            })().catch(() => {warn('Subscription analytics is temporarily unavailable.'); return false;})
                .finally(() => {refreshing = null;});
            return refreshing;
        },
    };
}
