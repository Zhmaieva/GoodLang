import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
const require=createRequire(import.meta.url);
const {default:puppeteer}=await import(require.resolve('../../../backend/node_modules/puppeteer/lib/esm/puppeteer/puppeteer.js'));
const bundle=await build({stdin:{resolveDir:fileURLToPath(new URL('../',import.meta.url)),loader:'jsx',contents:`
import React,{useState}from'react';import{createRoot}from'react-dom/client';import TaskCard from'./src/components/training/TaskCard.jsx';
function App(){const[account,setAccount]=useState({status:'free',email:null,freeChecksLimit:5,freeChecksRemaining:5}),[answer,setAnswer]=useState('My answer.');window.__account=setAccount;window.__signIns=window.__signIns||0;
return <TaskCard taskText="Речення." theme={{}} answer={answer} setAnswer={setAnswer} account={account} onSignIn={()=>window.__signIns++} locked={account.freeChecksRemaining===0} waitTimeSeconds={account.freeChecksRemaining===0?3600:0} loading={false} mainBtnText="Check answer" onMainButtonClick={()=>{}} onShowExample={()=>{}} onReplaceExercise={()=>{}}/>;}
createRoot(document.getElementById('root')).render(<App/>);
`},bundle:true,write:false,format:'iife',jsx:'automatic',loader:{'.css':'empty','.svg':'text'},define:{'import.meta.env':'{}'},plugins:[{name:'no-api',setup(b){b.onLoad({filter:/marathonService\.js$/},()=>({contents:'export const marathonService={isMarathonView:async()=>false};',loader:'js'}));}}]});
for(const width of [390,1280])test(`free practice ${width}px: remaining-check counts stay hidden while cooldown and registration unlock work`,async()=>{
const browser=await puppeteer.launch({headless:true,args:['--no-sandbox']});
try{
 const page=await browser.newPage();await page.setViewport({width,height:900});await page.setRequestInterception(true);page.on('request',req=>req.abort());
 await page.setContent('<div id="root"></div>');await page.addScriptTag({content:bundle.outputFiles[0].text});
 await page.waitForSelector('textarea');
 assert.doesNotMatch(await page.evaluate(()=>document.body.textContent),/\d+ free checks? left/);
 await page.evaluate(()=>window.__account({status:'free',email:null,freeChecksLimit:5,freeChecksRemaining:1}));
 await page.evaluate(()=>new Promise(requestAnimationFrame));
 assert.doesNotMatch(await page.evaluate(()=>document.body.textContent),/\d+ free checks? left/);
 await page.evaluate(()=>window.__account({status:'free',email:null,freeChecksLimit:5,freeChecksRemaining:0}));
 await page.waitForFunction(()=>document.body.textContent.includes('Sign in to unlock 3 more free checks'));
 const states=await page.$$eval('button',els=>els.map(el=>({label:el.textContent.trim(),disabled:el.disabled})));
 for(const label of ['Try again in 01:00:00','Show answer','Try another sentence'])assert.ok(states.some(el=>el.label===label&&el.disabled));
 assert.ok(states.some(el=>el.label==='Sign in to unlock 3 more free checks'&&!el.disabled));
 assert.equal(await page.evaluate(()=>document.body.textContent.includes('0 free checks')),false);
 await page.evaluate(()=>Array.from(document.querySelectorAll('button')).find(el=>el.textContent.includes('Sign in to unlock')).click());assert.equal(await page.evaluate(()=>window.__signIns),1);
 await page.evaluate(()=>window.__account({status:'free',email:'new@example.test',freeChecksLimit:8,freeChecksRemaining:3}));
 await page.evaluate(()=>new Promise(requestAnimationFrame));
 assert.doesNotMatch(await page.evaluate(()=>document.body.textContent),/\d+ free checks? left/);
 assert.equal(await page.evaluate(()=>document.body.textContent.includes('Sign in to unlock')),false);
 assert.equal(await page.$eval('textarea',el=>el.value),'My answer.');
 await page.evaluate(()=>window.__account({status:'paid',email:'new@example.test',freeChecksRemaining:null}));
 await page.waitForFunction(()=>!document.body.textContent.includes('free checks left'));
}finally{await browser.close();}
});
