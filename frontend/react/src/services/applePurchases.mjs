// StoreKit is event-based: interrupted purchases are verified again on launch.
// Signed purchase tokens stay in memory/StoreKit and are never saved in app storage.
export function createApplePurchases({enabled, loadStore, api, credentials, onVerified = async () => {},
    rememberReceipt = async () => {}, warn = () => {}}) {
    let store, connecting, catalog, waiting, recovering, manualRestore = false;
    const processing = new Map();
    const offers = () => catalog?.products || (catalog?.productId ? [{...catalog, plan: 'monthly', billingPeriod: 'month'}] : []);
    const supported = id => (catalog?.restoreProductIds || offers().map(item => item.productId)).includes(id);
    async function signedIn() {
        const user = await credentials();
        if (!user || user.anonymous || !user.owner) throw new Error('Sign in before using App Store subscriptions.');
        return user;
    }
    function settle(error, result) {
        if (!waiting) return;
        const current = waiting; waiting = null;
        if (error) current.reject(error); else current.resolve(result);
    }
    async function receive(purchase, {restoring = false} = {}) {
        if (!supported(purchase.productId)) return;
        if (purchase.purchaseState === 'pending') {settle(null,{pending:true}); return;}
        if (purchase.purchaseState !== 'purchased' || !purchase.purchaseToken) return;
        const user = await signedIn(), key = `${user.owner}:${purchase.id}`;
        if (processing.has(key)) return processing.get(key);
        const job = (async () => {
            const result = await api.verify({signedTransactionInfo:purchase.purchaseToken});
            if (!result.verified) throw new Error('The App Store purchase has not been verified yet. Try restoring purchases.');
            const currentPurchase = purchase.appAccountToken && waiting?.token === purchase.appAccountToken;
            if ((!restoring || currentPurchase) && result.receipt) {
                try {await rememberReceipt(result.receipt);} catch {warn('Purchase analytics will be retried later.');}
            }
            await store.finishTransaction({purchase,isConsumable:false});
            await onVerified();
            if (!purchase.appAccountToken || waiting?.token === purchase.appAccountToken) {
                if (result.newStatus === 'free') settle(new Error('Apple verified the purchase, but the subscription is not active. Try restoring purchases or contact support.'));
                else settle(null,{verified:true});
            }
            return result;
        })();
        processing.set(key,job);
        try {return await job;} finally {processing.delete(key);}
    }
    async function connect() {
        if (!enabled) throw new Error('App Store subscriptions require an installed iOS build.');
        if (connecting) return connecting;
        connecting = (async () => {
            catalog = await api.product();
            if (!offers().length || offers().some(item => !item.productId || !Number.isFinite(item.usdPrice))) throw new Error('App Store subscription configuration is unavailable.');
            if (!store) {
                store = loadStore();
                store.purchaseUpdatedListener(purchase => {void receive(purchase,{restoring:manualRestore}).catch(error => {
                    if (!purchase.appAccountToken || waiting?.token === purchase.appAccountToken) {
                        settle(new Error(error.message || 'Purchase verification failed. Try restoring purchases.'));
                    }
                    warn('An App Store purchase is waiting for server verification.');
                });});
                store.purchaseErrorListener(error => {
                    if (error.code === 'user-cancelled') settle(null,{cancelled:true});
                    else if (error.code === 'deferred-payment') settle(null,{pending:true});
                    else settle(new Error('The App Store could not complete the purchase. Please try again.'));
                });
            }
            if (!await store.initConnection()) throw new Error('Could not connect to the App Store.');
        })();
        try {await connecting;} catch (error) {connecting = null; throw error;}
    }
    async function product(plan = 'monthly') {
        await connect();
        const offer = offers().find(item => item.plan === plan);
        if (!offer) throw new Error('This App Store subscription is not available yet.');
        const items = await store.fetchProducts({skus:[offer.productId],type:'subs'});
        const item = items?.find(item => item.id === offer.productId);
        if (!item?.displayPrice || !Number.isFinite(Number(item.price))
            || item.subscriptionPeriodUnitIOS !== offer.billingPeriod || Number(item.subscriptionPeriodNumberIOS) !== 1) {
            throw new Error(`The ${plan} App Store subscription is not available yet.`);
        }
        if (item.currency === 'USD' && Math.abs(Number(item.price) - offer.usdPrice) > 0.001) {
            throw new Error('The App Store subscription price is not configured correctly.');
        }
        return {productId:item.id,displayPrice:item.displayPrice,currency:item.currency,price:item.price};
    }
    return {product,
        async buy(campaignSentenceId, plan = 'monthly') {
            if (waiting) throw new Error('An App Store purchase is already in progress.');
            const user = await signedIn(); const selected = await product(plan);
            const intent = await api.intent({campaignSentenceId, plan});
            if ((await signedIn()).owner !== user.owner) throw new Error('Your account changed. Please try again.');
            return new Promise((resolve,reject) => {
                waiting = {resolve,reject,token:intent.appAccountToken};
                void Promise.resolve().then(() => store.requestPurchase({type:'subs',request:{apple:{sku:selected.productId,
                    appAccountToken:intent.appAccountToken,andDangerouslyFinishTransactionAutomatically:false}}}))
                    .catch(error => {
                        if (waiting?.token !== intent.appAccountToken) return;
                        if (error.code === 'user-cancelled') settle(null,{cancelled:true});
                        else if (error.code === 'deferred-payment') settle(null,{pending:true});
                        else settle(new Error('The App Store could not start the purchase. Please try again.'));
                    });
            });
        },
        async restore() {
            await signedIn(); await connect(); manualRestore = true;
            try {
                await store.restorePurchases();
                const purchases = await store.getAvailablePurchases({onlyIncludeActiveItemsIOS:true,alsoPublishToEventListenerIOS:false});
                let restored = false;
                for (const purchase of purchases) if (supported(purchase.productId)) {
                    const result = await receive(purchase,{restoring:true});
                    restored ||= ['paid','attention'].includes(result?.newStatus);
                }
                await onVerified(); return {restored};
            } finally {manualRestore = false;}
        },
        async resume() {
            if (!enabled) return;
            const user = await credentials(); if (!user || user.anonymous || recovering) return;
            recovering = (async () => {
                await connect();
                const purchases = await store.getAvailablePurchases({onlyIncludeActiveItemsIOS:true,alsoPublishToEventListenerIOS:false});
                for (const purchase of purchases) if (supported(purchase.productId)) await receive(purchase,{restoring:true});
            })().catch(() => warn('App Store subscription recovery is temporarily unavailable.'));
            try {await recovering;} finally {recovering = null;}
        },
        async manage() {
            if (!enabled) throw new Error('Subscription management requires an installed iOS build.');
            await (store || loadStore()).deepLinkToSubscriptions();
        },
    };
}
