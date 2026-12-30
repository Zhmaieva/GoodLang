import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';
const require=createRequire(import.meta.url);
const {default:puppeteer}=await import(require.resolve('../../../backend/node_modules/puppeteer/lib/esm/puppeteer/puppeteer.js'));
const css=await readFile(new URL('../src/components/animation/frog-evaluation.css',import.meta.url),'utf8');
const bundle=await build({stdin:{resolveDir:fileURLToPath(new URL('../',import.meta.url)),loader:'jsx',contents:`
import React from 'react';import{createRoot}from'react-dom/client';import Frog from './src/components/animation/FrogEvaluationAnimation.jsx';
createRoot(document.getElementById('root')).render(<>
<section id="current" className="host"><Frog active/></section>
<section id="baseline" className="host"><div className="gl-frog-evaluation"><svg className="gl-frog-evaluation-viewport" viewBox="0 0 2215 1146"/></div></section>
</>);
`},bundle:true,write:false,format:'iife',jsx:'automatic',loader:{'.css':'empty'},plugins:[{name:'static-frame',setup(b){
 b.onLoad({filter:/frog-eating\/frames\.js$/},()=>({contents:`export const frogFrames=['data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>'];export const frogAnimation={width:2215,height:1146,sourceWidth:1640,sourceHeight:2360,imageLeft:315,imageTop:-525};export const frogFrameAt=()=>0;`,loader:'js'}));
}}]});
for(const [width,height] of [[390,500],[1280,380],[390,220]])test(`caption stays below the frog enlarged by 10 percent at ${width}×${height}`,async()=>{
 const browser=await puppeteer.launch({headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage();await page.setViewport({width,height:900});await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
  await page.setContent('<div id="root"></div>');
  await page.addStyleTag({content:css+`body{margin:0}.host{position:relative;width:${width-40}px;height:${height}px;margin:20px}#baseline{position:absolute;left:-4000px;top:0}#baseline .gl-frog-evaluation-viewport{transform:none;position:static;height:auto;min-height:0;flex-shrink:1}`});
  await page.addScriptTag({content:bundle.outputFiles[0].text});await page.waitForSelector('.gl-frog-evaluation-caption');
  const geometry=await page.evaluate(()=>{
   const box=el=>{const r=el.getBoundingClientRect();return{width:r.width,height:r.height,top:r.top,bottom:r.bottom};};
   const current=box(document.querySelector('#current .gl-frog-evaluation-viewport')),baseline=box(document.querySelector('#baseline .gl-frog-evaluation-viewport'));
   return{current,baseline,offset:current.top-box(document.querySelector('#current')).top,baselineOffset:baseline.top-box(document.querySelector('#baseline')).top,caption:box(document.querySelector('.gl-frog-evaluation-caption')),text:document.querySelector('.gl-frog-evaluation-caption').textContent};
  });
  for(const key of ['width','height'])assert.ok(Math.abs(geometry.current[key]-geometry.baseline[key]*1.1)<1,`${key}: ${JSON.stringify(geometry)}`);
  assert.ok(Math.abs((geometry.offset+geometry.current.height/2)-(geometry.baselineOffset+geometry.baseline.height/2))<1,'Scaling retains the animation center');
  assert.ok(geometry.caption.top>=geometry.current.bottom+7,'Both text lines stay below the animation');
  assert.equal(geometry.text,'Checking your answer…Adapting practice to your mistakes.');
 }finally{await browser.close();}
});

test('green dots brighten sequentially, pause in the background and honor reduced motion',async()=>{
 const browser=await puppeteer.launch({headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage();await page.setViewport({width:390,height:900});
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'no-preference'}]);
  await page.setContent('<div id="root"></div>');await page.addStyleTag({content:css+'.host{position:relative;width:350px;height:400px}#baseline{display:none}'});
  await page.addScriptTag({content:bundle.outputFiles[0].text});await page.waitForSelector('.gl-frog-evaluation-dots i');
  const brightest=await page.evaluate(()=>{
   const dots=[...document.querySelectorAll('.gl-frog-evaluation-dots i')];
   const animations=dots.map(dot=>dot.getAnimations()[0]);animations.forEach(animation=>animation.pause());
   return [0,500,1000].map(time=>{
    animations.forEach(animation=>{animation.currentTime=time;});
    const opacity=dots.map(dot=>Number(getComputedStyle(dot).opacity));
    return opacity.indexOf(Math.max(...opacity));
   });
  });
  assert.deepEqual(brightest,[0,1,2]);
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'));});
  assert.equal(await page.$eval('.gl-frog-evaluation-dots',el=>el.dataset.paused),'true');
  assert.equal(await page.$eval('.gl-frog-evaluation-dots i',el=>getComputedStyle(el).animationPlayState),'paused');
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
  const reduced=await page.$$eval('.gl-frog-evaluation-dots i',dots=>dots.map(dot=>({opacity:Number(getComputedStyle(dot).opacity),animationName:getComputedStyle(dot).animationName})));
  assert.deepEqual(reduced,[{opacity:1,animationName:'none'},{opacity:0.65,animationName:'none'},{opacity:0.35,animationName:'none'}]);
 }finally{await browser.close();}
});
