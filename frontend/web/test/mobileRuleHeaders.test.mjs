import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
const require=createRequire(import.meta.url);
const {default:puppeteer}=await import(require.resolve('../../../backend/node_modules/puppeteer/lib/esm/puppeteer/puppeteer.js'));
const bundle=await build({stdin:{resolveDir:fileURLToPath(new URL('../',import.meta.url)),loader:'jsx',contents:`
import React from'react';import{createRoot}from'react-dom/client';import{MemoryRouter,useLocation}from'react-router-dom';import MobileRuleContent from'./src/components/mobile/MobileRuleContent.jsx';import'./src/components/mobile/mobile.css';
const data={id:'FIRST_CONDITIONAL',title:'1st Conditional',sections:[{type:'meaning',title:'Meaning',html:'A real future condition.'},{type:'trainer'}]};
function App(){const location=useLocation();return <><output id="route">{location.pathname+location.hash}</output><MobileRuleContent data={data} theme={{}} formatMistake={value=>value}/></>;}
createRoot(document.getElementById('root')).render(<MemoryRouter initialEntries={['/rule/FIRST_CONDITIONAL#practice']}><App/></MemoryRouter>);
`},bundle:true,write:false,outfile:'fixture.js',format:'iife',jsx:'automatic',loader:{'.css':'css','.svg':'text','.txt':'text','.woff2':'dataurl'},define:{'import.meta.env':'{}'},plugins:[{name:'no-api',setup(b){
 b.onLoad({filter:/training\/Trainer\.jsx$/},()=>({contents:'export default function Trainer(){return <textarea aria-label="Answer"/>}',loader:'jsx'}));
 b.onLoad({filter:/services\/dataService\.js$/},()=>({contents:'export const getAllStatistics=()=>[{rule:"FIRST_CONDITIONAL",level:"A2"}];',loader:'js'}));
 b.onLoad({filter:/training\/GrammarRules\.jsx$/},()=>({contents:'export function RuleStatus(){return null;}',loader:'jsx'}));
}}]});
for(const width of [320,390,768])test(`mobile web ${width}px: reading and practice share header geometry and correct back destinations`,async()=>{
const browser=await puppeteer.launch({headless:true,args:['--no-sandbox']});
try{
 const page=await browser.newPage();await page.setViewport({width,height:800});
 await page.setRequestInterception(true);page.on('request',req=>req.abort());
 await page.setContent('<div id="root"></div>');
 await page.addStyleTag({content:bundle.outputFiles.find(file=>file.path.endsWith('.css')).text});
 await page.addScriptTag({content:bundle.outputFiles.find(file=>file.path.endsWith('.js')).text});
 await page.waitForSelector('#practice .gl-rule-back-header');
 const headers=await page.$$eval('.gl-rule-back-header',nodes=>nodes.map(el=>{
  const link=el.querySelector('a'),style=getComputedStyle(link),rect=el.getBoundingClientRect();return{height:rect.height,x:rect.x,width:rect.width,font:style.fontSize,line:style.lineHeight,weight:style.fontWeight,arrow:link.querySelector('svg').getBoundingClientRect().width};
 }));
 assert.equal(await page.$eval('#practice .gl-rule-back-control span',el=>el.textContent),'Grammar');
 assert.equal(headers.length,2);assert.deepEqual(headers[0],headers[1]);
 assert.equal(headers[0].height,56);assert.equal(headers[0].font,'22px');assert.equal(headers[0].arrow,22);assert.equal(headers[0].weight,'700');
 assert.equal(await page.$eval('#gl-rule-page-title',el=>el.textContent),'1st Conditional');
 await page.click('#practice [aria-label="Back to Grammar"]');await page.waitForFunction(()=>document.querySelector('#route').textContent==='/analytics');
 await page.click('.gl-rule-page-header [aria-label="Back to Grammar"]');await page.waitForFunction(()=>document.querySelector('#route').textContent==='/analytics');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth),false);
}finally{await browser.close();}
});
