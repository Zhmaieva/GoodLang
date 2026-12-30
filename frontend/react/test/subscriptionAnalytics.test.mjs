import test from 'node:test';
import assert from 'node:assert/strict';
import {createSubscriptionAnalytics} from '../src/services/subscriptionAnalytics.mjs';
import {campaignPurchaseEvents} from '../src/services/campaignAttribution.mjs';

function fixture() {
    const saved = new Map(), logged = [], checked = [];
    let owner = 'member', now = 1000, result = {status: 'pending'}, allow = true, failSentence = false, waiting, error;
    const store = {getItem: async key => saved.get(key), setItem: async (key,value) => {saved.set(key,value);}};
    const options = {store, prefix: 'test', getOwner: async () => owner, now: () => now,
        checkoutStatus: async id => {checked.push(id); if (waiting) await waiting; if (error) throw error; return result;},
        analytics: {trackPurchase: async (purchase, options = {}) => {
            if (!allow || (failSentence && options.sentenceOnly)) return false;
            logged.push({purchase, ...options}); return true;
        }}};
    let tracker = createSubscriptionAnalytics(options);
    return {get tracker() {return tracker;}, logged, checked,
        paid(sentenceId = 'phone-battery') {result = {status: 'paid', purchase: {id: 'cs_test_paid', amount: 9.99, currency: 'USD', sentenceId}};},
        result(value) {result = value;}, owner(value) {owner = value;}, time(value) {now = value;},
        error(value) {error = value;},
        allow(value) {allow = value;}, failSentence(value) {failSentence = value;},
        hold() {let release; waiting = new Promise(resolve => {release = resolve;}); return () => {waiting = null; release();};},
        restart() {tracker = createSubscriptionAnalytics(options);}};
}
test('only known sentences get unique Meta-compatible conversion event names', () => {
    assert.ok(Object.keys(campaignPurchaseEvents).length > 1);
    const events = Object.values(campaignPurchaseEvents);
    assert.equal(new Set(events).size, events.length);
    for (const event of events) assert.match(event, /^[A-Za-z][A-Za-z0-9_]{0,39}$/);
    assert.equal(campaignPurchaseEvents['phone-battery'], 'purchase_sentence_phone_battery');
});
test('last direct campaign entry survives restart and expires after 30 days', async () => {
    const f = fixture();
    await f.tracker.recordEntry('phone-battery'); f.restart();
    assert.equal(await f.tracker.campaign(), 'phone-battery');
    await f.tracker.recordEntry('kettle'); await f.tracker.recordEntry('invalid');
    assert.equal(await f.tracker.campaign(), 'kettle');
    f.time(1000 + 31 * 86400000); assert.equal(await f.tracker.campaign(), null);
});
test('pending payment emits nothing; paid checkout emits generic and sentence events only once across restarts', async () => {
    const f = fixture(); await f.tracker.remember('cs_test_paid');
    await f.tracker.refresh(); assert.equal(f.logged.length, 0);
    f.paid(); await f.tracker.recordEntry('kettle'); // Checkout's server snapshot remains phone-battery.
    await Promise.all([f.tracker.refresh(), f.tracker.refresh()]);
    assert.equal(f.logged.length, 2);
    assert.equal(f.logged[0].purchase.sentenceId, 'phone-battery');
    assert.equal(f.logged[1].sentenceOnly, true);
    f.restart(); await f.tracker.remember('cs_test_paid'); await f.tracker.refresh();
    assert.equal(f.logged.length, 2);
});
test('retrying sentence attribution does not repeat the generic purchase or contact Stripe again', async () => {
    const f = fixture(); f.paid(); f.failSentence(true);
    await f.tracker.remember('cs_test_paid'); await f.tracker.refresh();
    assert.equal(f.logged.length, 1); f.restart(); f.failSentence(false);
    await f.tracker.refresh(); assert.equal(f.logged.length, 2); assert.equal(f.checked.length, 1);
});
test('direct subscriptions emit only the generic purchase and declined consent can retry later', async () => {
    const f = fixture(); f.paid(null); f.allow(false);
    await f.tracker.remember('cs_test_paid'); await f.tracker.refresh(); assert.equal(f.logged.length, 0);
    f.allow(true); await f.tracker.refresh(); assert.equal(f.logged.length, 1);
});
test('checkout queues are isolated by account and discarded expired sessions never log', async () => {
    const f = fixture(); await f.tracker.remember('cs_test_paid'); f.paid(); f.owner('other');
    await f.tracker.refresh(); assert.equal(f.checked.length, 0); assert.equal(f.logged.length, 0);
    f.owner('member'); f.result({status: 'expired'}); await f.tracker.refresh();
    f.paid(); await f.tracker.refresh(); assert.equal(f.logged.length, 0);
});
test('slow payment checks do not delay another checkout or overwrite its saved pending entry', async () => {
    const f = fixture(); f.paid(); await f.tracker.remember('cs_test_paid');
    const release = f.hold(), refresh = f.tracker.refresh();
    while (!f.checked.length) await new Promise(resolve => setImmediate(resolve));
    assert.equal(await f.tracker.remember('cs_test_second'), true);
    assert.equal(await f.tracker.campaign(), null);
    release(); await refresh; f.restart();
    await f.tracker.refresh();
    assert.ok(f.checked.includes('cs_test_second'), 'The newly queued checkout survives saving the first receipt');
});
test('signing out while Stripe verification is in flight never emits the previous account purchase', async () => {
    const f = fixture(); f.paid(); await f.tracker.remember('cs_test_paid');
    const release = f.hold(), refresh = f.tracker.refresh();
    while (!f.checked.length) await new Promise(resolve => setImmediate(resolve));
    f.owner('other'); release(); await refresh; assert.equal(f.logged.length, 0);
});
test('an undeployed backend or temporary verification error leaves purchases queued for retry', async () => {
    const f = fixture(); f.paid(); await f.tracker.remember('cs_test_paid');
    f.error(Object.assign(new Error('Route unavailable'), {status: 404}));
    await f.tracker.refresh(); assert.equal(f.logged.length, 0);
    f.error(null); f.restart(); await f.tracker.refresh(); assert.equal(f.logged.length, 2);
});
test('Apple purchases queue only the sentence companion while Meta automatically logs StoreKit revenue',async()=>{
    const f=fixture();
    const receipt={id:'apple_Production_12345',amount:3.99,currency:'USD',sentenceId:'phone-battery',provider:'apple'};
    await f.tracker.rememberApplePurchase(receipt);await f.tracker.refresh();
    assert.equal(f.checked.length,0);assert.equal(f.logged.length,1);assert.equal(f.logged[0].sentenceOnly,true);
    f.restart();await f.tracker.rememberApplePurchase(receipt);await f.tracker.refresh();assert.equal(f.logged.length,1);
});
