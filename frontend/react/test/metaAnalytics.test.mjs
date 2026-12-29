import test from 'node:test';
import assert from 'node:assert/strict';
import {createMetaAnalytics} from '../src/services/metaAnalytics.mjs';

function fixture({enabled = true, status = 'undetermined', requested = 'granted'} = {}) {
    const calls = [];
    const Settings = Object.fromEntries(['setAdvertiserTrackingEnabled', 'setAdvertiserIDCollectionEnabled',
        'setAutoLogAppEventsEnabled', 'initializeSDK'].map(name => [name, async value => {calls.push([name, value]);}]));
    const permissions = {
        async get() {calls.push(['permission']); return {status};},
        async request() {calls.push(['prompt']); status = requested; return {status};},
    };
    const analytics = createMetaAnalytics({enabled, permissions,
        loadSdk() {calls.push(['load']); return {Settings, AppEventsLogger: {
            logPurchase: (...args) => calls.push(['purchase', ...args]), logEvent: (...args) => calls.push(['event', ...args]),
        }};}, warn: message => calls.push(['warning', message])});
    return {analytics, calls, permissions, setStatus(value) {status = value;}};
}
test('disabled analytics never accesses permissions or the native SDK', async () => {
    const f = fixture({enabled: false});
    await f.analytics.start(); await f.analytics.refresh();
    assert.deepEqual(f.calls, []);
});
test('standard Purchase carries real revenue; sentence event adds a count with no duplicate revenue', async () => {
    const f = fixture({status: 'granted'});
    const purchase = {id: 'cs_test_paid', amount: 9.99, currency: 'USD', sentenceId: 'phone-battery'};
    assert.equal(await f.analytics.trackPurchase(purchase), false, 'Startup owns authorization');
    await f.analytics.start();
    assert.equal(await f.analytics.trackPurchase(purchase), true);
    assert.equal(await f.analytics.trackPurchase(purchase, {sentenceOnly: true}), true);
    const generic = f.calls.find(([name]) => name === 'purchase'), sentence = f.calls.find(([name]) => name === 'event');
    assert.equal(generic[1], 9.99); assert.equal(generic[2], 'USD');
    assert.equal(generic[3].campaign_sentence_id, 'phone-battery');
    assert.equal(sentence[1], 'purchase_sentence_phone_battery');
    assert.equal(typeof sentence[2], 'object'); assert.equal(sentence[2].fb_order_id, purchase.id);
    f.setStatus('denied'); assert.equal(await f.analytics.trackPurchase(purchase), false);
    assert.equal(f.calls.filter(([name]) => name === 'purchase').length, 1);
});
test('declining tracking never loads or initializes Meta', async () => {
    const f = fixture({requested: 'denied'});
    assert.equal(await f.analytics.start(), false);
    await f.analytics.refresh();
    assert.equal(f.calls.filter(([name]) => name === 'prompt').length, 1);
    assert.equal(f.calls.some(([name]) => name === 'load'), false);
});
test('concurrent startup initializes once after authorization and never prompts again on foreground', async () => {
    const f = fixture();
    assert.deepEqual(await Promise.all([f.analytics.start(), f.analytics.start()]), [true, true]);
    await f.analytics.refresh();
    assert.equal(f.calls.filter(([name]) => name === 'prompt').length, 1);
    assert.equal(f.calls.filter(([name]) => name === 'initializeSDK').length, 1);
    assert.ok(f.calls.findIndex(([name]) => name === 'prompt') < f.calls.findIndex(([name]) => name === 'load'));
});
test('foregrounding detects authorization and later revocation from iOS settings', async () => {
    const f = fixture({status: 'denied'});
    await f.analytics.start(); f.setStatus('granted');
    assert.equal(await f.analytics.refresh(), true);
    f.setStatus('denied'); assert.equal(await f.analytics.refresh(), false);
    for (const name of ['setAdvertiserTrackingEnabled', 'setAdvertiserIDCollectionEnabled', 'setAutoLogAppEventsEnabled']) {
        assert.deepEqual(f.calls.filter(([call]) => call === name).map(([,value]) => value), [true, false]);
    }
    assert.equal(f.calls.some(([name]) => name === 'prompt'), false);
});
test('permission failures do not break startup and can recover on foreground', async () => {
    const f = fixture({status: 'granted'}), get = f.permissions.get;
    f.permissions.get = async () => {throw new Error('Unavailable');};
    assert.equal(await f.analytics.start(), false);
    assert.equal(f.calls.some(([name]) => name === 'load'), false);
    assert.equal(f.calls.filter(([name]) => name === 'warning').length, 1);
    f.permissions.get = get; assert.equal(await f.analytics.refresh(), true);
});
