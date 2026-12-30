import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
const require=createRequire(import.meta.url);
const {default:puppeteer}=await import(require.resolve('../../../backend/node_modules/puppeteer/lib/esm/puppeteer/puppeteer.js'));
const bundle=await build({stdin:{resolveDir:fileURLToPath(new URL('../',import.meta.url)),loader:'jsx',contents:`
import React from 'react';import{createRoot}from'react-dom/client';import{MemoryRouter}from'react-router-dom';import SiteHeader from './src/components/SiteHeader.jsx';
localStorage.setItem('localization','uk-UA');localStorage.setItem('goodlang_get_app_dismissed_v1','dismissed');
const viewport=new EventTarget();viewport.height=740;viewport.offsetTop=0;Object.defineProperty(window,'visualViewport',{value:viewport});window.__shrink=()=>{viewport.height=350;viewport.dispatchEvent(new Event('resize'));};
createRoot(document.getElementById('root')).render(<MemoryRouter><SiteHeader/><textarea id="editable"/><textarea id="readonly" readOnly/><button id="outside">Outside</button></MemoryRouter>);
`},bundle:true,write:false,format:'iife',jsx:'automatic',loader:{'.css':'empty','.svg':'text','.txt':'text','.woff2':'dataurl'},define:{'import.meta.env':'{}'},plugins:[{name:'no-api',setup(b){b.onLoad({filter:/marathonService\.js$/},()=>({contents:'export const marathonService={isMarathonView:async()=>false};export const readAccountInfoFromLS=()=>null;',loader:'js'}));}}]});

test('mobile header clears keyboard mode on blur without a viewport resize and ignores readonly fields',async()=>{
 const browser=await puppeteer.launch({headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage();await page.setViewport({width:390,height:740});
  await page.setRequestInterception(true);page.on('request',req=>req.isNavigationRequest()?req.respond({status:200,contentType:'text/html',body:'<div id="root"></div>'}):req.abort());
  await page.goto('http://goodlang.test');await page.addScriptTag({content:bundle.outputFiles[0].text});await page.waitForSelector('#editable');
  await page.focus('#editable');await page.evaluate(()=>window.__shrink());
  await page.waitForFunction(()=>document.documentElement.classList.contains('goodlang-mobile-keyboard-open'));
  await page.evaluate(()=>document.activeElement.blur());
  await page.waitForFunction(()=>!document.documentElement.classList.contains('goodlang-mobile-keyboard-open'));
  await page.focus('#readonly');await page.evaluate(()=>window.__shrink());
  assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('goodlang-mobile-keyboard-open')),false);
  await page.focus('#editable');await page.waitForFunction(()=>document.documentElement.classList.contains('goodlang-mobile-keyboard-open'));
  await page.focus('#outside');await page.waitForFunction(()=>!document.documentElement.classList.contains('goodlang-mobile-keyboard-open'));
 }finally{await browser.close()}
});
