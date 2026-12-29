import assert from 'node:assert/strict';
import {test} from 'node:test';
import {appStoreLinks,mobilePlatform} from '../src/services/appDownloads.js';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
const require=createRequire(import.meta.url);
const {default:puppeteer}=await import(require.resolve('../../../backend/node_modules/puppeteer/lib/esm/puppeteer/puppeteer.js'));
test('store links require the real store hosts; platform routing includes iPad desktop mode',()=>{
 assert.deepEqual(appStoreLinks({}),{ios:null,android:null});
 for(const value of ['javascript:alert(1)','http://apps.apple.com/app/123','https://apps.apple.com.evil.test/app/123','https://user@play.google.com/apps']){
  assert.deepEqual(appStoreLinks({VITE_IOS_APP_URL:value,VITE_ANDROID_APP_URL:value}),{ios:null,android:null});
 }
 assert.equal(mobilePlatform('iPhone'),'ios');assert.equal(mobilePlatform('Android'),'android');assert.equal(mobilePlatform('Macintosh',5),'ios');assert.equal(mobilePlatform('Windows'),null);
});
for(const configured of [false,true])test(`download panel: ${configured?'published stores and QR':'Coming soon'} works at phone and desktop sizes`,async()=>{
 const bundle=await build({stdin:{resolveDir:fileURLToPath(new URL('../',import.meta.url)),loader:'jsx',contents:`
import React,{useState} from 'react';import{createRoot}from'react-dom/client';import{MemoryRouter}from'react-router-dom';
import GetAppButton,{AppDownloadPanel} from './src/components/AppDownloads.jsx';import MobileHeader from './src/components/mobile/MobileHeader.jsx';import './src/components/mobile/mobile.css';
function App(){const[key,setKey]=useState(0);window.__remountHeader=()=>setKey(k=>k+1);return <MemoryRouter><AppDownloadPanel/>{window.innerWidth<915?<MobileHeader key={key}/>:<header key={key}><GetAppButton/></header>}</MemoryRouter>;}
createRoot(document.getElementById('root')).render(<App/>);
`},bundle:true,write:false,outfile:'fixture.js',format:'iife',jsx:'automatic',loader:{'.css':'css','.svg':'text','.txt':'text','.woff2':'dataurl'},define:{'import.meta.env':JSON.stringify(configured?{VITE_IOS_APP_URL:'https://apps.apple.com/app/id123',VITE_ANDROID_APP_URL:'https://play.google.com/store/apps/details?id=test.app'}:{})}});
 const browser=await puppeteer.launch({headless:true,args:['--no-sandbox']});
 try{for(const width of [320,375,1280]){
  const page=await browser.newPage();await page.setViewport({width,height:800});
  await page.setRequestInterception(true);page.on('request',req=>req.url()==='http://goodlang.test/'?req.respond({contentType:'text/html',body:'<div id="root"></div>'}):req.abort());
  await page.goto('http://goodlang.test/');
  await page.evaluate(()=>localStorage.removeItem('goodlang_get_app_dismissed_v1'));
  await page.addStyleTag({content:bundle.outputFiles.find(file=>file.path.endsWith('.css')).text});
  await page.evaluate(()=>{const dialog=document.createElement('div');dialog.id='initial-language-dialog';dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');document.body.append(dialog);});
  await page.addScriptTag({content:bundle.outputFiles.find(file=>file.path.endsWith('.js')).text});
  await page.waitForSelector('.get-app-trigger');
  assert.equal(await page.$('.app-download-sheet'),null,'The introduction waits until language selection is closed');
  await page.evaluate(()=>document.querySelector('#initial-language-dialog').remove());
  await page.waitForSelector('.app-download-sheet');
  await page.evaluate(()=>window.__remountHeader());
  await page.waitForSelector('.get-app-trigger[aria-expanded=true]');
  assert.equal(await page.$$eval('[role=dialog]',els=>els.length),1,'Header remounts do not dismiss or duplicate the popup');
  await page.click('.app-download-options p');
  assert.ok(await page.$('.app-download-sheet'),'Clicking inside keeps the popup open');
  assert.match(await page.$eval('[role=dialog]',el=>el.textContent),/GoodLang on your phone/);
  if(configured){await page.waitForSelector('.app-download-qr img');assert.equal(await page.$$eval('.app-download-stores a',els=>els.length),2);}
  else{assert.equal(await page.$$eval('.app-download-stores button:disabled',els=>els.length),2);assert.equal(await page.$('.app-download-qr'),null);}
  const box=await page.$eval('[role=dialog]',el=>{const r=el.getBoundingClientRect();return{x:r.x,right:r.right,bottom:r.bottom,width:r.width};});
  assert.ok(box.x>=-1&&box.right<=width+1,JSON.stringify({width,box}));if(width<915){assert.ok(Math.abs(box.x)<1);assert.ok(Math.abs(box.right-width)<1);}else{assert.ok(box.width<=362);assert.ok(box.bottom<=801);}
  await page.mouse.click(5,5);await page.waitForFunction(()=>!document.querySelector('[role=dialog]'));
  assert.equal(await page.evaluate(()=>localStorage.getItem('goodlang_get_app_dismissed_v1')),'dismissed');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth),false);
  await page.reload();
  await page.addStyleTag({content:bundle.outputFiles.find(file=>file.path.endsWith('.css')).text});
  await page.addScriptTag({content:bundle.outputFiles.find(file=>file.path.endsWith('.js')).text});
  await page.waitForSelector('.get-app-trigger');
  assert.equal(await page.$('[role=dialog]'),null,'The panel does not reopen on a later visit');
  await page.click('.get-app-trigger');await page.waitForSelector('[role=dialog]');
  await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('[role=dialog]'));

  await page.close();
 }}finally{await browser.close();}
});
