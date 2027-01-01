import test from 'node:test';
import assert from 'node:assert/strict';
import {createStorage, storage} from '../src/services/storage.mjs';
import {accountStorageOwner, createApiClient} from '../src/services/api.mjs';
import {createAppController} from '../src/state/appController.mjs';
import {feedbackPresentation, highlightedRuns, parseAppLink} from '../src/services/presentation.mjs';
import * as learning from '../src/generated/learning.mjs';
import {readFile} from 'node:fs/promises';
const tick = () => new Promise(resolve => setImmediate(resolve));
const response = (data, status = 200) => ({ok: status >= 200 && status < 300, status, json: async () => data});
function credentials() {let saved; return {get: async () => saved, set: async value => {saved = value;}, clear: async () => {saved = null;}};}

test('native writes are ordered and flush waits for the newest snapshot', async () => {
    const cache = createStorage(), writes = []; let release;
    await cache.hydrate({read: async () => null, write: async value => {writes.push(JSON.parse(value)); if (writes.length === 1) await new Promise(resolve => {release = resolve;});}});
    cache.setItem('draft', 'first'); await tick(); cache.setItem('draft', 'last');
    assert.equal(writes.length, 1); release(); await cache.flush();
    assert.equal(writes.at(-1).draft, 'last'); assert.equal(cache.getItem('draft'), 'last');
});
test('a storage failure preserves in-memory progress and can be retried', async () => {
    const cache = createStorage(); let failed = true, saved;
    await cache.hydrate({read: async () => null, write: async value => {if (failed) throw Error('Disk full'); saved = value;}});
    cache.setItem('answer', 'My phone died.'); await assert.rejects(cache.flush(), /Disk full/);
    assert.equal(cache.getItem('answer'), 'My phone died.'); failed = false; cache.retry(); await cache.flush(); assert.match(saved, /My phone died/);
});
test('a corrupt store reports an error instead of erasing progress', async () => {
    const cache = createStorage(); let writes = 0;
    await assert.rejects(cache.hydrate({read: async () => '{bad', write: async () => {writes++;}})); assert.equal(writes, 0);
});
test('concurrent API requests initialize exactly one anonymous session', async () => {
    const session = credentials(); let starts = 0, calls = 0;
    const api = createApiClient({baseUrl: 'https://test.invalid', session, fetchImpl: async (url, options) => {
        if (url.endsWith('/accounts/start')) {starts++; await tick(); return response({token: 'test-token'});}
        calls++; assert.equal(options.headers.Authorization, 'Bearer test-token'); return response({status: 'free'});
    }});
    await Promise.all(Array.from({length: 5}, () => api.account())); assert.equal(starts, 1); assert.equal(calls, 5);
});
test('practice uses POST JSON and never retries a failed AI request', async () => {
    let calls = 0;
    const api = createApiClient({baseUrl: 'https://test.invalid', session: {get: async () => ({token: 'test-token'})}, fetchImpl: async (url, options) => {
        calls++; assert.equal(url, 'https://test.invalid/translations/practice'); assert.equal(options.method, 'POST');
        assert.equal(JSON.parse(options.body).translation, 'My phone died.'); return response({message: 'Unavailable'}, 503);
    }});
    await assert.rejects(api.practice({translation: 'My phone died.'}), error => error.status === 503); assert.equal(calls, 1);
});
test('native request cancellation and timeout are distinct', async () => {
    const fetchImpl = (_url, {signal}) => new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(Object.assign(Error('aborted'), {name: 'AbortError'}))));
    const api = createApiClient({baseUrl: 'https://test.invalid', timeout: 10, session: {get: async () => ({token: 'test-token'})}, fetchImpl});
    await assert.rejects(api.account(), error => error.code === 'TIMEOUT');
    const controller = new AbortController(); controller.abort();
    await assert.rejects(api.practice({}, {signal: controller.signal}), error => error.name === 'AbortError');
});
test('API clients reject absolute request paths', async () => {
    let calls = 0; const api = createApiClient({baseUrl: 'https://test.invalid', session: credentials(), fetchImpl: async () => {calls++;}});
    await assert.rejects(api.request('//other.invalid/accounts')); assert.equal(calls, 0);
});
async function fixture(saved = {}, savedState = new Map(), configureApi = () => {}) {
    const session = credentials(); await session.set({token: 'test', owner: 'guest-test', anonymous: true});
    await storage.hydrate({read: async () => JSON.stringify({localization: 'uk-UA', ...saved}), write: async value => savedState.set('guest-test', value)});
    let generations = 0, checks = 0, resolveCheck;
    const api = {token: async () => 'test', account: async () => ({status: 'free', email: null}), sync: async () => ({isSuccess: true}),
        practice: async params => {
            if (params.textToTranslate) {checks++; return new Promise(resolve => {resolveCheck = resolve;});}
            generations++; return {...learning.createInitialTranslationTask({locale: 'uk-UA', id: `next-${generations}`}), exercise: {...params.practice, id: `next-${generations}`, level: params.level, examples: ['This is the next sentence.']}};
        },
    };
    const persistence = {open: async owner => storage.hydrate({read: async () => savedState.get(owner) || JSON.stringify({localization: 'uk-UA', ...saved}), write: async value => savedState.set(owner, value)})};
    configureApi(api);
    const controller = createAppController({api, session, persistence}); await controller.boot(); await tick();
    return {controller, api, session, savedState, counts: () => ({generations, checks}), finish: (assessment, quota={}) => resolveCheck({assessment,...quota})};
}
const correct = {meaning: 'correct', grammar: 'correct', word: 'untested', feedback: 'Praise that should not be displayed.',
    grammarChecks: [{rule: 'PRESENT_PERFECT', variantId: 'negative', outcome: 'correct', fragment: 'have never been'}], usedWords: []};
