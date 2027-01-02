import test from 'node:test';
import assert from 'node:assert/strict';
import {createApplePurchases} from '../src/services/applePurchases.mjs';
const tick = () => new Promise(resolve=>setImmediate(resolve));
function fixture(plan = 'monthly') {
    const calls=[]; let update, failure, user={owner:'member',anonymous:false}, rejection;
    const product={id:'app.goodlang.monthly',displayPrice:'$5.99',price:5.99,currency:'USD',subscriptionPeriodUnitIOS:'month',subscriptionPeriodNumberIOS:'1'};
    const yearly={...product,id:'app.goodlang.yearly',displayPrice:'$39.99',price:39.99,subscriptionPeriodUnitIOS:'year'};
    const purchase={id:'12345',productId:plan === 'yearly' ? yearly.id : product.id,purchaseState:'purchased',purchaseToken:'signed.transaction.token',appAccountToken:'intent-token'};
    const store={purchaseUpdatedListener(fn){update=fn;},purchaseErrorListener(fn){failure=fn;},
        initConnection:async()=>true,fetchProducts:async()=>[product,yearly],
        requestPurchase:async request=>{calls.push(['request',request]);},
        finishTransaction:async()=>calls.push(['finish']),restorePurchases:async()=>calls.push(['restore']),
        getAvailablePurchases:async()=>[purchase],deepLinkToSubscriptions:async()=>calls.push(['manage'])};
    const service=createApplePurchases({enabled:true,loadStore:()=>store,credentials:async()=>user,
        api:{product:async()=>({products:[{plan:'monthly',productId:product.id,usdPrice:5.99,billingPeriod:'month'},{plan:'yearly',productId:yearly.id,usdPrice:39.99,billingPeriod:'year'}]}),intent:async body=>{calls.push(['intent',body]);return {appAccountToken:'intent-token'};},
            verify:async body=>{calls.push(['verify',body]);if(rejection)throw rejection;return {verified:true,newStatus:'paid',receipt:{id:'apple_Production_12345'}};}},
        rememberReceipt:async()=>calls.push(['analytics']),onVerified:async()=>calls.push(['refresh'])});
    return {service,calls,product,yearly,purchase,emit:()=>update(purchase),fail:error=>failure(error),user:value=>{user=value;},reject:error=>{rejection=error;}};
}
test('Apple catalog requires a monthly product at the matching US base price; uses storefront formatting', async()=>{
    const f=fixture();assert.equal((await f.service.product()).displayPrice,'$5.99');
    f.product.price=5;await assert.rejects(f.service.product(),/price/);
    f.product.price=5.99;f.product.subscriptionPeriodUnitIOS='year';await assert.rejects(f.service.product(),/monthly/);
    f.product.subscriptionPeriodUnitIOS='month';f.product.currency='EUR';f.product.displayPrice='4,49 €';f.product.price=4.49;
    assert.equal((await f.service.product()).displayPrice,'4,49 €');
});
test('purchase uses server intent token and finishes only after backend verification, preserving attribution', async()=>{
    const f=fixture(), result=f.service.buy('phone-battery');await tick();
    assert.deepEqual(f.calls[0],['intent',{campaignSentenceId:'phone-battery',plan:'monthly'}]);
    const request=f.calls.find(([name])=>name==='request')[1];
    assert.equal(request.request.apple.appAccountToken,'intent-token');assert.equal(request.type,'subs');
    assert.equal(request.request.apple.andDangerouslyFinishTransactionAutomatically,false);
    f.emit();assert.deepEqual(await result,{verified:true});
    assert.ok(f.calls.findIndex(([name])=>name==='verify')<f.calls.findIndex(([name])=>name==='finish'));
    assert.equal(f.calls.filter(([name])=>name==='analytics').length,1);
});
test('server ownership/verification failures leave the transaction unfinished and never grant access', async()=>{
    const f=fixture();f.reject(new Error('Different account'));
    const result=f.service.buy();await tick();f.emit();await assert.rejects(result,/Different account/);
    assert.equal(f.calls.some(([name])=>name==='finish'||name==='analytics'||name==='refresh'),false);
});
test('cancellation and deferred approval do not grant paid access or finish pending transactions', async()=>{
    const f=fixture();let result=f.service.buy();await tick();f.fail({code:'user-cancelled'});
    assert.deepEqual(await result,{cancelled:true});
    result=f.service.buy();await tick();f.purchase.purchaseState='pending';f.emit();assert.deepEqual(await result,{pending:true});
    assert.equal(f.calls.some(([name])=>name==='finish'||name==='verify'),false);
});
test('restore is server-verified and does not issue purchase analytics or another charge', async()=>{
    const f=fixture();assert.deepEqual(await f.service.restore(),{restored:true});
    assert.equal(f.calls.some(([name])=>name==='request'||name==='intent'||name==='analytics'),false);
    assert.ok(f.calls.some(([name])=>name==='verify'));assert.ok(f.calls.some(([name])=>name==='finish'));
});
test('foreground recovery racing a fresh purchase retains that purchase sentence analytics',async()=>{
    const f=fixture(), result=f.service.buy('phone-battery');await tick();
    await f.service.resume();assert.deepEqual(await result,{verified:true});
    assert.equal(f.calls.filter(([name])=>name==='analytics').length,1);
});
test('StoreKit purchases require sign-in and Expo Go never loads the native module', async()=>{
    const f=fixture();f.user({owner:'guest',anonymous:true});await assert.rejects(f.service.buy(),/Sign in/);
    const service=createApplePurchases({enabled:false,loadStore:()=>assert.fail('Must not load'),credentials:async()=>null});
    await assert.rejects(service.product(),/installed iOS build/);
});

test('yearly purchases select the annual SKU and intent; annual restores verify without charging', async()=>{
    const f=fixture('yearly');
    assert.equal((await f.service.product('yearly')).displayPrice,'$39.99');
    f.yearly.subscriptionPeriodUnitIOS='month';await assert.rejects(f.service.product('yearly'),/yearly/);
    f.yearly.subscriptionPeriodUnitIOS='year';
    const result=f.service.buy('phone-battery','yearly');await tick();
    assert.deepEqual(f.calls[0],['intent',{campaignSentenceId:'phone-battery',plan:'yearly'}]);
    assert.equal(f.calls.find(([name])=>name==='request')[1].request.apple.sku,'app.goodlang.yearly');
    f.emit();assert.deepEqual(await result,{verified:true});
    const restored=fixture('yearly');assert.deepEqual(await restored.service.restore(),{restored:true});
    assert.equal(restored.calls.some(([name])=>name==='request'),false);
});
