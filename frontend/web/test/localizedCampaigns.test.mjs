import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
const require=createRequire(import.meta.url);
const {default:puppeteer}=await import(require.resolve('../../../backend/node_modules/puppeteer/lib/esm/puppeteer/puppeteer.js'));
const bundle=await build({stdin:{resolveDir:fileURLToPath(new URL('../',import.meta.url)),loader:'jsx',contents:`
import React from 'react';import{createRoot}from'react-dom/client';import{BrowserRouter,Routes,Route}from'react-router-dom';import Page from './src/components/pages/CampaignPracticePage.jsx';
createRoot(document.getElementById('root')).render(<BrowserRouter><Routes><Route path="/try/:exerciseId" element={<Page theme={{}}/>}/><Route path="/trainer" element={<p>Practice destination</p>}/></Routes></BrowserRouter>);
`},bundle:true,write:false,format:'iife',jsx:'automatic',loader:{'.css':'empty'},define:{'import.meta.env':'{}'},plugins:[{name:'campaign-boundaries',setup(b){
 b.onLoad({filter:/AppShell\.jsx$/},()=>({contents:"export default function AppShell({children}){return children}",loader:'jsx'}));
 b.onLoad({filter:/SiteHeader\.jsx$|FrogEvaluationAnimation\.jsx$/},()=>({contents:"export default function Empty(){return null}",loader:'jsx'}));
 b.onLoad({filter:/TaskCard\.jsx$/},()=>({contents:`export default function Task({taskText,hint,onShowExample,onReplaceExercise}){return <><h1>{taskText}</h1><p>{hint}</p><button onClick={onShowExample}>Show answer</button><button onClick={onReplaceExercise}>Try another sentence</button></>}`,loader:'jsx'}));
 b.onLoad({filter:/MobileAnswerFeedback\.jsx$/},()=>({contents:`export default function Feedback({source,correctAnswer,onContinue}){return <><h1>{source}</h1><p>{correctAnswer}</p><button onClick={onContinue}>Continue</button></>}`,loader:'jsx'}));
 b.onLoad({filter:/useMobileLayout\.js$/},()=>({contents:'export default ()=>false;',loader:'js'}));
 b.onLoad({filter:/useExerciseViewport\.js$/},()=>({contents:'export default ()=>{};',loader:'js'}));
 b.onLoad({filter:/services\/api\.js$/},()=>({contents:"export async function callCampaignPracticeApi(){throw Error('No API during browser test');}",loader:'js'}));
 b.onLoad({filter:/gaService\.js$/},()=>({contents:'export function trackMetaCustomEvent(){}',loader:'js'}));
}}]});
for(const [first,source,next,nextSource,locale] of [
 ['phone-battery-ko','휴대폰 배터리가 다 됐어요.','on-my-way-ko','벌써 가고 있어요.','ko-KR'],
 ['not-on-purpose-es','No lo hice a propósito.','thanks-reminder-es','Menos mal que me lo has recordado.','es-ES'],
 ['kettle-it','Metti su il bollitore.','queue-it','Sono dietro di te in fila.','it-IT'],
])test(`ad deep links ${locale} open both translations, retain UTM and continue in the same language`,async()=>{
 const browser=await puppeteer.launch({headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.setRequestInterception(true);page.on('request',req=>req.isNavigationRequest()?req.respond({status:200,contentType:'text/html',body:'<div id="root"></div>'}):req.abort());
  await page.goto(`https://goodlang.test/try/${first}?utm_source=meta&utm_campaign=test`);
  await page.addScriptTag({content:bundle.outputFiles[0].text});await page.waitForSelector('h1');
  assert.equal(await page.$eval('h1',el=>el.textContent),source);
  await page.evaluate(()=>[...document.querySelectorAll('button')].find(el=>el.textContent==='Try another sentence').click());
  await page.waitForFunction(source=>document.querySelector('h1')?.textContent===source,{},nextSource);
  assert.equal(new URL(page.url()).pathname,`/try/${next}`);assert.equal(new URL(page.url()).searchParams.get('utm_source'),'meta');
  await page.evaluate(()=>[...document.querySelectorAll('button')].find(el=>el.textContent==='Show answer').click());
  await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(el=>el.textContent==='Continue'));
  await page.evaluate(()=>[...document.querySelectorAll('button')].find(el=>el.textContent==='Continue').click());
  await page.waitForFunction(()=>location.pathname==='/trainer');
  assert.equal(await page.evaluate(()=>localStorage.getItem('localization')),locale);assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});