test('first native exercise is immediate and subsequent generation does not get stuck', async () => {
    const f = await fixture(); assert.equal(f.controller.getSnapshot().phase, 'answer'); assert.equal(f.counts().generations, 0);
    assert.equal(f.controller.getSnapshot().task.exercise.level, 'B1');
    await f.controller.continue(); assert.equal(f.controller.getSnapshot().task.exercise.id, 'next-1');
    assert.equal(f.counts().generations, 1, 'Calibration waits for the next answer'); assert.equal(f.controller.getSnapshot().phase, 'answer');
    assert.notEqual(f.controller.getSnapshot().task.exercise.rule, 'PRESENT_PERFECT');
    f.controller.dispose();
});
test('checking survives screen subscribers unmounting and duplicate taps', async () => {
    const f = await fixture(), id = f.controller.getSnapshot().task.exercise.id;
    f.controller.setAnswer('I went to the shop yesterday.');
    const unsubscribe = f.controller.subscribe(() => {}), pending = f.controller.check(); f.controller.check(); unsubscribe(); await tick();
    assert.equal(f.controller.getSnapshot().phase, 'checking'); assert.equal(f.counts().checks, 1);
    assert.equal(f.counts().generations, 0, 'Calibration waits for the assessment');
    f.finish(correct); await pending; assert.equal(f.controller.getSnapshot().phase, 'feedback');
    assert.equal(f.controller.getSnapshot().task.exercise.id, id); assert.equal(learning.getAnswers().filter(answer => answer.practiceId === id).length, 1);
    await tick(); const before = f.counts().generations; await f.controller.continue();
    assert.equal(f.controller.getSnapshot().task.exercise.id, 'next-1');
    assert.equal(f.counts().generations, before, 'Continue consumes the adaptive choice'); assert.equal(f.controller.getSnapshot().phase, 'answer');
    assert.equal(f.controller.getSnapshot().task.exercise.level, 'B2'); f.controller.dispose();
});
test('an accepted result and draft survive app restarts without a new generation', async () => {
    const savedState = new Map(), f = await fixture({}, savedState);
    f.controller.setAnswer('I went to the shop yesterday.'); const pending = f.controller.check(); await tick(); f.finish(correct); await pending;
    await tick(); await storage.flush(); f.controller.dispose();
    assert.ok(JSON.parse(JSON.parse(savedState.get('guest-test')).goodlang_native_practice_v1).all.nextTask);
    const restored = await fixture({}, savedState);
    assert.equal(restored.controller.getSnapshot().phase, 'feedback'); assert.equal(restored.controller.getSnapshot().answer, 'I went to the shop yesterday.');
    assert.equal(restored.counts().generations, 0); restored.controller.dispose();
});
test('retry clears the answer, keeps the sentence, and never records a duplicate score', async () => {
    const f = await fixture(); f.controller.setAnswer('I went to the shop yesterday.'); let pending = f.controller.check(); await tick(); f.finish(correct); await pending;
    const count = learning.getAnswers().length, task = f.controller.getSnapshot().task; f.controller.retry();
    assert.equal(f.controller.getSnapshot().answer, ''); assert.equal(f.controller.getSnapshot().task, task);
    await f.controller.check(); assert.equal(f.counts().checks, 1, 'An empty retry cannot be submitted');
    f.controller.setAnswer('Yesterday I went to the shop.');
    pending = f.controller.check(); await tick(); f.finish(correct); await pending; assert.equal(learning.getAnswers().length, count); f.controller.dispose();
});
test('a locale change discards stale results and does not score a different session', async () => {
    const f = await fixture(); f.controller.setAnswer('I went to the shop yesterday.'); const pending = f.controller.check(); await tick();
    await f.controller.setLocale('pl-PL'); const newId = f.controller.getSnapshot().task.exercise.id;
    f.finish(correct); await pending; assert.equal(f.controller.getSnapshot().locale, 'pl-PL'); assert.equal(f.controller.getSnapshot().task.exercise.id, newId);
    assert.equal(f.controller.getSnapshot().assessment, null); assert.equal(learning.getAnswers().length, 0); f.controller.dispose();
});
test('accepted translations hide old cached praise but retain natural alternatives', () => {
    const assessment = {...correct, naturalAnswer: 'I went to the store yesterday.'};
    const presentation = feedbackPresentation(assessment, {focus: 'grammar'});
    assert.equal(presentation.accepted, true); assert.equal(presentation.feedback, ''); assert.deepEqual(presentation.notes, []);
    assert.equal(assessment.naturalAnswer, 'I went to the store yesterday.');
});
test('feedback separates grammar and vocabulary errors and highlights complete words', () => {
    const presentation = feedbackPresentation({meaning: 'incorrect', otherGrammar: [{outcome: 'incorrect', fragment: 'Despite of', correction: 'Despite'}],
        otherWords: [{kind: 'word_fit', fragment: 'to the job', word: 'to work'}]}, {});
    const runs = highlightedRuns('Despite of tiredness, I went to the job.', presentation.notes);
    assert.deepEqual(runs.filter(run => run.kind).map(run => run.kind), ['grammar','vocabulary']);
    assert.deepEqual(highlightedRuns('telephone', [{kind:'vocabulary',fragment:'phone'}]), [{text:'telephone'}]);
});
test('deep links allow app routes and reject foreign origins', () => {
    assert.deepEqual(parseAppLink('goodlang://rule/PRESENT_PERFECT'), {rule:'PRESENT_PERFECT'});
    assert.deepEqual(parseAppLink('https://goodlang.app/practice/phone-battery'), {campaign:'phone-battery'});
    assert.equal(parseAppLink('https://other.invalid/profile'), null);
});
test('all grammar rules have bundled native explanations and open-source licenses', async () => {
    const data = JSON.parse(await readFile(new URL('../src/generated/content.json', import.meta.url)));
    for (const id of Object.values(learning.GrammarRule)) assert.ok(data.rules.some(rule => rule.id === id), id);
    assert.equal(data.licenses.length, 3); for (const license of data.licenses) assert.ok(license.text.length > 200);
    const app = await readFile(new URL('../App.js', import.meta.url), 'utf8'); assert.doesNotMatch(app, /WebView|webBundle|injectJavaScript/);
});

