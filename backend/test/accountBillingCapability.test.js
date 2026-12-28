import assert from 'node:assert/strict';
import {test,after} from 'node:test';
const previousKey=process.env.STRIPE_SECRET_KEY;
process.env.STRIPE_SECRET_KEY='sk_test_unit';
const {getAccountInfo}=await import('../database/repositories/accountsRepository.js');
const {paymentsController}=await import('../controllers/paymentsController.js');
const {pool}=await import('../database/pool.js');
after(()=>{if(previousKey===undefined)delete process.env.STRIPE_SECRET_KEY;else process.env.STRIPE_SECRET_KEY=previousKey;});

test('account info exposes billing capability without exposing customer identifiers',async t=>{
 let account={email:'member@example.com',status:'paid',stripe_customer_id:null};
 t.mock.method(pool,'query',async sql=>({rows:/FROM accounts\b/.test(sql)?[account]:[]}));
 t.mock.method(globalThis,'fetch',async()=>assert.fail('No external API calls are permitted'));
 assert.equal((await getAccountInfo('member')).canManageSubscription,false);
 account={...account,stripe_customer_id:'cus_unit'};
 const paid=await getAccountInfo('member');
 assert.equal(paid.canManageSubscription,true);assert.equal(paid.stripe_customer_id,undefined);
 account={...account,status:'free'};assert.equal((await getAccountInfo('member')).canManageSubscription,false);
});

test('billing without a portal returns a user-facing error and never contacts Stripe',async t=>{
 t.mock.method(pool,'query',async()=>({rows:[{email:'member@example.com',status:'paid',stripe_customer_id:null}]}));
 t.mock.method(globalThis,'fetch',async()=>assert.fail('No payment API calls are permitted'));
 const routes=new Map();paymentsController.mapRoutes({get:(url,...handlers)=>routes.set(url,handlers.at(-1)),post(){}});
 let code,body;
 await routes.get('/payments/manage')({user:{id:'member'}},{status(value){code=value;return this;},json(value){body=value;}});
 assert.equal(code,400);assert.equal(body.code,'BILLING_PORTAL_UNAVAILABLE');
 assert.doesNotMatch(body.error,/Stripe|customer ID/);assert.match(body.error,/Contact GoodLang support/);
});
