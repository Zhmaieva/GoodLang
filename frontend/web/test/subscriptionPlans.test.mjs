import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {SUBSCRIPTION_PLANS,SUBSCRIPTION_CHECKOUT_ENABLED,subscriptionLabel} from '../../resources/subscriptionPlans.mjs';
const require=createRequire(import.meta.url);
const {default:puppeteer}=await import(require.resolve('../../../backend/node_modules/puppeteer/lib/esm/puppeteer/puppeteer.js'));

test('USD offers have the requested prices and enabled checkout',()=>{
 assert.deepEqual(SUBSCRIPTION_PLANS.map(({id,amount,period})=>({id,amount,period})),[{id:'monthly',amount:5.99,period:'month'},{id:'yearly',amount:39.99,period:'year'}]);
 assert.equal(SUBSCRIPTION_CHECKOUT_ENABLED,true);assert.equal(subscriptionLabel({billingInterval:'year'}),'Yearly subscription');assert.equal(subscriptionLabel({}),'Active subscription');
 const saving=Math.round((1-39.99/(5.99*12))*100);assert.equal(SUBSCRIPTION_PLANS[1].badge,`Save ${saving}%`);
});
const bundle=await build({stdin:{resolveDir:fileURLToPath(new URL('../',import.meta.url)),loader:'jsx',contents:`
import React from'react';import{createRoot}from'react-dom/client';import{MemoryRouter}from'react-router-dom';import Offer from'./src/components/subscription/LimitModal.jsx';import './src/components/mobile/mobile.css';
window.__checkout=[];window.__stripe=0;
createRoot(document.getElementById('root')).render(<MemoryRouter><Offer title="Upgrade plan" open isLimitReached={false} theme={{dark:'#1c1c1a',text:'#1c1c1a',surface:'#fff',border:'#e1e2dc',accent:'#597942',accentSoft:'#ebf2e1'}} onClose={()=>{}}/></MemoryRouter>);
`},bundle:true,write:false,outfile:'plans.js',format:'iife',jsx:'automatic',loader:{'.css':'css','.svg':'text','.woff2':'dataurl'},define:{'import.meta.env':JSON.stringify({VITE_STRIPE_PUBLISHABLE_KEY:'pk_test_fixture'})},plugins:[{name:'no-real-checkout',setup(b){
 b.onLoad({filter:/services\/api\.js$/},()=>({contents:`export const callAccountInfoApi=async()=>({status:'free',email:window.__guest?null:'qa@example.com',promo:{originalPrice:123.45,discountedPrice:99.99,discountPercentage:90}});export const callAccountVerifyApi=async()=>({});export const callCheckoutApi=async plan=>{window.__checkout.push(plan);return {isSuccess:true,clientSecret:'cs_test'};};`,loader:'js'}));
 b.onLoad({filter:/services\/dataService\.js$/},()=>({contents:'export const setPaymentIntent=(...args)=>{window.__paymentIntent=args;};export const getOverallAccuracy=()=>({accuracy:50,attemptsLeft:3});',loader:'js'}));
 b.onLoad({filter:/LoginModal\.jsx$/},()=>({contents:'export default function Login(){return "Sign in to continue";}',loader:'js'}));
 b.onResolve({filter:/^@stripe\/stripe-js$/},()=>({path:'stripe',namespace:'test'}));b.onLoad({filter:/.*/,namespace:'test'},()=>({contents:'export const loadStripe=async()=>{window.__stripe++;return {initEmbeddedCheckout:async()=>({mount:()=>{window.__mounted=true;}})};};',loader:'js'}));
}}]});
for(const width of [320,375,1280])for(const selectedPlan of ['monthly','yearly'])for(const guest of [false,true])test(`subscription UI ${width}px ${selectedPlan} ${guest?'guest':'signed in'}: both prices, selectable plans and working checkout`,async()=>{
 const browser=await puppeteer.launch({headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage();await page.setViewport({width,height:800});
  await page.setRequestInterception(true);page.on('request',req=>req.isNavigationRequest()?req.respond({status:200,contentType:'text/html',body:'<div id="root"></div>'}):req.abort());
  await page.goto('http://goodlang.test');await page.addStyleTag({content:':root{--surface:#fff;--text:#1c1c1a;--border:#e1e2dc;--dark:#1c1c1a;--accent:#597942;--accent-soft:#ebf2e1;--muted-text:#767676;--font-weight-bold:700}*{box-sizing:border-box}body{margin:0}'});
  await page.addStyleTag({content:bundle.outputFiles.find(file=>file.path.endsWith('.css')).text});await page.evaluate(guest=>{window.__guest=guest;},guest);await page.addScriptTag({content:bundle.outputFiles.find(file=>file.path.endsWith('.js')).text});
  await page.waitForSelector('input[value="yearly"]');
  const text=await page.$eval('[role="dialog"]',el=>el.innerText);assert.ok(text.includes('$5.99'));assert.ok(text.includes('$39.99'));assert.ok(text.includes('/ month'));assert.ok(text.includes('/ year'));assert.ok(!text.includes('$99.99')&&!text.includes('$123.45'));
  assert.equal(await page.$eval('input[value="yearly"]',el=>el.checked),true);
  await page.click('input[value="monthly"]');assert.equal(await page.$eval('input[value="monthly"]',el=>el.checked),true);await page.keyboard.press('ArrowRight');assert.equal(await page.$eval('input[value="yearly"]',el=>el.checked),true);
  const bounds=await page.$$eval('.gl-subscription-plan',els=>els.map(el=>{const r=el.getBoundingClientRect();return{left:r.left,right:r.right};}));assert.ok(bounds.every(box=>box.left>=0&&box.right<=width),JSON.stringify({width,bounds}));
  const subscribe=()=>page.evaluate(()=>[...document.querySelectorAll('button')].find(button=>button.textContent.trim()==='Subscribe').click());
  await page.click(`input[value="${selectedPlan}"]`);
  await subscribe();
  if(guest){
   await page.waitForFunction(()=>document.body.textContent.includes('Sign in to continue'));
   assert.deepEqual(await page.evaluate(()=>window.__paymentIntent),[true,selectedPlan]);
   assert.deepEqual(await page.evaluate(()=>window.__checkout),[]);
  }else{
   await page.waitForFunction(()=>window.__mounted===true);
   assert.deepEqual(await page.evaluate(()=>window.__checkout),[selectedPlan]);
  }

 }finally{await browser.close()}
});
