import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
const require=createRequire(import.meta.url);
const {default:puppeteer}=await import(require.resolve('../../../backend/node_modules/puppeteer/lib/esm/puppeteer/puppeteer.js'));
const bundle=await build({stdin:{resolveDir:fileURLToPath(new URL('../',import.meta.url)),loader:'jsx',contents:`
import React,{useState,useRef}from'react';import{createRoot}from'react-dom/client';import AppShell from './src/components/AppShell.jsx';import TaskCard from './src/components/training/TaskCard.jsx';import useExerciseViewport from './src/components/mobile/useExerciseViewport.js';
const viewport=new EventTarget();viewport.height=740;viewport.width=390;viewport.offsetTop=0;Object.defineProperty(window,'visualViewport',{value:viewport});
window.__viewport=(height,top=0)=>{viewport.height=height;viewport.offsetTop=top;viewport.dispatchEvent(new Event('resize'));viewport.dispatchEvent(new Event('scroll'));};
function App(){const[text,setText]=useState('Вчора я пішов у магазин.'),[answer,setAnswer]=useState('');const field=useRef(null);window.__sentence=setText;window.__checks=window.__checks||0;useExerciseViewport(true);
return <AppShell noPadding theme={{}}><div className="gl-practice-layout" style={{display:'flex',flexDirection:'column'}}>
<header className="gl-mobile-header"><span>GoodLang</span></header><nav className="gl-mobile-nav"><button>Practice</button><button>Grammar</button><button>Vocabulary</button></nav>
<div className="gl-practice-shell" style={{display:'flex'}}><main className="gl-practice-main" style={{display:'flex',flexDirection:'column'}}><section id="trainer" style={{display:'flex',flexDirection:'column'}} >
<TaskCard theme={{}} taskText={text} answer={answer} setAnswer={setAnswer} textareaRef={field} exerciseFocus="grammar" targetRule="PAST_SIMPLE" hint="Past Simple: use the past form." loading={false} mainBtnText="Check answer" onMainButtonClick={()=>window.__checks++} onShowExample={()=>{}} onReplaceExercise={()=>{}}/>
</section></main></div></div></AppShell>}
createRoot(document.getElementById('root')).render(<App/>);
`},bundle:true,write:false,outfile:'keyboard.js',format:'iife',jsx:'automatic',loader:{'.css':'css','.svg':'text','.woff2':'dataurl'},define:{'import.meta.env':'{}'},plugins:[{name:'no-api',setup(b){b.onLoad({filter:/marathonService\.js$/},()=>({contents:'export const marathonService={isMarathonView:async()=>false};',loader:'js'}));}}]});
const long='Якби я знав, що після довгої зустрічі доведеться ще раз повертатися до офісу, щоб забрати документи для завтрашньої презентації, я попросив би колегу зачекати на мене біля станції, перш ніж він поїде додому.';
for(const width of [320,375,390])test(`mobile web ${width}px: Safari visual viewport keeps input and Check answer visible with long sentences`,async()=>{
 const browser=await puppeteer.launch({headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage();await page.setViewport({width,height:740});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.setContent('<div id="root"></div>');await page.addStyleTag({content:':root{--bg:#f7f7f5;--surface:#fff;--text:#1c1c1a;--muted-text:#767676;--border:#e1e2dc;--accent:#597942;--accent-soft:#ebf2e1;--gl-font-label:Arial;--font-weight-regular:400;--font-weight-medium:500;--font-weight-semibold:600;--font-weight-bold:700}'});
  await page.addStyleTag({content:bundle.outputFiles.find(file=>file.path.endsWith('.css')).text});await page.addScriptTag({content:bundle.outputFiles.find(file=>file.path.endsWith('.js')).text});await page.waitForSelector('textarea');
  const visible=async()=>page.evaluate(()=>{
   const box=el=>{const r=el.getBoundingClientRect();return{top:r.top,bottom:r.bottom,height:r.height};};
   return{field:box(document.querySelector('textarea')),editor:box(document.querySelector('.gl-exercise-editor')),button:box(document.querySelector('.gl-exercise-actions button')),nav:getComputedStyle(document.querySelector('.gl-mobile-nav')).display,top:window.visualViewport.offsetTop,bottom:window.visualViewport.offsetTop+window.visualViewport.height};
  });
  for(const sentence of ['Вчора я пішов у магазин.',long]){
   await page.evaluate(sentence=>window.__sentence(sentence),sentence);await page.focus('textarea');await page.type('textarea','My unfinished translation.');
   for(const [height,top] of [[350,0],[280,32]]){
    await page.evaluate(([height,top])=>window.__viewport(height,top),[height,top]);
    await page.waitForFunction(()=>getComputedStyle(document.querySelector('.gl-mobile-nav')).display==='none');
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const state=await visible();assert.equal(state.nav,'none');
    assert.ok(state.button.top>=state.top&&state.button.bottom<=state.bottom+1,JSON.stringify(state));
    assert.ok(state.field.top>=state.editor.top-1&&state.field.bottom<=state.editor.bottom+1,JSON.stringify(state));
    assert.ok(state.field.height>=79);assert.equal(await page.$eval('.gl-exercise-sentence',el=>el.textContent),sentence);
   }
   await page.click('.gl-task-hint-trigger');assert.equal(await page.evaluate(()=>document.activeElement?.tagName==='TEXTAREA'),false);
   await page.evaluate(()=>window.__viewport(740));await page.waitForSelector('.gl-task-hint-panel');
   await page.focus('textarea');await page.waitForFunction(()=>!document.querySelector('.gl-task-hint-panel'));
   await page.evaluate(()=>{document.activeElement.blur();window.__viewport(740);window.__sentence('Я зараз не дивлюся телевізор.');});
   await page.waitForFunction(()=>document.querySelector('.gl-exercise-sentence').textContent==='Я зараз не дивлюся телевізор.');
   assert.equal(await page.$eval('.gl-exercise-editor',el=>el.scrollTop),0,'New tasks start at the top');
   assert.notEqual((await visible()).nav,'none');
  }
  assert.equal(await page.evaluate(()=>document.body.textContent.includes('Finding your level')),false);assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});
