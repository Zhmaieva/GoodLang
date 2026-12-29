import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import Stripe from 'stripe';
import {pool} from '../database/pool.js';
import {recordSubscriptionPurchase} from '../database/repositories/subscriptionPurchaseLogRepository.js';
import {recordAction} from '../database/repositories/accountLogRepository.js';
import {ACTION_TYPES, SUBSCRIPTION_SENTENCE_ACTIONS} from '../core/constants.js';
import {CAMPAIGN_EXERCISES} from '../../shared/campaignExercises.mjs';

const accountId = '00000000-0000-4000-8000-000000000001';
const paid = {id: 'cs_test_paid', client_reference_id: accountId, mode: 'subscription', status: 'complete',
    payment_status: 'paid', subscription: 'sub_test', customer: 'cus_test', amount_total: 1299, currency: 'usd',
    metadata: {client: 'native', campaignSentenceId: 'phone-battery'}};
test('every curated sentence has a distinct, stable purchase action code', () => {
    assert.deepEqual(Object.keys(SUBSCRIPTION_SENTENCE_ACTIONS).sort(), CAMPAIGN_EXERCISES.map(item => item.id).sort());
    assert.equal(new Set(Object.values(ACTION_TYPES)).size, Object.values(ACTION_TYPES).length);
    assert.equal(SUBSCRIPTION_SENTENCE_ACTIONS['phone-battery'], 711);
});
test('generic and attributed purchases use one atomic insert keyed by checkout, not webhook delivery', async () => {
    const calls = [], db = {query: async (sql, params) => {calls.push({sql, params}); return {rows: params[1].map(action_type => ({action_type}))};}};
    const date = new Date('2026-01-01T10:00:00Z');
    assert.deepEqual(await recordSubscriptionPurchase(paid, {db, occurredAt: date}), [700, 711]);
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0].params, [accountId, [700,711], date, 'stripe_checkout:cs_test_paid']);
    assert.match(calls[0].sql, /ON CONFLICT \(source_event_id, action_type\).*WHERE source_event_id IS NOT NULL DO NOTHING/s);
    calls.length = 0;
    await recordSubscriptionPurchase({...paid, metadata: {campaignSentenceId: 'unknown'}}, {db});
    assert.deepEqual(calls[0].params[1], [700], 'Unattributed web checkout still counts as a generic purchase');
});
test('failed, pending, expired, free and non-subscription checkouts never write purchase logs', async () => {
    const db = {query: async () => assert.fail('Must not log a purchase')};
    for (const change of [{payment_status:'unpaid'}, {status:'open'}, {status:'expired'}, {amount_total:0},
        {payment_status:'no_payment_required'}, {mode:'payment'}, {subscription:null}]) {
        assert.deepEqual(await recordSubscriptionPurchase({...paid,...change},{db}), []);
    }
    await assert.rejects(recordSubscriptionPurchase({...paid,client_reference_id:null,metadata:{}},{db}), /no account reference/);
});
test('generic client action logging rejects reserved purchase action codes', async t => {
    t.mock.method(pool, 'query', async () => assert.fail('Client telemetry must not insert purchase actions'));
    for (const action of [700,...Object.values(SUBSCRIPTION_SENTENCE_ACTIONS)]) {
        await assert.rejects(recordAction(accountId,String(action)), error => error.status === 400);
    }
});

const previous = {STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET};
process.env.STRIPE_SECRET_KEY = 'sk_test_no_network'; process.env.STRIPE_WEBHOOK_SECRET = 'whsec_no_network';
const {paymentsController} = await import('../controllers/paymentsController.js');
const {accountsController} = await import('../controllers/accountsController.js');
after(() => {for (const [key,value] of Object.entries(previous)) {if(value === undefined) delete process.env[key]; else process.env[key] = value;}});
test('public action endpoint rejects client-supplied purchase codes without inserting', async t => {
    t.mock.method(pool,'query',async()=>assert.fail('Must not write client-supplied purchase actions'));
    const routes=new Map(); accountsController.mapRoutes({get:(url,...handlers)=>routes.set(url,handlers.at(-1)),post(){}});
    let status;
    await routes.get('/accounts/verify')({query:{action_type:'711'},user:{id:accountId}},
        {status(value){status=value;return this;},json(){}}, error=>{throw error;});
    assert.equal(status,400);
});
function webhook() {
    let callback;
    paymentsController.mapRawJsonRoutes({post(_path,...handlers) {callback = handlers.at(-1);}});
    return async (type, session) => {
        const payload = JSON.stringify({id:'evt_unit',type,created:1767261600,data:{object:session}});
        const signature = Stripe.webhooks.generateTestHeaderString({payload,secret:'whsec_no_network'});
        let body;
        await callback({body:Buffer.from(payload),headers:{'stripe-signature':signature}}, {json(value){body=value;}});
        return body;
    };
}
test('signed completed and asynchronous-payment webhooks invoke server purchase recording', async t => {
    const writes=[];
    t.mock.method(pool,'query', async (sql,params) => {writes.push(params);return {rows:params[1].map(action_type=>({action_type}))};});
    t.mock.method(pool,'connect',async()=>({release(){},query:async sql=>({rows:/SELECT status/.test(sql)?[{status:'paid',stripe_customer_id:'cus_test'}]:[]})}));
    const invoke=webhook();
    for(const type of ['checkout.session.completed','checkout.session.async_payment_succeeded']) {
        assert.deepEqual(await invoke(type,paid),{received:true});
    }
    assert.equal(writes.length,2);assert.equal(writes[0][3],writes[1][3]);
    writes.length=0;assert.deepEqual(await invoke('checkout.session.completed',{...paid,payment_status:'unpaid'}),{received:true});
    assert.equal(writes.length,0);
});
test('a failed log insert rejects the webhook so Stripe can retry instead of losing analytics', async t => {
    t.mock.method(pool,'query',async()=>{throw new Error('Database unavailable');});
    await assert.rejects(webhook()('checkout.session.completed',paid), /Database unavailable/);
});
