import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
const require = createRequire(import.meta.url);
const {default: puppeteer} = await import(require.resolve('../../../backend/node_modules/puppeteer/lib/esm/puppeteer/puppeteer.js'));
const bundle = await build({stdin:{resolveDir:fileURLToPath(new URL('../',import.meta.url)),loader:'jsx',contents:`
import React from 'react';import{createRoot}from'react-dom/client';import{BrowserRouter,Routes,Route}from'react-router-dom';import Payment from'./src/components/subscription/PaymentSuccess.jsx';
window.__calls=0;window.__purchases=0;window.__previous=0;window.__mode=new URLSearchParams(location.search).get('mode')||'paid';localStorage.setItem('paymentIntentType','subscription');
createRoot(document.getElementById('root')).render(<BrowserRouter><Routes><Route path="/payment/success" element={<Payment/>}/><Route path="/trainer" element={<p>Practice destination</p>}/><Route path="/profile" element={<p>Account destination</p>}/></Routes></BrowserRouter>);
`},bundle:true,write:false,outfile:'payment-test.js',format:'iife',jsx:'automatic',loader:{'.svg':'text','.woff2':'dataurl'},define:{'import.meta.env':'{}'},plugins:[{name:'mock-account-boundary',setup(b){
 b.onLoad({filter:/services\/api\.js$/},()=>({contents:`export async function callAccountInfoApi(){window.__calls++;if(window.__mode==='error')throw Error('offline');if(window.__mode==='pending')return{status:'free'};if(window.__mode==='waiting')return new Promise(resolve=>window.__resolveAccount=resolve);return{status:'paid',isInMarathon:true};}`,loader:'js'}));
 b.onLoad({filter:/services\/dataService\.js$/},()=>({contents:`export function setPaymentIntent(value){window.__intent=value;}`,loader:'js'}));
 b.onLoad({filter:/marathonService\.js$/},()=>({contents:`export function syncPrevAccountInfoToLS(){window.__previous++;}`,loader:'js'}));
 b.onLoad({filter:/gaService\.js$/},()=>({contents:`export function trackMetaEvent(){window.__purchases++;}`,loader:'js'}));
}}]});
async function open(width,query='') {
 const browser=await puppeteer.launch({headless:true,args:['--no-sandbox']});
 const page=await browser.newPage();await page.setViewport({width,height:900});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.setRequestInterception(true);page.on('request',req=>req.isNavigationRequest()?req.respond({status:200,contentType:'text/html',body:'<div id="root"></div>'}):req.abort());
 await page.goto('https://goodlang.test/payment/success'+query);
 await page.addStyleTag({content:bundle.outputFiles.find(file=>file.path.endsWith('.css')).text});
 await page.addScriptTag({content:bundle.outputFiles.find(file=>file.path.endsWith('.js')).text});
 return{browser,page,errors,click:label=>page.evaluate(label=>Array.from(document.querySelectorAll('button,a')).find(el=>el.textContent.trim()===label).click(),label)};
}
for(const width of[390,1280])test(`payment return ${width}px: confirmed access uses branded responsive layout and returns to practice`,async()=>{
 const ui=await open(width);const{page}=ui;
 try{
 await page.waitForFunction(()=>document.querySelector('h1')?.textContent==='You’re all set');await page.evaluate(()=>document.fonts.ready);
 assert.equal(await page.evaluate(()=>window.__purchases),1);assert.equal(await page.evaluate(()=>window.__calls),1);
 assert.equal(await page.evaluate(()=>localStorage.getItem('paymentIntentType')),null);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 const bounds=await page.$eval('.payment-return-card',el=>{const r=el.getBoundingClientRect();return{x:r.x,width:r.width};});
 assert.ok(bounds.width<=480);assert.ok(Math.abs(bounds.x+bounds.width/2-width/2)<2);
 assert.equal(await page.$('.payment-return-icon'),null);
 assert.equal(await page.evaluate(()=>document.body.textContent.includes('View your account')||document.body.textContent.includes('Need a hand?')),false);
 assert.equal(await page.$eval('.payment-return-card',el=>el.lastElementChild.lastElementChild.className),'payment-return-primary');
 await page.screenshot({path:'/private/tmp/goodlang-payment-return-'+width+'.png'});
 await ui.click('Continue practising');await page.waitForFunction(()=>document.body.textContent==='Practice destination');
 assert.deepEqual(ui.errors,[]);
 }finally{await ui.browser.close();}
});
test('payment return waits for account confirmation, bounds polling, and retries without claiming a successful payment',async()=>{
 const ui=await open(390,'?mode=waiting');const{page}=ui;
 try{
 await page.waitForFunction(()=>typeof window.__resolveAccount==='function');
 assert.match(await page.$eval('h1',el=>el.textContent),/Confirming/);assert.equal(await page.evaluate(()=>window.__purchases),0);
 await page.evaluate(()=>{window.__mode='pending';window.__resolveAccount({status:'free'});});
 await page.waitForFunction(()=>document.querySelector('h1')?.textContent==='Almost there',{timeout:8000});
 assert.equal(await page.evaluate(()=>window.__calls),4);assert.equal(await page.evaluate(()=>window.__purchases),0);
 assert.equal(await page.evaluate(()=>document.body.textContent.includes('Unlimited translation checks')),false);
 await page.evaluate(()=>window.__mode='paid');await ui.click('Check again');
 await page.waitForFunction(()=>document.querySelector('h1')?.textContent==='You’re all set');assert.equal(await page.evaluate(()=>window.__purchases),1);
 }finally{await ui.browser.close();}
});
test('payment return has a recoverable account error and a clean success screen after confirmation',async()=>{
 const ui=await open(1280,'?mode=error');const{page}=ui;
 try{
 await page.waitForFunction(()=>document.querySelector('h1')?.textContent==='Let’s check your access');
 assert.equal(await page.evaluate(()=>window.__purchases),0);
 await page.evaluate(()=>window.__mode='paid');await ui.click('Check again');await page.waitForFunction(()=>document.querySelector('h1')?.textContent==='You’re all set');
 assert.equal(await page.$('.payment-return-icon'),null);
 await ui.click('Continue practising');await page.waitForFunction(()=>document.body.textContent==='Practice destination');
 }finally{await ui.browser.close();}
});
test('hosted native Checkout offers an app return without trusting URL parameters or the browser account',async()=>{
 const ui=await open(390,'?session_id=test-session');const{page}=ui;
 try{
 await page.waitForFunction(()=>document.querySelector('h1')?.textContent==='Continue in GoodLang');
 assert.equal(await page.evaluate(()=>window.__calls),0);assert.equal(await page.evaluate(()=>window.__purchases),0);
 assert.equal(await page.$eval('a.payment-return-primary',el=>el.getAttribute('href')),'goodlang://trainer');
 assert.equal(await page.evaluate(()=>document.body.textContent.includes('subscription is active')),false);
 await ui.click('Continue on the web');await page.waitForFunction(()=>document.body.textContent==='Practice destination');
 }finally{await ui.browser.close();}
});
test('marathon return preserves its account snapshot and confirms marathon access',async()=>{
 const ui=await open(1280,'?type=marathon');const{page}=ui;
 try{
 await page.waitForFunction(()=>document.querySelector('h1')?.textContent==='You’re all set');
 assert.equal(await page.evaluate(()=>window.__previous),1);assert.match(await page.$eval('.payment-return-status',el=>el.textContent),/marathon is ready/);
 await ui.click('Go to marathon');await page.waitForFunction(()=>document.body.textContent==='Practice destination');
 }finally{await ui.browser.close();}
});