test('native account partitions remain stable across email changes without browser atob', () => {
    const token = 'header.' + Buffer.from(JSON.stringify({id:'42'})).toString('base64url') + '.signature';
    const original = globalThis.atob;
    try {globalThis.atob = undefined; assert.equal(accountStorageOwner(token, 'email:old@example.com'), 'account:42');
        assert.equal(accountStorageOwner(token, 'email:new@example.com'), 'account:42');
        assert.equal(accountStorageOwner('not-a-token', 'fallback'), 'fallback');
    } finally {globalThis.atob = original;}
});
test('custom deep links work with React Native’s limited URL implementation', () => {
    const Original = globalThis.URL;
    try {globalThis.URL = class {constructor() {throw Error('Custom URL parsing is unavailable');}};
        assert.deepEqual(parseAppLink('goodlang://rule/PAST_SIMPLE'), {rule:'PAST_SIMPLE'});
        assert.deepEqual(parseAppLink('goodlang:///vocabulary'), {tab:'Vocabulary'});
    } finally {globalThis.URL = Original;}
});
test('guest progress merges into an existing native account without losing either history', async () => {
    const savedState = new Map([['account:42',JSON.stringify({localization:'uk-UA',answers_data:JSON.stringify([
        {id:'old-score',rule:'TO_BE',score:100,level:'A1',date:'2026-12-01T10:00:00Z'},
    ])})]]);
    const f = await fixture({}, savedState);
    f.controller.setAnswer('I went to the shop yesterday.'); const pending = f.controller.check(); await tick(); f.finish(correct); await pending;
    const guestId = learning.getAnswers()[0].id;
    f.api.verifyCode = async () => ({token:'header.'+Buffer.from(JSON.stringify({id:'42'})).toString('base64url')+'.signature'});
    f.api.account = async () => ({email:'learner@example.com',status:'free'});
    await f.controller.signIn({email:'learner@example.com',code:'123456'});
    assert.equal((await f.session.get()).owner,'account:42');
    assert.ok(learning.getAnswers().some(answer=>answer.id==='old-score'));
    assert.ok(learning.getAnswers().some(answer=>answer.id===guestId)); f.controller.dispose();
});
test('advertising Try another stays curated; Continue returns to normal practice', async () => {
    const f = await fixture(); await f.controller.openCampaign('phone-battery');
    assert.equal(f.controller.getSnapshot().task.textToTranslate,'У мене розрядився телефон.');
    await f.controller.another(); assert.equal(f.controller.getSnapshot().campaignId,'kettle');
    await f.controller.continue(); assert.equal(f.controller.getSnapshot().campaignId,null); f.controller.dispose();
});

