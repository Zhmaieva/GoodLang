import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {SignedDataVerifier, Environment} from '@apple/app-store-server-library';
import {createAppleStoreGateway} from '../integrations/appleStoreService.js';
import {appleEntitlement} from '../core/appleSubscription.js';

const now = Date.now(), tx = {bundleId:'app.goodlang',productId:'app.goodlang.monthly',environment:'Sandbox',
    type:'Auto-Renewable Subscription',transactionId:'1001',originalTransactionId:'1000',purchaseDate:now-1000,expiresDate:now+100000};
function fixture() {
    let response = {data:[{lastTransactions:[{originalTransactionId:'1000',status:1,signedTransactionInfo:'latest',signedRenewalInfo:'renewal'}]}]};
    const values = {purchase:tx,latest:{...tx,transactionId:'1002'},renewal:{originalTransactionId:'1000',autoRenewStatus:1}};
    const verifier = {verifyAndDecodeTransaction:async signed=>{if(!values[signed])throw new Error('Bad signature');return values[signed];},
        verifyAndDecodeRenewalInfo:async()=>values.renewal, verifyAndDecodeNotification:async()=>({notificationType:'TEST'})};
    const gateway = createAppleStoreGateway({client:{getAllSubscriptionStatuses:async()=>response},verifier,
        bundleId:'app.goodlang',productId:'app.goodlang.monthly',environment:'Sandbox',now:()=>now});
    return {gateway,values,response(value){response=value;}};
}
test('verification rejects wrong product, bundle, environment, transaction shape and signature', async () => {
    for (const change of [{productId:'other'}, {bundleId:'other'}, {environment:'Production'}, {type:'Consumable'}, {transactionId:'invalid'}]) {
        const f=fixture();f.values.purchase={...tx,...change};
        await assert.rejects(f.gateway.verify('purchase'),error=>error.code==='APPLE_TRANSACTION_INVALID');
    }
    await assert.rejects(fixture().gateway.verify('invalid'),error=>error.code==='APPLE_SIGNATURE_INVALID');
});
test('an old signed purchase is reconciled with Apple latest status, never with client claims', async () => {
    const f=fixture(); const original=await f.gateway.verify('purchase');
    const current=await f.gateway.current(original);assert.equal(current.transaction.transactionId,'1002');
    f.values.latest={...tx,revocationDate:now-100};
    f.response({data:[{lastTransactions:[{originalTransactionId:'1000',status:5,signedTransactionInfo:'latest',signedRenewalInfo:'renewal'}]}]});
    assert.equal(appleEntitlement(await f.gateway.current(original),now).status,'free');
    f.values.renewal.originalTransactionId='9999';
    await assert.rejects(f.gateway.current(original),error=>error.code==='APPLE_TRANSACTION_INVALID');
});
test('active, cancellation, grace, billing retry, expiration and refund preserve paid-through access rules', () => {
    const snapshot={transaction:tx,renewal:{autoRenewStatus:1},status:1};
    assert.equal(appleEntitlement(snapshot,now).status,'paid');
    assert.equal(appleEntitlement({...snapshot,renewal:{autoRenewStatus:0}},now).status,'attention');
    assert.equal(appleEntitlement({...snapshot,status:4,renewal:{gracePeriodExpiresDate:now+200000}},now).status,'attention');
    for(const status of [2,3,5])assert.equal(appleEntitlement({...snapshot,status},now).status,'free');
    assert.equal(appleEntitlement(snapshot,now+200000).status,'free');
});
test('a stale Apple API response cannot finish a newly paid transaction before its entitlement is visible',async()=>{
    const f=fixture();f.values.latest={...tx,purchaseDate:tx.purchaseDate-1000,expiresDate:tx.expiresDate-1000};
    await assert.rejects(f.gateway.current(tx),error=>error.code==='APPLE_STATUS_UNAVAILABLE');
});
test('the official Apple verifier rejects unsigned/forged data with the bundled public trust roots', async () => {
    const roots=['AppleIncRootCertificate.cer','AppleRootCA-G2.cer','AppleRootCA-G3.cer']
        .map(name=>readFileSync(new URL('../integrations/apple-roots/'+name,import.meta.url)));
    const verifier=new SignedDataVerifier(roots,false,Environment.SANDBOX,'app.goodlang',6853754993);
    await assert.rejects(verifier.verifyAndDecodeTransaction('e30.e30.invalid'));
    await assert.rejects(verifier.verifyAndDecodeNotification('e30.e30.invalid'));
});
