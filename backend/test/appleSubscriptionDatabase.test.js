import test, {before,after,beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {pool} from '../database/pool.js';
import {createApplePurchaseIntent,applyAppleSubscription} from '../database/repositories/appleSubscriptionRepository.js';
import {reconcileExpiredAppleEntitlement} from '../database/repositories/paymentEntitlementRepository.js';
import {updateSubscriptionForAccount} from '../database/repositories/subscriptionRepository.js';

const db = new PGlite(), owner='00000000-0000-4000-8000-000000000001', other='00000000-0000-4000-8000-000000000002';
const product='app.goodlang.monthly', now=Date.now(); let migration;
before(async()=>{
    await db.exec(`CREATE TABLE migrations_history(id TEXT PRIMARY KEY, applied_on TIMESTAMPTZ);
        CREATE TABLE accounts(id UUID PRIMARY KEY,email TEXT,status TEXT DEFAULT 'free',stripe_customer_id TEXT);
        CREATE TABLE account_log(account_id UUID REFERENCES accounts(id) ON DELETE CASCADE, action_type INTEGER NOT NULL, created_at TIMESTAMPTZ DEFAULT NOW());
        CREATE TABLE learning_marathons(account_id UUID REFERENCES accounts(id) ON DELETE CASCADE, created_at TIMESTAMPTZ);`);
    const sql=await readFile(new URL('../database/migrations.sql',import.meta.url),'utf8');
    migration=sql.slice(sql.lastIndexOf('-- Migration: account_log_purchase_source_event'));
    await db.exec(migration);await db.exec(migration);
});
after(async()=>db.close());
beforeEach(async()=>{
    await db.exec(`TRUNCATE accounts CASCADE;
        INSERT INTO accounts(id,email) VALUES('${owner}','one@example.test'),('${other}','two@example.test');`);
});
function attach(t) {
    const query=async(sql,args)=>{const result=await db.query(sql,args);return {...result,rowCount:result.affectedRows};};
    t.mock.method(pool,'query',query);
    t.mock.method(pool,'connect',async()=>({query,release(){}}));
}
const account=async()=> (await db.query('SELECT * FROM accounts WHERE id=$1',[owner])).rows[0];
async function purchase(t) {
    attach(t);const intent=await createApplePurchaseIntent(owner,product,'phone-battery');
    const transaction={transactionId:'1000',originalTransactionId:'1000',appAccountToken:intent.appAccountToken,
        environment:'Sandbox',productId:product,bundleId:'app.goodlang',type:'Auto-Renewable Subscription',
        purchaseDate:now-1000,expiresDate:now+86400000,price:3990,currency:'USD',transactionReason:'PURCHASE'};
    return {transaction,renewal:{autoRenewStatus:1},status:1,observedAt:now};
}
test('migration reruns safely and backfills existing Stripe subscriptions without changing their status',async()=>{
    await db.exec(`UPDATE accounts SET status='attention',stripe_customer_id='cus_existing' WHERE id='${owner}';
        DELETE FROM migrations_history WHERE id='apple_app_store_subscriptions';`);
    await db.exec(migration);await db.exec(migration);
    const a=await account();assert.equal(a.status,'attention');assert.equal(a.payment_provider,'stripe');
    assert.equal(a.stripe_subscription_status,'cancellation_requested');assert.equal(a.stripe_customer_id,'cus_existing');
});
test('verified Apple purchase creates entitlement and atomic generic/sentence logs, deduplicated across repeats',async t=>{
    const s=await purchase(t);const result=await applyAppleSubscription(s,{expectedAccountId:owner,now});
    assert.equal(result.newStatus,'paid');assert.equal(result.receipt.amount,3.99);
    assert.equal(result.receipt.sentenceId,'phone-battery');assert.equal((await account()).payment_provider,'apple');
    await applyAppleSubscription(s,{expectedAccountId:owner,now});
    const logs=(await db.query('SELECT action_type FROM account_log WHERE source_event_id IS NOT NULL ORDER BY action_type')).rows;
    assert.deepEqual(logs.map(row=>row.action_type),[700,711]);
});
test('cancellation retains paid-through access; grace, billing retry, refund and expiry map correctly',async t=>{
    const s=await purchase(t);await applyAppleSubscription(s,{now});
    await applyAppleSubscription({...s,renewal:{autoRenewStatus:0},observedAt:now+1},{now});
    assert.equal((await account()).status,'attention');
    assert.equal(new Date((await account()).subscription_expires_at).getTime(),s.transaction.expiresDate);
    await applyAppleSubscription({...s,status:4,renewal:{gracePeriodExpiresDate:now+172800000},observedAt:now+2},{now});
    assert.equal((await account()).status,'attention');
    await applyAppleSubscription({...s,status:3,observedAt:now+3},{now});assert.equal((await account()).status,'free');
    await applyAppleSubscription({...s,observedAt:now+4},{now});assert.equal((await account()).status,'paid');
    await applyAppleSubscription({...s,status:5,transaction:{...s.transaction,revocationDate:now},observedAt:now+5},{now});
    assert.equal((await account()).status,'free');
});
test('stale status responses cannot undo a refund or generate stale purchase analytics',async t=>{
    const s=await purchase(t);
    await applyAppleSubscription({...s,status:5,transaction:{...s.transaction,revocationDate:now},observedAt:now+100},{now});
    const old=await applyAppleSubscription(s,{now});assert.equal(old.newStatus,'free');assert.equal(old.receipt,null);
    assert.equal((await db.query('SELECT COUNT(*)::int AS n FROM account_log WHERE source_event_id IS NOT NULL')).rows[0].n,0);
});
test('restore cannot bind a purchase or its original transaction to another GoodLang account',async t=>{
    const s=await purchase(t);await applyAppleSubscription(s,{now});
    await assert.rejects(applyAppleSubscription(s,{expectedAccountId:other,now}),e=>e.code==='APPLE_PURCHASE_ACCOUNT_MISMATCH');
    const intent=await createApplePurchaseIntent(other,product,'kettle');
    await assert.rejects(applyAppleSubscription({...s,transaction:{...s.transaction,appAccountToken:intent.appAccountToken}},{expectedAccountId:other,now}),e=>e.code==='APPLE_PURCHASE_ACCOUNT_MISMATCH');
    assert.equal((await db.query('SELECT account_id FROM apple_subscriptions')).rows[0].account_id,owner);
});
test('Stripe billing changes cannot remove Apple access; an existing live Stripe cycle remains primary',async t=>{
    const s=await purchase(t);
    await db.query(`UPDATE accounts SET stripe_customer_id='cus_existing',payment_provider='stripe',status='paid',stripe_subscription_status='active' WHERE id=$1`,[owner]);
    await assert.rejects(createApplePurchaseIntent(owner,product),e=>e.code==='SUBSCRIPTION_EXISTS');
    await applyAppleSubscription(s,{now});assert.equal((await account()).payment_provider,'stripe');
    await updateSubscriptionForAccount(owner,{status:'canceled'});
    assert.equal((await account()).status,'paid');assert.equal((await account()).payment_provider,'apple');
    await updateSubscriptionForAccount(owner,{status:'incomplete_expired'});assert.equal((await account()).status,'paid');
});
test('expiry is enforced on authenticated API access even if a notification was missed',async t=>{
    const s=await purchase(t);await applyAppleSubscription(s,{now});
    await db.query(`UPDATE apple_subscriptions SET entitled_until = NOW()-INTERVAL '1 second'`);
    await db.query(`UPDATE accounts SET subscription_expires_at = NOW()-INTERVAL '1 second' WHERE id=$1`,[owner]);
    await reconcileExpiredAppleEntitlement(owner);assert.equal((await account()).status,'free');
});
test('renewal extends the entitlement without changing the initial-purchase event counts',async t=>{
    const s=await purchase(t);await applyAppleSubscription(s,{now});
    const result=await applyAppleSubscription({...s,transaction:{...s.transaction,transactionId:'1001',transactionReason:'RENEWAL',expiresDate:now+172800000},observedAt:now+10},{now});
    assert.equal(result.newStatus,'paid');assert.equal(result.receipt,null);
    assert.equal(new Date((await account()).subscription_expires_at).getTime(),now+172800000);
    assert.equal((await db.query('SELECT COUNT(*)::int AS n FROM account_log WHERE action_type=700')).rows[0].n,1);
});
test('a later resubscription freezes the new purchase sentence even when Apple keeps the original transaction ID',async t=>{
    const s=await purchase(t);await applyAppleSubscription(s,{now});
    await applyAppleSubscription({...s,status:2,observedAt:now+1},{now});
    const intent=await createApplePurchaseIntent(owner,product,'kettle');
    const next={...s,transaction:{...s.transaction,transactionId:'2000',appAccountToken:intent.appAccountToken},observedAt:now+2};
    const result=await applyAppleSubscription(next,{now});assert.equal(result.receipt.sentenceId,'kettle');
    const renewed={...next,transaction:{...next.transaction,transactionId:'2001',transactionReason:'RENEWAL'},observedAt:now+3};
    await applyAppleSubscription(renewed,{now});
    assert.equal((await db.query('SELECT sentence_id FROM apple_subscriptions')).rows[0].sentence_id,'kettle');
    assert.equal((await db.query('SELECT COUNT(*)::int AS n FROM account_log WHERE action_type=712')).rows[0].n,1);
});
test('a late failed Stripe event cannot borrow Apple paid status to revive an expired subscription',async t=>{
    const s=await purchase(t);await applyAppleSubscription(s,{now});
    await updateSubscriptionForAccount(owner,{status:'past_due'});
    assert.equal((await account()).status,'paid');assert.equal((await account()).stripe_entitlement_status,'free');
    await applyAppleSubscription({...s,status:2,observedAt:now+10},{now});
    assert.equal((await account()).status,'free');
});
test('legacy marathon cleanup cannot shorten the paid-through period of an Apple subscription',async t=>{
    const s=await purchase(t);await applyAppleSubscription({...s,renewal:{autoRenewStatus:0}},{now});
    await db.query(`UPDATE accounts SET status='attention' WHERE id=$1`,[other]);
    await db.query(`INSERT INTO learning_marathons(account_id,created_at)
        VALUES($1,NOW()-INTERVAL '7 days 12 hours'),($2,NOW()-INTERVAL '7 days 12 hours')`,[owner,other]);
    const previousKey=process.env.STRIPE_SECRET_KEY;process.env.STRIPE_SECRET_KEY='sk_test_no_network';
    try {
        const {downgradeAttentionAccountsAfterMarathonAge}=await import('../database/repositories/accountsRepository.js');
        assert.equal((await downgradeAttentionAccountsAfterMarathonAge()).updated,1);
        assert.equal((await account()).status,'attention');
        assert.equal((await db.query('SELECT status FROM accounts WHERE id=$1',[other])).rows[0].status,'free');
    } finally {if(previousKey===undefined)delete process.env.STRIPE_SECRET_KEY;else process.env.STRIPE_SECRET_KEY=previousKey;}
});
