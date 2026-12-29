import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
const require=createRequire(import.meta.url);
const {default:puppeteer}=await import(require.resolve('../../../backend/node_modules/puppeteer/lib/esm/puppeteer/puppeteer.js'));
const bundle=await build({stdin:{resolveDir:fileURLToPath(new URL('../',import.meta.url)),loader:'jsx',contents:`
import React,{useState}from'react';import{createRoot}from'react-dom/client';import Plan from'./src/components/subscription/AccountStatusModal.jsx';
window.__calls=0;window.__mode='failure';
function App(){const[account,setAccount]=useState({status:'paid',canManageSubscription:true});window.__account=setAccount;
return <Plan accountInfo={account} status="paid" title="Current plan" open theme={{dark:'#1c1c1a',text:'#1c1c1a',surface:'#fff'}} onClose={()=>{}}/>;}
createRoot(document.getElementById('root')).render(<App/>);
`},bundle:true,write:false,format:'iife',jsx:'automatic',loader:{'.css':'empty','.svg':'text'},define:{'import.meta.env':'{}'},plugins:[{name:'mock-requests-and-modal-hosts',setup(b){
 b.onLoad({filter:/services\/api\.js$/},()=>({contents:`export async function callManageSubscriptionApi(){window.__calls++;if(window.__mode==='unavailable')throw Object.assign(Error('Unavailable'),{code:'BILLING_PORTAL_UNAVAILABLE'});if(window.__mode==='failure')throw Error('Network failed');return {url:'https://billing.example.test/session'};}`,loader:'js'}));
 b.onLoad({filter:/marathonService\.js$/},()=>({contents:'export const marathonService={isInMarathon:()=>false};',loader:'js'}));
 b.onLoad({filter:/analyticsLogic\.js$/},()=>({contents:'export const fmtDate=()=>"date";',loader:'js'}));
 b.onLoad({filter:/LoginModal\.jsx$/},()=>({contents:'export default function Login(){return null;}',loader:'jsx'}));
 b.onLoad({filter:/(ModalShell|MobileSheet)\.jsx$/},()=>({contents:'export default function Host({children,footer}){return <div>{children}{footer}</div>}',loader:'jsx'}));
 b.onLoad({filter:/MobileSubscriptionSheet\.jsx$/},()=>({contents:'export function SubscriptionBenefits(){return null;}',loader:'jsx'}));
}}]});
for(const width of [390,1280])test(`subscription management ${width}px: errors are visible, unavailable billing uses support, and a valid portal opens`,async()=>{
const browser=await puppeteer.launch({headless:true,args:['--no-sandbox']});
try{
 const page=await browser.newPage();await page.setViewport({width,height:900});
 await page.setRequestInterception(true);page.on('request',req=>req.isNavigationRequest()?req.respond({status:200,contentType:'text/html',body:'<div id="root"></div>'}):req.abort());
 await page.goto('https://goodlang.test');await page.addScriptTag({content:bundle.outputFiles[0].text});
 const click=label=>page.evaluate(label=>Array.from(document.querySelectorAll('button')).find(el=>el.textContent.trim()===label).click(),label);
 await page.waitForFunction(()=>document.body.textContent.includes('Manage subscription'));
 await click('Manage subscription');await page.waitForSelector('[role="alert"]');
 assert.match(await page.$eval('[role="alert"]',el=>el.textContent),/couldn’t open billing/);
 assert.equal(await page.evaluate(()=>window.__calls),1);
 await page.evaluate(()=>window.__mode='unavailable');await click('Manage subscription');
 await page.waitForFunction(()=>document.body.textContent.includes('Contact support'));
 assert.match(await page.$eval('[role="alert"]',el=>el.textContent),/not available for this account/);
 await page.evaluate(()=>window.__account({status:'paid',canManageSubscription:false}));
 await page.waitForFunction(()=>!document.querySelector('[role="alert"]'));
 assert.equal(await page.evaluate(()=>document.body.textContent.includes('Manage subscription')),false);
 assert.equal(await page.evaluate(()=>window.__calls),2);
 await page.evaluate(()=>{window.__mode='success';window.__account({status:'paid',canManageSubscription:true});});
 await page.waitForFunction(()=>document.body.textContent.includes('Manage subscription'));
 await Promise.all([page.waitForNavigation(),click('Manage subscription')]);
 assert.equal(page.url(),'https://billing.example.test/session');
}finally{await browser.close();}
});
