import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {readFile} from 'node:fs/promises';
const require=createRequire(import.meta.url);
const {default:puppeteer}=await import(require.resolve('../../../backend/node_modules/puppeteer/lib/esm/puppeteer/puppeteer.js'));
const bundle=await build({stdin:{resolveDir:fileURLToPath(new URL('../',import.meta.url)),loader:'jsx',contents:`
import React from'react';import{createRoot}from'react-dom/client';import Trainer from'./src/components/training/Trainer.jsx';import{getTrainingLevel}from'./src/services/trainingDirector.js';
localStorage.setItem('localization','uk-UA');localStorage.setItem('cookieConsent','accepted');
window.__requests=[];window.__events=[];window.__generations=0;window.__checks=0;window.__finishGeneration={};window.__finishCheck=null;window.__calibration=()=>getTrainingLevel().isCalibration;
function App(){const[route,setRoute]=React.useState('practice');window.__navigate=setRoute;return route==='practice'||route.startsWith('rule:')?<Trainer freeTraining nextLevel={route==='practice'?'managed':undefined} nextRule={route.startsWith('rule:')?route.slice(5):undefined} theme={{text:'#1c1c1a',dark:'#1c1c1a'}}/>:<p>{route}</p>;}createRoot(document.getElementById('root')).render(<App/>);
`},bundle:true,write:false,format:'iife',jsx:'automatic',loader:{'.css':'empty','.svg':'text','.txt':'text','.woff2':'dataurl'},define:{'import.meta.env':'{}'},plugins:[{name:'mock-paid-services-and-decoration',setup(b){
 b.onLoad({filter:/services\/api\.js$/},()=>({contents:`
export const callAccountInfoApi=async()=>({status:'paid',email:'qa@example.test'});export const callAccountVerifyApi=async()=>({});export const callDataSyncApi=async()=>({isSuccess:true});
export function callTranslateAPI(params){
 if(params.textToTranslate){const n=++window.__checks;window.__events.push('check:'+n);return new Promise(resolve=>{window.__finishCheck=()=>resolve({allowed:true,assessment:{meaning:'correct',grammar:params.practice.focus==='grammar'?'correct':'untested',word:params.practice.focus==='word'?'correct':'untested',otherGrammar:[{rule:'ARTICLES',outcome:'incorrect',fragment:'home',correction:'the home'}],usedWords:[],otherWords:[]}});});}
 const n=++window.__generations;window.__requests.push({...params.practice,level:params.level});window.__events.push('generate:'+n);return new Promise(resolve=>{window.__finishGeneration[n]=()=>resolve({allowed:true,textToTranslate:'Підготовлене речення '+n+'.',rules:params.rules,exercise:{...params.practice,id:'prepared-'+n,level:params.level,examples:['I went home.']},hint:'Past Simple: go → went.',skip:params.skip+1});});
}`,loader:'js'}));
 b.onLoad({filter:/marathonService\.js$/},()=>({contents:`export const readAccountInfoFromLS=()=>({status:'paid'});export const marathonService={isInMarathon:()=>false,isMarathonView:async()=>false,isMarathonViewSync:()=>false};`,loader:'js'}));
 b.onLoad({filter:/gaService\.js$/},()=>({contents:'export const ensureAnalytics=()=>{};export const trackMetaCustomEvent=()=>{};export const trackPageView=()=>{};',loader:'js'}));
 b.onLoad({filter:/logger\.js$/},()=>({contents:'export const logInfo=()=>{};export const logWarning=()=>{};export const logError=()=>{};',loader:'js'}));
 b.onLoad({filter:/minimumEvaluationDuration\.mjs$/},()=>({contents:'export const withMinimumEvaluationDuration=fn=>fn();',loader:'js'}));
 b.onLoad({filter:/shakespeareAnimation\.js$/},()=>({contents:`export const TRAINER_ANIMATION_EVENTS={START:'start',NEXT_SENTENCE:'next'};export const TRAINER_ANIMATION_PENDING_KEY='animation';export const createShakespeareTrainerAnimation=()=>({skeleton:{},animation:{reset(){},render(){},emit(){}}});`,loader:'js'}));
 b.onLoad({filter:/busAnimation\.js$/},()=>({contents:'export const createBusTrainerAnimation=()=>({skeletons:{},animation:{reset(){},render(){},emit(){}}});',loader:'js'}));
 b.onLoad({filter:/FrogEvaluationAnimation\.jsx$/},()=>({contents:'export default function Frog({active}){return active?<div data-testid="checking-frog">Checking</div>:null;}',loader:'jsx'}));
 b.onLoad({filter:/(SkeletalAnimation|CookieConsentModal|MarathonInfoModal|LimitModal|TermsOfUseModal|LoginModal)\.jsx$/},()=>({contents:'export default function Decoration(){return null;}',loader:'jsx'}));
}}]});
test('rule trainers keep independent current tasks, drafts and one upcoming sentence through mounted route changes', async()=>{
 const browser=await puppeteer.launch({headless:true,args:['--no-sandbox']});
 try {
  const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.setRequestInterception(true);page.on('request',req=>req.isNavigationRequest()?req.respond({status:200,contentType:'text/html',body:'<div id="root"></div>'}):req.abort());
  await page.goto('https://goodlang.test');await page.addScriptTag({content:bundle.outputFiles[0].text});
  await page.waitForSelector('textarea');
  await page.type('textarea','Main draft');
  await page.evaluate(()=>window.__navigate('rule:DEMONSTRATIVES'));
  await page.waitForFunction(()=>window.__generations===1);
  await page.evaluate(()=>window.__finishGeneration[1]());
  await page.waitForFunction(()=>window.__generations===2);
  await page.type('textarea','These are apples.');
  await page.evaluate(()=>window.__navigate('rule:ARTICLES'));
  await page.waitForFunction(()=>window.__generations===3);
  await page.evaluate(()=>window.__finishGeneration[3]());
  await page.waitForFunction(()=>window.__generations===4);
  await page.evaluate(()=>{window.__finishGeneration[2]();window.__finishGeneration[4]();});
  for(const [route,text,draft] of [['rule:DEMONSTRATIVES','Підготовлене речення 1.','These are apples.'],['practice',null,'Main draft'],['rule:ARTICLES','Підготовлене речення 3.','']]) {
   await page.evaluate(route=>window.__navigate(route),route);
   await page.waitForFunction(draft=>document.querySelector('textarea')?.value===draft,{},draft);
   if(text)assert.ok(await page.evaluate(text=>document.body.textContent.includes(text),text));
   assert.equal(await page.evaluate(()=>window.__generations),4,'Each rule trainer keeps its one prepared sentence');
  }
  assert.deepEqual(await page.evaluate(()=>window.__requests.map(p=>[p.focus,p.rule])),[['grammar','DEMONSTRATIVES'],['grammar','DEMONSTRATIVES'],['grammar','ARTICLES'],['grammar','ARTICLES']]);
  await page.evaluate(()=>window.__navigate('rule:DEMONSTRATIVES'));
  await page.waitForFunction(()=>document.querySelector('textarea')?.value==='These are apples.');
  await page.evaluate(()=>Array.from(document.querySelectorAll('button')).find(el=>el.textContent.trim()==='Check answer').click());
  await page.waitForFunction(()=>window.__checks===1);await page.evaluate(()=>window.__finishCheck());
  await page.waitForFunction(()=>Array.from(document.querySelectorAll('button')).some(el=>el.textContent.trim()==='Continue'));
  await page.evaluate(()=>Array.from(document.querySelectorAll('button')).find(el=>el.textContent.trim()==='Continue').click());
  await page.waitForFunction(()=>window.__generations===5);
  assert.ok(await page.evaluate(()=>document.body.textContent.includes('Підготовлене речення 2.')));
  assert.deepEqual(await page.evaluate(()=>[window.__requests[4].focus,window.__requests[4].rule]),['grammar','DEMONSTRATIVES']);
  assert.deepEqual(errors,[]);
 } finally {await browser.close();}
});

