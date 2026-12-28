import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
const require=createRequire(import.meta.url);
const {default:puppeteer}=await import(require.resolve('../../../backend/node_modules/puppeteer/lib/esm/puppeteer/puppeteer.js'));
const root=fileURLToPath(new URL('../',import.meta.url));
const bundle=await build({stdin:{resolveDir:root,loader:'jsx',contents:`
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import TaskCard from './src/components/training/TaskCard.jsx';
import useCountdown from './src/hooks/useFreeCheckCountdown.js';
window.__clock=Date.now();Date.now=()=>window.__clock;
window.__actions={check:0,reveal:0,replace:0};
function App(){
 const [deadline]=useState(Date.now()+5000),[answer,setAnswer]=useState('My saved answer.');
 const seconds=useCountdown(deadline);
 return <TaskCard taskText="Речення." answer={answer} setAnswer={setAnswer} locked={seconds>0}
  waitTimeSeconds={seconds} mainBtnText="Check answer" theme={{}} loading={false}
  onShowExample={()=>window.__actions.reveal++} onReplaceExercise={()=>window.__actions.replace++}
  onMainButtonClick={()=>window.__actions.check++} />;
}
createRoot(document.getElementById('root')).render(<App/>);
`},bundle:true,write:false,format:'iife',jsx:'automatic',loader:{'.css':'empty','.svg':'text'},define:{'import.meta.env':'{}'},plugins:[{name:'no-api',setup(b){
 b.onLoad({filter:/marathonService\.js$/},()=>({contents:'export const marathonService={isMarathonView:async()=>false};',loader:'js'}));
 b.onLoad({filter:/mobileCopy\.js$/},()=>({contents:'export const mobileCopy=(_uk,en)=>en;',loader:'js'}));
}}]});
for(const width of [390,1280])test(`web ${width}px: all practice actions lock with the countdown and re-enable without reloading`,async()=>{
 const browser=await puppeteer.launch({headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage();await page.setViewport({width,height:900});
  await page.setRequestInterception(true);page.on('request',request=>request.abort());
  await page.setContent('<div id="root"></div>');await page.addScriptTag({content:bundle.outputFiles[0].text});
  await page.waitForFunction(()=>document.querySelector('button')&&document.body.textContent.includes('Try again in 00:00:05'));
  const read=()=>page.evaluate(()=>Array.from(document.querySelectorAll('button')).map(button=>({text:button.textContent.trim(),disabled:button.disabled})));
  let buttons=await read();
  for(const name of ['Try again in 00:00:05','Show answer','Try another sentence'])assert.ok(buttons.some(button=>button.text===name&&button.disabled));
  await page.evaluate(()=>document.querySelectorAll('button').forEach(button=>button.click()));
  assert.deepEqual(await page.evaluate(()=>window.__actions),{check:0,reveal:0,replace:0});
  assert.equal(await page.evaluate(()=>document.body.textContent.split('Try again in').length-1),1);
  await page.evaluate(()=>{window.__clock+=1000;});
  await page.waitForFunction(()=>document.body.textContent.includes('Try again in 00:00:04'));
  await page.evaluate(()=>{window.__clock+=2000;window.dispatchEvent(new Event('focus'));});
  await page.waitForFunction(()=>document.body.textContent.includes('Try again in 00:00:02'));
  await page.evaluate(()=>{window.__clock+=2000;document.dispatchEvent(new Event('visibilitychange'));});
  await page.waitForFunction(()=>Array.from(document.querySelectorAll('button')).some(button=>button.textContent.trim()==='Check answer'&&!button.disabled));
  buttons=await read();for(const name of ['Check answer','Show answer','Try another sentence'])assert.ok(buttons.some(button=>button.text===name&&!button.disabled));
  assert.equal(await page.$eval('textarea',input=>input.value),'My saved answer.');
  assert.deepEqual(await page.evaluate(()=>window.__actions),{check:0,reveal:0,replace:0});
 }finally{await browser.close();}
});
