import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url);
const {default:puppeteer}=await import(require.resolve('../../../backend/node_modules/puppeteer/lib/esm/puppeteer/puppeteer.js'));
const bundle=await build({stdin:{resolveDir:fileURLToPath(new URL('../',import.meta.url)),loader:'jsx',contents:`
import React,{useState}from'react';import{createRoot}from'react-dom/client';import AppShell from'./src/components/AppShell.jsx';import MobileSheet from'./src/components/mobile/MobileSheet.jsx';import GrammarRules from'./src/components/training/GrammarRules.jsx';import{lockBodyScroll}from'./src/services/bodyScrollLock.js';import'./src/components/pages/grammar.css';
const rows=Array.from({length:8},(_,i)=>({rule:'RULE_'+i,ruleName:'Topic '+i,level:'A1',status:'needs practice',mastery:{variants:Array.from({length:8},(_,n)=>({id:String(n),en:'Part '+n+' of this grammar rule',status:'needs practice'}))}}));
function App(){const[settings,S]=useState(false),[language,L]=useState(false);return <AppShell noPadding><div className="grammar-layout"><header style={{height:70}}>GoodLang</header><main className="grammar-page"><button id="open-settings" onClick={()=>S(true)}>Settings</button><GrammarRules rows={rows} onOpenRule={()=>{}} onPractiseRule={()=>{}}/></main><nav className="gl-mobile-nav" style={{height:56}}>Practice · Grammar · Vocabulary</nav></div>{settings&&<MobileSheet title="Settings" onClose={()=>S(false)}><button id="language" onClick={()=>L(true)}>Language</button></MobileSheet>}{language&&<MobileSheet title="Language" onClose={()=>L(false)}><button id="leave-settings" onClick={()=>S(false)}>Return to Grammar</button><button id="finish" onClick={()=>L(false)}>Done</button></MobileSheet>}</AppShell>}
window.__originalOverflow=()=>{document.body.style.setProperty('overflow','auto','important');const first=lockBodyScroll(),second=lockBodyScroll();first();first();if(document.body.style.overflow!=='hidden')throw Error('Released another owner');second();return[document.body.style.overflow,document.body.style.getPropertyPriority('overflow')];};
createRoot(document.getElementById('root')).render(<App/>);
`},bundle:true,write:false,outfile:'scroll.js',format:'iife',jsx:'automatic',loader:{'.css':'css','.svg':'text','.woff2':'dataurl'},plugins:[{name:'no-api',setup(b){b.onLoad({filter:/services\/api\.js$/},()=>({contents:'export const dowloadPdf=async()=>{};',loader:'js'}));b.onLoad({filter:/services\/dataService\.js$/},()=>({contents:'export const getPdfDownloads=()=>[];export const setPdfDownloads=()=>{};',loader:'js'}));}}]});
for(const width of [390,770,1280])test(`Grammar ${width}px scrolls to the expanded final rule after dialogs close out of order`,async()=>{
 const browser=await puppeteer.launch({headless:true,args:['--no-sandbox']});
 try{const page=await browser.newPage();await page.setViewport({width,height:700});await page.setContent('<style>:root{--accent:#597942;--border:#e1e2dc;--text:#1c1c1a;--font-weight-bold:700}</style><div id="root"></div>');await page.addStyleTag({content:bundle.outputFiles.find(f=>f.path.endsWith('.css')).text});await page.addScriptTag({content:bundle.outputFiles.find(f=>f.path.endsWith('.js')).text});
 await page.waitForSelector('#open-settings');await page.click('#open-settings');await page.click('#language');await page.click('#leave-settings');assert.equal(await page.evaluate(()=>document.body.style.overflow),'hidden','Remaining dialog keeps background locked');await page.click('#finish');assert.equal(await page.evaluate(()=>document.body.style.overflow),'','Last dialog releases the page');
 await page.$eval('.grammar-rule:last-child > summary',el=>el.click());await page.mouse.move(width/2,300);await page.mouse.wheel({deltaY:4000});await page.waitForFunction(()=>window.scrollY>100);
 const bottom=await page.$eval('.grammar-rule:last-child .grammar-practise-rule',el=>el.getBoundingClientRect().bottom);assert.ok(bottom<=644,`Final action clears bottom navigation: ${bottom}`);
 assert.deepEqual(await page.evaluate(()=>window.__originalOverflow()),['auto','important']);
 }finally{await browser.close()}
});