for(const width of [390,1280])test(`actual Trainer ${width}px: calibration prepares after evaluation and consumes ready and pending choices`,async()=>{
const browser=await puppeteer.launch({headless:true,args:['--no-sandbox']});
try{
 const page=await browser.newPage();await page.setViewport({width,height:900});const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.setRequestInterception(true);page.on('request',req=>req.isNavigationRequest()?req.respond({status:200,contentType:'text/html',body:'<div id="root"></div>'}):req.abort());
 await page.goto('https://goodlang.test');await page.addScriptTag({content:bundle.outputFiles[0].text});
 await page.waitForSelector('textarea');assert.equal(await page.evaluate(()=>window.__calibration()),true);
 assert.deepEqual(await page.evaluate(()=>window.__events),[],'Calibration waits for the result');
 const click=label=>page.evaluate(label=>Array.from(document.querySelectorAll('button')).find(el=>el.textContent.trim()===label).click(),label);
 await page.type('textarea','I went home.');await click('Check answer');await page.waitForFunction(()=>window.__checks===1);
 assert.equal(await page.evaluate(()=>window.__generations),0,'Checking must finish before the next level is selected');
 await page.evaluate(()=>window.__finishCheck());await page.waitForFunction(()=>Array.from(document.querySelectorAll('button')).some(el=>el.textContent.trim()==='Continue'));
 await page.waitForFunction(()=>window.__generations===1);
 assert.equal(await page.evaluate(()=>window.__requests[0].level),'B2');
 await page.evaluate(()=>window.__finishGeneration[1]());
 await click('Continue');await page.waitForFunction(()=>document.querySelector('textarea')&&document.body.textContent.includes('Підготовлене речення 1.'));
 assert.deepEqual(await page.evaluate(()=>window.__events),['check:1','generate:1']);
 await page.type('textarea','I went home.');await click('Check answer');await page.waitForFunction(()=>window.__checks===2);
 await page.evaluate(()=>window.__finishCheck());await page.waitForFunction(()=>Array.from(document.querySelectorAll('button')).some(el=>el.textContent.trim()==='Continue'));
 await click('Continue');await page.waitForSelector('.gl-sentence-skeleton');
 assert.equal(await page.evaluate(()=>window.__generations),2,'Continue waits for the original pending task without regeneration');
 await page.evaluate(()=>window.__finishGeneration[2]());await page.waitForFunction(()=>document.body.textContent.includes('Підготовлене речення 2.'));
 assert.equal(await page.evaluate(()=>window.__requests[1].level),'C1');
 assert.equal(await page.evaluate(()=>new Set(['PRESENT_PERFECT',...window.__requests.map(p=>p.rule)]).size),3);
 assert.deepEqual(await page.evaluate(()=>window.__events),['check:1','generate:1','check:2','generate:2']);assert.deepEqual(errors,[]);
}finally{await browser.close();}
});