test('an invalid guest token recovers once without changing the progress owner', async () => {
    const session = credentials(); await session.set({token:'old',owner:'guest-existing',anonymous:true});
    let starts=0, checks=0;
    const api=createApiClient({baseUrl:'https://test.invalid',session,fetchImpl:async(url,options)=>{
        if(url.endsWith('/accounts/start')){starts++;return response({token:'fresh'});}
        checks++;return options.headers.Authorization==='Bearer old'?response({message:'Invalid token'},401):response({assessment:correct});
    }});
    await api.practice({translation:'I went to the shop yesterday.'});
    assert.equal(starts,1);assert.equal(checks,2);assert.equal((await session.get()).owner,'guest-existing');
});
test('signed-in authentication failures never silently replace the account', async () => {
    const session=credentials();await session.set({token:'old',owner:'account:42',anonymous:false});let calls=0;
    const api=createApiClient({baseUrl:'https://test.invalid',session,fetchImpl:async()=>{calls++;return response({message:'Invalid token'},401);}});
    await assert.rejects(api.account(),error=>error.status===401&&error.message.includes('sign in again'));
    assert.equal(calls,1);assert.equal((await session.get()).owner,'account:42');
});

test('loading another sentence clears the previous translation immediately', async () => {
    let release;
    const f = await fixture({}, new Map(), api => {
        const original = api.practice;
        api.practice = params => new Promise(resolve => {release = () => resolve(original(params));});
    });
    try {
        f.controller.setAnswer('We are going to the movies tonight.');
        const pending = f.controller.another(); await tick();
        const loading = f.controller.getSnapshot();
        assert.equal(loading.phase, 'loading'); assert.equal(loading.answer, '');
        assert.equal(loading.task, null); assert.equal(loading.assessment, null);
        release(); await pending;
        assert.equal(f.controller.getSnapshot().phase, 'answer');
        assert.equal(f.controller.getSnapshot().answer, '');
        assert.ok(f.controller.getSnapshot().task);
    } finally {f.controller.dispose();}
});
test('failed next-sentence loading restores the previous feedback and answer', async () => {
    let rejectNext;
    const f = await fixture({}, new Map(), api => {
        const original = api.practice;
        api.practice = params => params.textToTranslate ? original(params) : new Promise((_resolve,reject) => {rejectNext=reject;});
    });
    try {
        f.controller.setAnswer('I went to the shop yesterday.');
        const checking = f.controller.check(); await tick(); f.finish(correct); await checking; await tick();
        const before = f.controller.getSnapshot();
        const pending = f.controller.continue(); await tick();
        assert.equal(f.controller.getSnapshot().answer, '');
        rejectNext(Error('Connection lost')); await tick();
        rejectNext(Error('Connection lost')); await pending;
        const restored = f.controller.getSnapshot();
        assert.equal(restored.phase, 'feedback'); assert.equal(restored.answer, before.answer);
        assert.deepEqual(restored.task, before.task); assert.deepEqual(restored.assessment, before.assessment);
        assert.match(restored.error, /Connection lost/);
    } finally {f.controller.dispose();}
});

