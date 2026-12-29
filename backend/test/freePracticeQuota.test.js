import assert from 'node:assert/strict';
import {test,after} from 'node:test';
import {freePracticeQuota} from '../core/freePracticeLimits.js';
const env={STRIPE_SECRET_KEY:process.env.STRIPE_SECRET_KEY,OPENAI_API_KEY:process.env.OPENAI_API_KEY};
process.env.STRIPE_SECRET_KEY='sk_test_no_network';process.env.OPENAI_API_KEY='test_no_network';
const {pool}=await import('../database/pool.js');
const {checkTranslationLimit}=await import('../database/repositories/accountLogRepository.js');
const {verifyCode,createAccount,getAccountInfo}=await import('../database/repositories/accountsRepository.js');
const {translationsController}=await import('../controllers/translationController.js');
after(()=>{for(const[key,value]of Object.entries(env)){if(value===undefined)delete process.env[key];else process.env[key]=value;}});
const now=Date.now(),DAY=86400000;
test('five guest checks, eight member checks, and rolling expiry preserve all earlier usage',()=>{
 const times=Array.from({length:5},(_,i)=>new Date(now-7000+i*1000));
 assert.equal(freePracticeQuota({status:'free'},times,now).allowed,false);
 assert.equal(freePracticeQuota({status:'free',email:'new@example.test'},times,now).freeChecksRemaining,3);
 assert.equal(freePracticeQuota({status:'free',email:'new@example.test'},[],now).freeChecksRemaining,8);
 const locked=freePracticeQuota({status:'free'},times,now);
 assert.equal(locked.freeCheckAvailableAt,times[0].getTime()+DAY);
 assert.equal(freePracticeQuota({status:'free'},times,times[0].getTime()+DAY).freeChecksRemaining,1);
 assert.equal(freePracticeQuota({status:'paid'},times,now).freeChecksRemaining,null);
 assert.equal(freePracticeQuota({status:'attention'},times,now).allowed,true);
});
function database(t,{email=null,status='free',used=0}={}){
 const account={email,status,translations_quota:999,translation_limit:999};
 const logs=Array.from({length:used},()=>new Date(Date.now()-10000));
 let queue=Promise.resolve();
 const query=async(sql,params=[])=>{
  if(/SELECT account_id, expires_at FROM sign_in_links/.test(sql))return{rows:[{account_id:null,expires_at:new Date(Date.now()+60000)}]};
  if(/UPDATE accounts SET email/.test(sql)){account.email=params[0];account.translation_limit=8;account.translations_quota=0;return{rows:[],rowCount:1};}
  if(/INSERT INTO accounts/.test(sql)){assert.match(sql,/VALUES \(\$1, \$2, 0\)/);assert.equal(params[0],5);assert.equal(params[1],86400);return{rows:[{id:'guest'}]};}
  if(/FROM accounts/.test(sql))return{rows:[account]};
  if(/SELECT created_at FROM account_log/.test(sql))return{rows:logs.filter(date=>date>params[2]).sort((a,b)=>b-a).slice(0,params[3]).map(created_at=>({created_at}))};
  if(/INSERT INTO account_log/.test(sql)){logs.push(params[2]);return{rows:[],rowCount:1};}
  return{rows:[],rowCount:0};
 };
 t.mock.method(pool,'query',query);
 t.mock.method(pool,'connect',async()=>{
  const previous=queue;let release;queue=new Promise(resolve=>{release=resolve;});await previous;
  return{query,release};
 });
 t.mock.method(globalThis,'fetch',async()=>assert.fail('No real AI, email or payment calls'));
 return{account,logs};
}
test('five checks then registration allow exactly three more, without resetting or trusting legacy quota',async t=>{
 const db=database(t);
 for(let i=0;i<5;i++){const result=await checkTranslationLimit('guest',false);assert.equal(result.allowed,true);assert.equal(result.freeChecksRemaining,4-i);}
 assert.equal((await checkTranslationLimit('guest')).allowed,false);
 const result=await verifyCode('guest','new@example.test','123456',true);
 assert.equal(result.accountId,'guest');assert.equal(db.logs.length,5);
 assert.equal((await getAccountInfo('guest')).freeChecksRemaining,3);
 for(let i=0;i<3;i++)assert.equal((await checkTranslationLimit('guest',false)).allowed,true);
 assert.equal((await checkTranslationLimit('guest',false)).allowed,false);
 assert.equal(db.logs.length,8);
 await verifyCode('guest','changed@example.test','123456',true);
 assert.equal((await checkTranslationLimit('guest')).allowed,false,'Changing email does not grant another bonus');
});
test('registration before any practice gives eight checks total and new guests explicitly start at five',async t=>{
 const db=database(t);await createAccount();await verifyCode('guest','new@example.test','123456',true);
 assert.equal((await checkTranslationLimit('guest')).freeChecksRemaining,8);assert.equal(db.logs.length,0);
});
test('two simultaneous attempts at the last slot admit and record only one',async t=>{
 const db=database(t,{used:4});const results=await Promise.all([checkTranslationLimit('guest',false),checkTranslationLimit('guest',false)]);
 assert.equal(results.filter(result=>result.allowed).length,1);assert.equal(db.logs.length,5);
});
async function assess(t,meaning){
 const db=database(t),usage=[];let code,body,error;
 await translationsController.handleTranslationRequest({method:'POST',user:{id:'guest'},body:{task_type:0,rules:['PAST_SIMPLE'],textToTranslate:'Я пішов додому.',translation:'I went home.',practice:{id:'exercise',focus:'grammar',rule:'PAST_SIMPLE'}}},
 {headersSent:false,setHeader(){},status(value){code=value;return this;},json(value){body=value;}},failure=>{error=failure;},
 {evaluate:async()=>({meaning,grammar:'correct',word:'untested'}),recordUsage:async()=>usage.push(true),saveProgress:async()=>{},background:{run(){}},createTiming:()=>null});
 if(error)throw error;return{db,usage,code,body};
}
test('accepted cached or AI feedback consumes one check and returns the counter without double logging',async t=>{
 const {db,usage,code,body}=await assess(t,'correct');assert.equal(code,200);assert.equal(body.freeChecksRemaining,4);assert.equal(db.logs.length,1);assert.equal(usage.length,0);assert.equal(body.usageRecorded,undefined);
});
test('uncertain feedback consumes no checks',async t=>{
 const {db,code,body}=await assess(t,'uncertain');assert.equal(code,200);assert.equal(body.freeChecksRemaining,5);assert.equal(db.logs.length,0);
});
test('server failures consume no checks',async t=>{
 const db=database(t);let error;
 await translationsController.handleTranslationRequest({method:'POST',user:{id:'guest'},body:{task_type:0,rules:['PAST_SIMPLE'],textToTranslate:'Я пішов додому.',translation:'I went home.',practice:{id:'exercise',focus:'grammar',rule:'PAST_SIMPLE'}}},
 {setHeader(){}},failure=>{error=failure;},{evaluate:async()=>{throw Error('provider failed');},createTiming:()=>null});
 assert.match(error.message,/provider failed/);assert.equal(db.logs.length,0);
});

test('paid checks stay unlimited and usage is recorded exactly once',async t=>{
 const db=database(t,{email:'paid@example.test',status:'paid',used:20});
 for(let i=0;i<12;i++){const quota=await checkTranslationLimit('paid',false);assert.equal(quota.allowed,true);assert.equal(quota.freeChecksRemaining,null);assert.equal(quota.usageRecorded,true);}
 assert.equal(db.logs.length,32);
});
