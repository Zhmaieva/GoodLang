import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
const require=createRequire(import.meta.url);
const {default:puppeteer}=await import(require.resolve('../../../backend/node_modules/puppeteer/lib/esm/puppeteer/puppeteer.js'));
const bundle=await build({stdin:{resolveDir:fileURLToPath(new URL('../',import.meta.url)),loader:'jsx',contents:`
import React,{useState,useLayoutEffect}from'react';import{createRoot}from'react-dom/client';import{MemoryRouter,Routes,Route,useNavigate,Link}from'react-router-dom';
import AppShell from './src/components/AppShell.jsx';import MobileSheet from './src/components/mobile/MobileSheet.jsx';import useExerciseViewport from './src/components/mobile/useExerciseViewport.js';
const viewport=new EventTarget();viewport.height=740;viewport.width=375;viewport.offsetTop=0;Object.defineProperty(window,'visualViewport',{value:viewport});window.__offset=top=>{viewport.offsetTop=top;viewport.dispatchEvent(new Event('scroll'));};
window.__frames=[];
function snapshot(page){window.__frames.push({page,overflow:document.body.style.overflow,scroll:window.scrollY,practice:document.documentElement.classList.contains('goodlang-practice-screen'),compact:document.documentElement.classList.contains('goodlang-answer-focused'),top:document.querySelector('.gl-practice-layout')?.getBoundingClientRect().top??null,nav:document.querySelector('.gl-mobile-nav')?getComputedStyle(document.querySelector('.gl-mobile-nav')).display:null});}
function Grammar(){const[open,setOpen]=useState(false);const go=useNavigate();useLayoutEffect(()=>snapshot('grammar'),[]);return <><div style={{height:2200,paddingTop:100}}><button id="read-rule" onClick={()=>setOpen(true)}>Read the rule</button></div><Link id="practice-tab" to="/trainer">Practice</Link>{open&&<MobileSheet title="Past Simple" onClose={()=>setOpen(false)} footer={<><button id="full-rule" onClick={()=>go('/rule/PAST_SIMPLE')}>Full explanation</button><button id="sheet-practice" onClick={()=>go('/trainer')}>Practice</button></>}><p>Rule details</p></MobileSheet>}</>;}
function Rule(){useLayoutEffect(()=>{window.scrollTo(0,0);snapshot('rule');},[]);return <><article style={{height:2200}}>Full rule</article><Link id="rule-practice-tab" style={{position:'fixed',bottom:0}} to="/trainer">Practice</Link></>;}
function Practice(){useExerciseViewport(true);useLayoutEffect(()=>snapshot('practice'),[]);return <div className="gl-practice-layout" style={{display:'flex',flexDirection:'column'}}><header className="gl-mobile-header">GoodLang</header><main style={{flex:1}}><textarea data-goodlang-answer="true"/></main><nav className="gl-mobile-nav"><Link id="grammar-tab" to="/analytics">Grammar</Link></nav></div>;}
createRoot(document.getElementById('root')).render(<MemoryRouter initialEntries={['/analytics']}><AppShell noPadding><Routes><Route path="/analytics" element={<Grammar/>}/><Route path="/rule/PAST_SIMPLE" element={<Rule/>}/><Route path="/trainer" element={<Practice/>}/></Routes></AppShell></MemoryRouter>);
`},bundle:true,write:false,outfile:'routes.js',format:'iife',jsx:'automatic',loader:{'.css':'css','.svg':'text','.woff2':'dataurl'}});

test('rule details clean up before the next page paints and practice ignores stale Safari scroll offsets',async()=>{
 const browser=await puppeteer.launch({headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage();await page.setViewport({width:375,height:740});await page.setContent('<div id="root"></div>');
  await page.addStyleTag({content:bundle.outputFiles.find(file=>file.path.endsWith('.css')).text});await page.addScriptTag({content:bundle.outputFiles.find(file=>file.path.endsWith('.js')).text});
  for(const fullRule of [false,true,false]){
   await page.waitForSelector('#read-rule');await page.click('#read-rule');await page.waitForSelector('[role="dialog"]');
   assert.equal(await page.evaluate(()=>document.body.style.overflow),'hidden');
   if(fullRule){await page.$eval('#full-rule',el=>el.click());await page.waitForSelector('#rule-practice-tab');assert.equal(await page.evaluate(()=>document.body.style.overflow),'');await page.evaluate(()=>window.scrollTo(0,450));await page.click('#rule-practice-tab');}
   else await page.$eval('#sheet-practice',el=>el.click());
   await page.waitForSelector('#grammar-tab');
   await page.evaluate(()=>window.__offset(32));await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   const frame=await page.evaluate(()=>window.__frames.filter(frame=>frame.page==='practice').at(-1));
   assert.equal(frame.overflow,'','Modal scroll lock must be restored before destination layout effects');assert.equal(frame.scroll,0);assert.equal(frame.top,0);assert.equal(frame.practice,true);assert.equal(frame.compact,false);assert.notEqual(frame.nav,'none');
   assert.equal(await page.$eval('.gl-practice-layout',el=>el.getBoundingClientRect().top),0,'Viewport scroll without a keyboard must not move practice');
   await page.click('#grammar-tab');await page.waitForSelector('#read-rule');
   assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('goodlang-practice-screen')),false);
   assert.equal(await page.evaluate(()=>document.documentElement.style.getPropertyValue('--exercise-viewport-top')),'');
  }
 }finally{await browser.close()}
});