test('word practice stays on the selected sense and preserves the general draft', async () => {
    const f=await fixture();
    try {
        f.controller.setAnswer('My general draft');
        const original=f.api.practice, targets=[];
        f.api.practice=params=>{targets.push(params.practice);return original(params);};
        await f.controller.practiseWord({word:'call off',senseId:'call-off-cancel',definition:'cancel a planned event',level:'B1'});
        assert.equal(f.controller.getSnapshot().fixedWord.word,'call off');
        assert.equal(targets[0].focus,'word');assert.equal(targets[0].target.id,'call-off-cancel');
        await f.controller.continue();
        assert.equal(targets.at(-1).target.id,'call-off-cancel');
        await f.controller.practiseAll();
        assert.equal(f.controller.getSnapshot().answer,'My general draft');
        assert.equal(f.controller.getSnapshot().fixedWord,null);
    } finally {f.controller.dispose();}
});
test('native subscriptions create authenticated hosted checkout without a web profile redirect', async () => {
    const calls=[];
    const api=createApiClient({baseUrl:'https://test.invalid',session:{get:async()=>({token:'test'})},fetchImpl:async(url,options)=>{
        calls.push({url,options});return response({url:'https://checkout.stripe.com/test'});
    }});
    await api.subscribe({promoCode:'PROMO'});
    assert.equal(calls[0].url,'https://test.invalid/payments/create-checkout-session');
    assert.equal(calls[0].options.headers.Authorization,'Bearer test');
    assert.deepEqual(JSON.parse(calls[0].options.body),{client:'native',promoCode:'PROMO'});
});

test('native unknown levels retry on a new catalogue visit and preserve practice history',async()=>{
    const f=await fixture();
    try {
        learning.mergeVocabularyWords([{word:'quokka',definition:'a small Australian marsupial',translations:{'uk-UA':'квока'},level:null,levelSource:'lexical',levelVersion:1,attempts:2,mistakeCount:1}]);
        f.controller.refreshLearning();let calls=0;
        f.api.vocabularyTranslations=async({senses})=>{calls++;return {isSuccess:true,senseTranslations:{[senses[0].senseId]:{word:'quokka',translation:'квока',...learning.vocabularyLevelMetadata(calls===1?null:'B2')}}};};
        await f.controller.refreshVocabularyLevels();
        await f.controller.refreshVocabularyLevels();assert.equal(calls,1);
        await f.controller.refreshVocabularyLevels({newVisit:true});assert.equal(calls,2);
        const word=f.controller.getSnapshot().words.find(item=>item.word==='quokka');
        assert.equal(word.level,'B2');assert.equal(word.attempts,2);
    } finally {f.controller.dispose();}
});

test('Continue recovers from a rejected background generation without losing feedback', async () => {
    let generationAttempts = 0;
    const f = await fixture({}, new Map(), api => {
        const original = api.practice;
        api.practice = async params => {
            if (!params.textToTranslate && ++generationAttempts === 1) throw Object.assign(Error('Rejected generated pair'), {code:'AI_PRACTICE_PAIR'});
            return original(params);
        };
    });
    try {
        f.controller.setAnswer('I went to the shop yesterday.');
        const pending = f.controller.check();await tick();
        assert.equal(generationAttempts,0);f.finish(correct);await pending;
        assert.equal(f.controller.getSnapshot().phase,'feedback');
        await f.controller.continue();
        assert.equal(generationAttempts,2,'Recovery supplies the visible task');assert.equal(f.controller.getSnapshot().phase,'answer');
        assert.equal(f.controller.getSnapshot().error,'');
    } finally {f.controller.dispose();}
});

