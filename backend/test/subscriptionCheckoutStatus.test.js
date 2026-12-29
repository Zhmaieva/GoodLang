import test from 'node:test';
import assert from 'node:assert/strict';
import {createSubscriptionCheckoutStatus} from '../core/subscriptionCheckoutStatus.js';

const paid = {id: 'cs_test_paid', client_reference_id: 'member', mode: 'subscription', status: 'complete',
    payment_status: 'paid', subscription: 'sub_test', amount_total: 1299, currency: 'usd',
    metadata: {client: 'native', campaignSentenceId: 'phone-battery'}};
async function request(session = paid, {owner = 'member', id = 'cs_test_paid', error} = {}) {
    let status = 200, body, calls = 0;
    const handler = createSubscriptionCheckoutStatus({retrieveSession: async () => {calls++; if (error) throw error; return session;}});
    await handler({user: {id: owner}, query: {session_id: id}}, {
        status(code) {status = code; return this;}, json(value) {body = value;}, set() {},
    });
    return {status, body, calls};
}
test('only an owned, paid native subscription exposes its amount and frozen campaign', async () => {
    const result = await request();
    assert.deepEqual(result.body, {status: 'paid', purchase: {id: 'cs_test_paid', amount: 12.99, currency: 'USD', sentenceId: 'phone-battery'}});
    assert.equal((await request(paid, {owner: 'someone-else'})).status, 404);
    assert.equal((await request({...paid, mode: 'payment'})).status, 404);
    assert.equal((await request({...paid, metadata: {}})).status, 404);
});
test('browser success, delayed payments, and trials do not count as purchases', async () => {
    for (const change of [{status: 'open'}, {payment_status: 'unpaid'}, {subscription: null}, {amount_total: null}]) {
        assert.deepEqual((await request({...paid, ...change})).body, {status: 'pending'});
    }
    assert.deepEqual((await request({...paid, status: 'expired'})).body, {status: 'expired'});
    assert.deepEqual((await request({...paid, payment_status: 'no_payment_required', amount_total: 0})).body, {status: 'no_payment'});
});
test('invalid IDs never reach Stripe and provider errors disclose no payment information', async () => {
    assert.deepEqual(await request(paid, {id: ['cs_test_paid']}), {status: 400, body: {code: 'INVALID_CHECKOUT_SESSION', error: 'Invalid checkout session.'}, calls: 0});
    const result = await request(paid, {error: new Error('private payment details')});
    assert.equal(result.status, 502); assert.doesNotMatch(JSON.stringify(result.body), /private/);
});
test('amounts follow Stripe charge currency rules and unknown campaigns are omitted', async () => {
    assert.equal((await request({...paid, currency: 'jpy', amount_total: 500})).body.purchase.amount, 500);
    assert.equal((await request({...paid, currency: 'isk', amount_total: 500})).body.purchase.amount, 5);
    assert.equal((await request({...paid, metadata: {client: 'native', campaignSentenceId: 'arbitrary'}})).body.purchase.sentenceId, null);
});