for(const width of [390,1280])for(const finishAway of [false,true])test(`actual Trainer ${width}px: submitted check survives navigation, finishAway=${finishAway}`,async()=>{
 const browser=await puppeteer.launch({headless:true,args:['--no-sandbox']});
 try{
 const page=await browser.newPage();await page.setViewport({width,height:900});const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.setRequestInterception(true);page.on('request',req=>req.isNavigationRequest()?req.respond({status:200,contentType:'text/html',body:'<div id="root"></div>'}):req.abort());
 await page.goto('https://goodlang.test');await page.addScriptTag({content:bundle.outputFiles[0].text});
 await page.waitForSelector('textarea');await page.type('textarea','I went home.');
 await page.evaluate(()=>Array.from(document.querySelectorAll('button')).find(el=>el.textContent.trim()==='Check answer').click());
 await page.waitForFunction(()=>window.__checks===1);await page.waitForSelector('[data-testid="checking-frog"]');
 await page.evaluate(()=>window.__navigate('grammar'));await page.waitForFunction(()=>document.body.textContent==='grammar');
 await page.evaluate(()=>window.__navigate('vocabulary'));await page.waitForFunction(()=>document.body.textContent==='vocabulary');
 if(finishAway){await page.evaluate(()=>window.__finishCheck());await page.waitForFunction(()=>Object.keys(localStorage).some(key=>key.startsWith('trainer_task_cache:')&&JSON.parse(localStorage.getItem(key))?.feedbackState?.mode==='next'));}
 await page.evaluate(()=>window.__navigate('practice'));
 if(!finishAway){await page.waitForSelector('[data-testid="checking-frog"]');assert.equal(await page.$eval('textarea',el=>el.value),'I went home.');assert.equal(await page.$eval('textarea',el=>el.disabled||el.readOnly),true);await page.evaluate(()=>window.__finishCheck());}
 await page.waitForFunction(()=>Array.from(document.querySelectorAll('button')).some(el=>el.textContent.trim()==='Continue'));
 assert.equal(await page.evaluate(()=>window.__checks),1,'No repeated check or duplicate quota consumption');assert.equal(await page.$('[data-testid="checking-frog"]'),null);
 await page.evaluate(()=>window.__navigate('grammar'));await page.waitForFunction(()=>document.body.textContent==='grammar');await page.evaluate(()=>window.__navigate('practice'));
 await page.waitForFunction(()=>Array.from(document.querySelectorAll('button')).some(el=>el.textContent.trim()==='Continue'));assert.equal(await page.evaluate(()=>window.__checks),1);assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});

for(const width of [375,1280])test(`Show answer ${width}px: simple card, same-sentence retry and unchanged prefetch`,async()=>{
 const browser=await puppeteer.launch({headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage();await page.setViewport({width,height:900});
  await page.setRequestInterception(true);page.on('request',req=>req.isNavigationRequest()?req.respond({status:200,contentType:'text/html',body:'<div id="root"></div>'}):req.abort());
  await page.goto('https://goodlang.test');
  const css=(await readFile(new URL('../src/components/mobile/mobile.css',import.meta.url),'utf8'))+(await readFile(new URL('../src/components/training/translationPractice.css',import.meta.url),'utf8'));
  await page.addStyleTag({content:css+':root{--surface:#fff;--text:#1c1c1a;--dark:#1c1c1a;--border:#e1e2dc;--muted-text:#767676;--accent:#597942;--font-weight-bold:700;--font-weight-regular:400;--font-weight-semibold:600}body{margin:0}'});
  await page.addScriptTag({content:bundle.outputFiles[0].text});await page.waitForSelector('textarea');
  const source=await page.$eval(width<915?'.gl-exercise-sentence':'.gl-task-prompt',el=>el.textContent).catch(()=>null);
  const click=label=>page.evaluate(label=>[...document.querySelectorAll('button')].find(el=>el.textContent.trim()===label)?.click(),label);
  await page.type('textarea','My draft');await click('Show answer');await page.waitForSelector('.gl-answer-feedback.is-revealed');
  const original=await page.$eval('.is-original .gl-answer-sentence',el=>el.textContent);if(source)assert.equal(original,source);
  assert.equal(await page.$('.is-answer'),null);assert.equal(await page.$eval('.is-correct .gl-answer-row-heading',el=>getComputedStyle(el).display),'none');
  assert.equal(await page.$eval('.is-correct .gl-answer-sentence',el=>getComputedStyle(el).fontWeight),'700');
  const geometry=await page.evaluate(()=>{const a=document.querySelector('.gl-answer-result-actions .gl-primary').getBoundingClientRect(),b=document.querySelector('.gl-answer-retry').getBoundingClientRect();return{continueTop:a.top,continueBottom:a.bottom,retryTop:b.top,continueLeft:a.left,retryLeft:b.left};});
  if(width<915)assert.ok(geometry.retryTop>=geometry.continueBottom,'Try it myself sits below Continue');else assert.equal(geometry.continueTop,geometry.retryTop);
  const before=await page.evaluate(()=>[window.__generations,window.__checks]);await click('Try it myself');await page.waitForSelector('textarea');
  assert.equal(await page.$eval('textarea',el=>el.value),'');assert.equal(await page.evaluate(()=>document.activeElement?.tagName),'TEXTAREA');assert.deepEqual(await page.evaluate(()=>[window.__generations,window.__checks]),before);
  await click('Show answer');await page.waitForSelector('.gl-answer-feedback.is-revealed');assert.equal(await page.$eval('.is-original .gl-answer-sentence',el=>el.textContent),original);
  await click('Try it myself');await page.waitForSelector('textarea');await page.evaluate(()=>window.__navigate('grammar'));await page.waitForSelector('p');await page.evaluate(()=>window.__navigate('practice'));await page.waitForSelector('textarea');assert.equal(await page.$eval('textarea',el=>el.value),'','Retry restores correctly after route navigation');
  await click('Show answer');await page.waitForSelector('.gl-answer-feedback.is-revealed');await click('Continue');await page.waitForFunction(()=>window.__generations===1);await page.evaluate(()=>window.__finishGeneration[1]());await page.waitForSelector('textarea');
  await page.waitForFunction(()=>document.body.textContent.includes('Підготовлене речення 1.'));
 }finally{await browser.close()}
});