test('paid sign-in clears inherited limits and never exposes a provisional free plan',async()=>{
    const savedState=new Map(),f=await fixture({},savedState);
    try {
        f.api.practice=async()=>{throw Object.assign(Error('Free translation limit reached.'),{status:429,data:{waitTimeSeconds:3600}});};
        f.controller.setAnswer('My saved draft.');await f.controller.check();
        const old=f.controller.getSnapshot();assert.ok(old.limit);
        const practice={task:old.task,answer:old.answer,phase:'answer',limit:old.limit,assessment:null};
        savedState.set('account:42',JSON.stringify({localization:'uk-UA',goodlang_native_practice_v1:JSON.stringify({all:practice})}));
        f.api.verifyCode=async()=>({token:'header.'+Buffer.from(JSON.stringify({id:'42'})).toString('base64url')+'.signature'});
        let release;
        f.api.account=()=>new Promise(resolve=>{release=resolve;});
        const login=f.controller.signIn({email:'member@example.com',code:'123456'});
        for(let i=0;i<30&&!release;i++)await tick();
        assert.ok(release);assert.equal(f.controller.getSnapshot().accountRefreshing,true);
        assert.notEqual(f.controller.getSnapshot().account.status,'free');
        assert.equal(f.controller.getSnapshot().limit,null);
        release({email:'member@example.com',status:'paid',canManageSubscription:true});await login;
        const current=f.controller.getSnapshot();
        assert.equal(current.account.status,'paid');assert.equal(current.accountRefreshing,false);
        assert.equal(current.limit,null);assert.equal(current.freeCheckAvailableAt,null);
        assert.equal(current.answer,'My saved draft.');
        const sessions=JSON.parse(storage.getItem('goodlang_native_practice_v1'));
        assert.equal(sessions.all.limit,null);
    }finally{f.controller.dispose();}
});

test('calibration prepares after scoring and Continue joins the same in-flight request',async()=>{
    let release,requests=0;
    const f=await fixture({},new Map(),api=>{
        const original=api.practice;
        api.practice=params=>{
            if(params.textToTranslate)return original(params);
            requests++;
            if(requests===1)return new Promise(resolve=>{release=()=>resolve(original(params));});
            return original(params);
        };
    });
    try{
        const visible=f.controller.getSnapshot().task;
        assert.equal(requests,0);assert.equal(f.controller.getSnapshot().answer,'');
        assert.equal(f.controller.getSnapshot().phase,'answer','A pending prefetch never blocks the current sentence');
        f.controller.setAnswer('I went to the shop yesterday.');
        const check=f.controller.check();await tick();
        assert.equal(requests,0,'Check answer waits for the result');
        f.finish(correct);await check;
        assert.equal(f.controller.getSnapshot().task,visible);
        const next=f.controller.continue();await tick();
        assert.equal(requests,1,'Continue waits for the existing request instead of issuing a duplicate');
        release();await next;
        assert.equal(f.controller.getSnapshot().task.exercise.id,'next-1');
        assert.equal(requests,1,'The next calibration choice waits for its result');
    }finally{f.controller.dispose();}
});

