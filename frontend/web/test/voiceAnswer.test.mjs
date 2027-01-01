import {test} from 'node:test';import assert from 'node:assert/strict';import {build} from 'esbuild';import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url);const {default:puppeteer}=await import(require.resolve('../../../backend/node_modules/puppeteer/lib/esm/puppeteer/puppeteer.js'));
const bundle=await build({stdin:{resolveDir:fileURLToPath(new URL('../',import.meta.url)),loader:'jsx',contents:`
import React,{useState}from'react';import{createRoot}from'react-dom/client';import AppShell from'./src/components/AppShell.jsx';import TaskCard from'./src/components/training/TaskCard.jsx';import useExerciseViewport from'./src/components/mobile/useExerciseViewport.js';
window.__speech=[];window.__checks=0;
const viewport=new EventTarget();viewport.height=800;viewport.width=innerWidth;viewport.offsetTop=0;Object.defineProperty(window,'visualViewport',{value:viewport});window.__viewport=height=>{viewport.height=height;viewport.dispatchEvent(new Event('resize'));};
class Speech{constructor(){window.__speech.push(this);}start(){this.onstart?.();}stop(){this.stopped=true;}abort(){this.aborted=true;}}
window.SpeechRecognition=Speech;window.webkitSpeechRecognition=Speech;
function App(){const[answer,setAnswer]=useState(''),[sentence,setSentence]=useState('Translate this sentence.'),[blocked,setBlocked]=useState(false);window.__sentence=setSentence;window.__blocked=setBlocked;useExerciseViewport(innerWidth<915);return <AppShell noPadding><div className="gl-practice-layout" style={{display:'flex',flexDirection:'column'}}><header className="gl-mobile-header">GoodLang</header><nav className="gl-mobile-nav"><button>Practice</button><button>Grammar</button><button>Vocabulary</button></nav><div className="gl-practice-shell" style={{display:"flex"}}><main className="gl-practice-main" style={{display:"flex",flexDirection:"column"}}><div><section id="trainer"><TaskCard theme={{}} answer={answer} setAnswer={setAnswer} taskText={sentence} mainBtnText="Check answer" isInputDisabled={blocked} onMainButtonClick={()=>window.__checks++}/></section></div></main></div></div></AppShell>}
const root=createRoot(document.getElementById('root'));window.__unmount=()=>root.unmount();root.render(<App/>);
`},bundle:true,write:false,outfile:'voice.js',format:'iife',jsx:'automatic',loader:{'.css':'css','.svg':'text','.woff2':'dataurl'},define:{'import.meta.env':'{}'},plugins:[{name:'no-api',setup(b){b.onLoad({filter:/marathonService\.js$/},()=>({contents:'export const marathonService={isMarathonView:async()=>false};',loader:'js'}));}}]});
for(const width of [390,496,1280])test(`voice input ${width}px: editable text, one microphone, no automatic checks and no stale results`,async()=>{
 const browser=await puppeteer.launch({headless:true,args:['--no-sandbox']});
 try{const page=await browser.newPage();await page.setViewport({width,height:800});await page.setRequestInterception(true);page.on('request',req=>req.isNavigationRequest()?req.respond({status:200,contentType:'text/html',body:'<div id="root"></div>'}):req.abort());await page.goto('https://goodlang.test');await page.addStyleTag({content:bundle.outputFiles.find(f=>f.path.endsWith('.css')).text});await page.addScriptTag({content:bundle.outputFiles.find(f=>f.path.endsWith('.js')).text});
 await page.waitForSelector('textarea');
 if(width>=915){const dimensions=await page.$eval('.gl-answer-input-wrap',el=>({wrapper:el.clientWidth,field:el.querySelector('textarea').getBoundingClientRect().width}));assert.ok(Math.abs(dimensions.wrapper-dimensions.field)<=1,'Desktop input fills its wrapper');}
 assert.equal(await page.evaluate(()=>window.__speech.length),0,'No microphone at page load');
 await page.type('textarea','Yesterday');await page.click('[aria-label="Speak your answer in English"]');
 await page.waitForFunction(()=>window.__speech.length===1,{timeout:3000});
 assert.equal(await page.evaluate(()=>window.__speech.length),1);assert.equal(await page.evaluate(()=>window.__speech[0].lang),'en-US');
 await page.evaluate(()=>{const s=window.__speech[0];s.onresult({results:[[{transcript:'I went'}]]});s.onresult({results:[[{transcript:'I went home.'}]]});window.__late=s.onresult;});
 await page.waitForFunction(()=>document.querySelector('textarea').value==='Yesterday I went home.');assert.equal(await page.$eval('textarea',el=>el.value),'Yesterday I went home.');assert.equal(await page.evaluate(()=>window.__checks),0);
 const button=await page.$eval('[aria-label="Stop voice input"]',el=>{const r=el.getBoundingClientRect();return{left:r.left,right:r.right};});assert.ok(button.left>=0&&button.right<=width);
 await page.type('textarea',' Edited');
 if(width<915){
  await page.evaluate(()=>window.__viewport(350));await page.waitForFunction(()=>document.documentElement.classList.contains('goodlang-answer-focused'));
  const compact=await page.$eval('textarea',el=>{const s=getComputedStyle(el);return el.clientHeight-parseFloat(s.paddingTop)-parseFloat(s.paddingBottom)});assert.ok(compact>=35,'Dictation button preserves space to type with keyboard open');
  const hit=await page.$eval('.gl-voice-answer',el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));});assert.equal(hit,true,'Microphone remains tappable');
  await page.evaluate(()=>{document.activeElement.blur();window.__viewport(800);});await page.waitForFunction(()=>!document.documentElement.classList.contains('goodlang-answer-focused'));
 }
 assert.equal(await page.evaluate(()=>window.__speech[0].aborted),true);
 await page.evaluate(()=>window.__late({results:[[{transcript:'late wrong text'}]]}));assert.equal(await page.$eval('textarea',el=>el.value),'Yesterday I went home. Edited');
 await page.click('[aria-label="Speak your answer in English"]');await page.evaluate(()=>window.__speech.at(-1).onerror({error:'not-allowed'}));await page.waitForSelector('[role="alert"]');assert.match(await page.$eval('[role="alert"]',el=>el.textContent),/Allow microphone/);
 await page.click('[aria-label="Speak your answer in English"]');await page.evaluate(()=>window.__sentence('New sentence'));await page.waitForFunction(()=>window.__speech.at(-1).aborted===true);
 await page.click('[aria-label="Speak your answer in English"]');await page.evaluate(()=>document.querySelector('.gl-exercise-actions button, .gl-task-actions button').click());assert.equal(await page.evaluate(()=>window.__checks),1);assert.equal(await page.evaluate(()=>window.__speech.at(-1).aborted),true);
 await page.screenshot({path:'/private/tmp/goodlang-voice-'+width+'.png'});await page.click('[aria-label="Speak your answer in English"]');await page.evaluate(()=>window.__unmount());assert.equal(await page.evaluate(()=>window.__speech.at(-1).aborted),true);
 }finally{await browser.close()}
});
