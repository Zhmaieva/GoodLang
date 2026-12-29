import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
const require=createRequire(import.meta.url);
const {default:puppeteer}=await import(require.resolve('../../../backend/node_modules/puppeteer/lib/esm/puppeteer/puppeteer.js'));
const bundle=await build({stdin:{resolveDir:fileURLToPath(new URL('../',import.meta.url)),loader:'jsx',contents:`
import React,{useState,useRef} from 'react';import{createRoot}from'react-dom/client';import TaskCard from './src/components/training/TaskCard.jsx';
window.__hintReveals=0;
function App(){const[answer,setAnswer]=useState('My unfinished translation'),[text,setText]=useState('Я б не пішов на вечірку, якби був дуже втомлений після довгого робочого дня.');const[rule,setRule]=useState('SECOND_CONDITIONAL');const input=useRef(null);window.__setTask=setText;window.__setRule=setRule;
return <TaskCard taskText={text} answer={answer} setAnswer={setAnswer} textareaRef={input} theme={{}} loading={false}
 hint="Use would + verb with if + Past Simple." targetRule={rule} exerciseVariantId={rule==='IN_ORDER_TO_SO_THAT'?'in_order_to':undefined} exerciseFocus="grammar"
 mainBtnText="Check answer" onMainButtonClick={()=>{}} onHint={()=>window.__hintReveals++}/>;}
createRoot(document.getElementById('root')).render(<App/>);
`},bundle:true,write:false,format:'iife',jsx:'automatic',loader:{'.css':'empty','.svg':'text'},define:{'import.meta.env':'{}'},plugins:[{name:'no-api',setup(b){b.onLoad({filter:/marathonService\.js$/},()=>({contents:'export const marathonService={isMarathonView:async()=>false};',loader:'js'}));}}]});
for(const width of [390,1280])test(`hint and answer focus at ${width}px preserves draft and desktop behavior`,async()=>{
const browser=await puppeteer.launch({headless:true,args:['--no-sandbox']});
try{
 const page=await browser.newPage();await page.setViewport({width,height:800});
 await page.setRequestInterception(true);page.on('request',req=>req.abort());
 await page.setContent('<div id="root"></div>');await page.addScriptTag({content:bundle.outputFiles[0].text});
 await page.waitForSelector('textarea');await page.focus('textarea');
 await page.click('.gl-task-hint-trigger');await page.waitForSelector('.gl-task-hint-panel');
 assert.equal(await page.evaluate(()=>document.activeElement?.tagName==='TEXTAREA'),false);
 assert.equal(await page.evaluate(()=>window.__hintReveals),1);
 await page.focus('textarea');
 if(width<915){
  await page.waitForFunction(()=>!document.querySelector('.gl-task-hint-panel'));
  assert.equal(await page.evaluate(()=>document.activeElement.tagName),'TEXTAREA');
  await page.click('.gl-task-hint-trigger');await page.waitForSelector('.gl-task-hint-panel');
  assert.equal(await page.evaluate(()=>window.__hintReveals),2);
 }else assert.ok(await page.$('.gl-task-hint-panel'),'Desktop hints stay open while typing');
 assert.equal(await page.$eval('textarea',el=>el.value),'My unfinished translation');
 await page.click('[aria-label="Hide hint"]');await page.waitForSelector('.gl-task-hint-trigger');
 await page.waitForFunction(()=>document.activeElement?.classList.contains('gl-task-hint-trigger'));
 await page.click('.gl-task-hint-trigger');await page.waitForSelector('.gl-task-hint-panel');
 await page.evaluate(()=>window.__setTask('Нове речення.'));
 await page.waitForFunction(()=>!document.querySelector('.gl-task-hint-panel'));
 assert.equal(await page.$eval('textarea',el=>el.value),'My unfinished translation');
 await page.evaluate(()=>window.__setRule('IN_ORDER_TO_SO_THAT'));
 await page.waitForSelector('.gl-task-cue');
 assert.match(await page.$eval('.gl-task-cue',el=>el.textContent),/Use.*in order to/);
 assert.equal(await page.$('.gl-task-hint-trigger'),null,'Required construction has one cue, without a duplicate Show hint');
 assert.equal(await page.$('.gl-task-hint-panel'),null);
 await page.evaluate(()=>window.__setRule('SECOND_CONDITIONAL'));
 await page.waitForSelector('.gl-task-hint-trigger');
}finally{await browser.close();}
});
