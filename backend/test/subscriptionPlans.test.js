import assert from 'node:assert/strict';
import {test, after} from 'node:test';
import {stripeSubscriptionPrice} from '../core/subscriptionPlan.js';
import {appleProductId, appleProductIds, assertAppleTransaction} from '../core/appleSubscription.js';
const previous = {...process.env};
process.env.STRIPE_SECRET_KEY ||= 'sk_test_unit';
const {paymentsController} = await import('../controllers/paymentsController.js');
const {applePaymentsController} = await import('../controllers/applePaymentsController.js');
const {stripe} = await import('../integrations/stripeService.js');
const {pool} = await import('../database/pool.js');
after(() => {for (const key of ['STRIPE_SECRET_KEY','STRIPE_MONTHLY_PRICE_ID','STRIPE_YEARLY_PRICE_ID']) {
    if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key];
}});

test('new Stripe prices are distinct, validated and never fall back to the old price', () => {
    const env = {STRIPE_MONTHLY_PRICE_ID:'price_monthly',STRIPE_YEARLY_PRICE_ID:'price_yearly',STRIPE_PRICE_ID:'price_old'};
    assert.equal(stripeSubscriptionPrice('monthly',env),'price_monthly');
    assert.equal(stripeSubscriptionPrice('yearly',env),'price_yearly');
    assert.throws(()=>stripeSubscriptionPrice('price_attacker',env),{code:'INVALID_SUBSCRIPTION_PLAN'});
    assert.throws(()=>stripeSubscriptionPrice('yearly',{STRIPE_PRICE_ID:'price_old'}),{code:'SUBSCRIPTION_NOT_CONFIGURED'});
});

test('web and native checkout use the selected recurring price and retain the plan in metadata', async t => {
    process.env.STRIPE_MONTHLY_PRICE_ID='price_new_monthly';process.env.STRIPE_YEARLY_PRICE_ID='price_new_yearly';
    t.mock.method(pool,'query',async()=>({rows:[{id:'member',email:'qa@example.com',status:'free'}]}));
    const sessions=[];
    t.mock.method(stripe.checkout.sessions,'create',async params=>{sessions.push(params);return {client_secret:'secret',url:'https://checkout.stripe.com/test',id:'cs_test'};});
    const routes=new Map();paymentsController.mapRoutes({get(){},post:(url,...handlers)=>routes.set(url,handlers.at(-1))});
    let body, status=200;const res={status(value){status=value;return this;},json(value){body=value;return this;}};
    for (const client of [undefined,'native']) for (const plan of ['monthly','yearly']) {
        await routes.get('/payments/create-checkout-session')({user:{id:'member'},body:{plan,client,priceId:'price_old'}},res);
        assert.equal(status,200);
        assert.equal(sessions.at(-1).line_items[0].price,`price_new_${plan}`);
        assert.equal(sessions.at(-1).subscription_data.metadata.plan,plan);
        assert.equal(sessions.at(-1).mode,'subscription');
        assert.equal(client ? body.url : body.clientSecret,client ? 'https://checkout.stripe.com/test' : 'secret');
    }
    const count=sessions.length;
    await routes.get('/payments/create-checkout-session')({user:{id:'member'},body:{plan:'invalid'}},res);
    assert.equal(status,400);assert.equal(sessions.length,count);
    delete process.env.STRIPE_YEARLY_PRICE_ID;
    await routes.get('/payments/create-checkout-session')({user:{id:'member'},body:{plan:'yearly'}},res);
    assert.equal(status,503);assert.equal(sessions.length,count);
});

test('Apple catalog offers both periods and verification accepts both configured products', () => {
    let catalog;applePaymentsController.mapRoutes({post(){},get:(_url,...handlers)=>handlers.at(-1)({}, {json(value){catalog=value;}})});
    assert.deepEqual(catalog.products.map(({plan,billingPeriod,usdPrice})=>({plan,billingPeriod,usdPrice})),[
        {plan:'monthly',billingPeriod:'month',usdPrice:5.99},{plan:'yearly',billingPeriod:'year',usdPrice:39.99}]);
    for (const plan of ['monthly','yearly']) assert.doesNotThrow(()=>assertAppleTransaction({bundleId:'app.goodlang',productId:appleProductId(plan),environment:'Sandbox',
        type:'Auto-Renewable Subscription',transactionId:'1001',originalTransactionId:'1000',purchaseDate:100,expiresDate:200},
        {productIds:appleProductIds(),bundleId:'app.goodlang',environment:'Sandbox'}));
});