test('prepared native rule sentences survive context switches during calibration',async()=>{
    let release, prepared, signal, requests=0;
    const f=await fixture({},new Map(),api=>{
        const original=api.practice;
        api.practice=(params,options)=>{
            if(params.textToTranslate)return original(params,options);
            requests++;
            if(requests===2){signal=options.signal;return new Promise(resolve=>{release=async()=>{prepared=await original(params,options);resolve(prepared);};});}
            return original(params,options);
        };
    });
    try{
        const current=f.controller.getSnapshot().task;
        await f.controller.practiseRule('PAST_SIMPLE');
        assert.equal(signal.aborted,false,'Changing practice keeps the paid background request alive');
        await f.controller.practiseAll();
        assert.equal(f.controller.getSnapshot().task.exercise.id,current.exercise.id);
        assert.equal(requests,2,'Returning to calibration does not prepare before the result');
        f.controller.setAnswer('I went to the shop yesterday.');
        const checking=f.controller.check();await tick();
        f.finish({...correct,otherGrammar:[{rule:'ARTICLES',outcome:'incorrect',fragment:'shop',correction:'the shop'}]});await checking;
        assert.equal(requests,3,'Calibration prepares the next target after grading');
        const next=f.controller.continue();await tick();
        assert.equal(requests,3,'Continue waits for the original preparation');
        await next;
        assert.equal(f.controller.getSnapshot().task.exercise.level,'B2');
        assert.equal(requests,3);
        await release();
        await f.controller.practiseRule('PAST_SIMPLE');
        await f.controller.continue();
        assert.equal(f.controller.getSnapshot().task.exercise.id,prepared.exercise.id);
    }finally{f.controller.dispose();}
});
test('changing language still cancels prepared native requests from the previous language',async()=>{
    let signal,requests=0;
    const f=await fixture({},new Map(),api=>{
        const original=api.practice;
        api.practice=(params,options)=>{
            if(!params.textToTranslate&&++requests===1){signal=options.signal;return new Promise(()=>{});}
            return original(params,options);
        };
    });
    try{
        f.controller.setAnswer('I have never been to London.');
        const check=f.controller.check();await tick();f.finish(correct);await check;
        await f.controller.setLocale('pl-PL');assert.equal(signal.aborted,true);assert.equal(f.controller.getSnapshot().locale,'pl-PL');
    }
    finally{f.controller.dispose();}
});

test('native assessment quota metadata persists without a second check or usage request',async()=>{
 const f=await fixture();
 try{
  f.controller.setAnswer('I went to the shop yesterday.');const check=f.controller.check();await tick();
  f.finish(correct,{freeChecksLimit:5,freeChecksRemaining:4,freeCheckAvailableAt:null});await check;
  assert.equal(f.controller.getSnapshot().account.freeChecksRemaining,4);
  assert.equal(JSON.parse(storage.getItem('account_info')).freeChecksRemaining,4);
  assert.equal(f.counts().checks,1);
  await f.controller.continue();assert.equal(f.controller.getSnapshot().account.freeChecksRemaining,4,'Showing the prefetched task does not restore an outdated counter');
  f.controller.reveal();assert.equal(f.controller.getSnapshot().account.freeChecksRemaining,4,'Show answer does not consume a check');
  await f.controller.another();assert.equal(f.controller.getSnapshot().account.freeChecksRemaining,4,'Try another sentence does not consume a check');
 }finally{f.controller.dispose();}
});


test('native restores old sentence formatting while retaining drafts and completed feedback without rechecking', async () => {
    const task = learning.createInitialTranslationTask({locale:'uk-UA',id:'legacy-dash-task',version:1});
    task.textToTranslate = '— ' + task.textToTranslate;
    task.exercise.examples = task.exercise.examples.map(text => '— ' + text);
    const saved = {goodlang_native_practice_v1:JSON.stringify({all:{task,answer:'My saved answer',assessment:correct,phase:'feedback'}})};
    const f = await fixture(saved);
    try {
        const state = f.controller.getSnapshot();
        assert.equal(state.task.textToTranslate,'Вчора я пішов у магазин.');
        assert.equal(state.answer,'My saved answer');assert.deepEqual(state.assessment,correct);
        assert.equal(f.counts().checks,0);assert.equal(f.counts().generations,1,'Restoring feedback also prepares one upcoming sentence');
        assert.equal(JSON.parse(storage.getItem('goodlang_native_practice_v1')).all.task.textToTranslate,state.task.textToTranslate);
    } finally {f.controller.dispose();}
});

test('native rule trainers isolate their current and next sentences and persist each queue across restart', async () => {
    const f = await fixture();
    try {
        const main = f.controller.getSnapshot().task;
        f.controller.setAnswer('Main draft');
        await f.controller.practiseRule('DEMONSTRATIVES'); await tick();
        const demo = f.controller.getSnapshot().task;
        assert.equal(demo.exercise.focus, 'grammar');assert.equal(demo.exercise.rule, 'DEMONSTRATIVES');
        f.controller.setAnswer('These apples are tasty.');
        await f.controller.practiseRule('ARTICLES'); await tick();
        const article = f.controller.getSnapshot().task;
        assert.equal(article.exercise.focus, 'grammar');assert.equal(article.exercise.rule, 'ARTICLES');
        assert.equal(f.counts().generations, 4, 'Each opened rule has exactly one upcoming sentence');
        await f.controller.practiseRule('DEMONSTRATIVES');
        assert.equal(f.controller.getSnapshot().task.exercise.id,demo.exercise.id);
        assert.equal(f.controller.getSnapshot().answer,'These apples are tasty.');
        await f.controller.practiseAll();
        assert.equal(f.controller.getSnapshot().task.exercise.id,main.exercise.id);
        assert.equal(f.controller.getSnapshot().answer,'Main draft');
        assert.equal(f.counts().generations,4);
        await storage.flush();
        const snapshot=JSON.parse(f.savedState.get('guest-test'));
        const queues=JSON.parse(snapshot.goodlang_native_practice_v1);
        for(const [key,rule] of [['rule:DEMONSTRATIVES','DEMONSTRATIVES'],['rule:ARTICLES','ARTICLES']]) {
            assert.equal(queues[key].nextTask.task.exercise.focus,'grammar');
            assert.equal(queues[key].nextTask.task.exercise.rule,rule);
        }
        f.controller.dispose();
        const restarted=await fixture(snapshot);
        try {
            await restarted.controller.practiseRule('DEMONSTRATIVES');
            assert.equal(restarted.controller.getSnapshot().task.exercise.id,demo.exercise.id);
            assert.equal(restarted.counts().generations,0,'Restoring queues does not generate replacements');
            await restarted.controller.continue();
            assert.equal(restarted.controller.getSnapshot().task.exercise.id,queues['rule:DEMONSTRATIVES'].nextTask.task.exercise.id);
            assert.equal(restarted.counts().generations,1,'Consuming the saved next task prepares only its successor');
        } finally {restarted.controller.dispose();}
    } finally {f.controller.dispose();}
});

for(const [first,second,locale,source] of [
    ['phone-battery-ko','on-my-way-ko','ko-KR','휴대폰 배터리가 다 됐어요.'],
    ['not-on-purpose-es','thanks-reminder-es','es-ES','No lo hice a propósito.'],
    ['kettle-it','queue-it','it-IT','Metti su il bollitore.'],
]) test(`localized campaign ${locale} opens immediately, keeps another in-language and defaults new learners correctly`,async()=>{
    const f=await fixture({localization:null});
    try{
        const before=f.counts().generations;
        assert.equal(await f.controller.openCampaign(first),true);
        assert.equal(f.controller.getSnapshot().task.textToTranslate,source);
        assert.equal(f.controller.getSnapshot().locale,locale);
        await f.controller.another();assert.equal(f.controller.getSnapshot().campaignId,second);
        assert.equal(f.counts().generations,before,'Curated translations make no generation calls');
        await f.controller.another();assert.equal(f.controller.getSnapshot().campaignId,first);
        await f.controller.continue();assert.equal(f.controller.getSnapshot().campaignId,null);
        assert.equal(f.controller.getSnapshot().locale,locale);
    }finally{f.controller.dispose();}
});

test('retry after revealing retains the current task and assistance without a new request',async()=>{
    const f=await fixture();
    try {
        const task=f.controller.getSnapshot().task;
        f.controller.setAnswer('My draft');f.controller.reveal();
        const counts=f.counts();f.controller.retry();
        const state=f.controller.getSnapshot();assert.equal(state.task.exercise.id,task.exercise.id);assert.equal(state.answer,'');assert.equal(state.assessment,null);assert.equal(state.phase,'answer');
        assert.equal(state.answerRevealed,true);assert.equal(state.helped,true);assert.deepEqual(f.counts(),counts);
        f.controller.setAnswer(task.exercise.examples[0]);const check=f.controller.check();await tick();f.finish(correct);await check;
        assert.equal(f.counts().checks,counts.checks+1);assert.equal(f.controller.getSnapshot().answerRevealed,true);
        await f.controller.continue();assert.equal(f.controller.getSnapshot().answerRevealed,false,'A fresh task resets reveal assistance');
    }finally{f.controller.dispose();}
});
