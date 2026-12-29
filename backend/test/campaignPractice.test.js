import assert from "node:assert/strict";
import {test,after} from "node:test";
import {mkdtemp,rm} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {CAMPAIGN_EXERCISES,getCampaignExercise,CAMPAIGN_EXERCISE_VERSION} from "../../shared/campaignExercises.mjs";
import {createCampaignEvaluator} from "../core/campaignAssessment.js";
import {createPracticeAssessmentCache} from "../core/practiceAssessmentCache.js";
import {createPersistentValueCache} from "../core/persistentValueCache.js";
import {createTranslationSamplesRepository} from "../database/repositories/translationSamplesRepository.js";
const directory=await mkdtemp(join(tmpdir(),"goodlang-campaign-"));
const env={AI_CACHE_DIR:directory,AI_CACHE_MONGO:"false",SENTENCE_CACHE_MONGO:"false",STRIPE_SECRET_KEY:"sk_test_unit",OPENAI_API_KEY:"test-no-network"};
const before=Object.fromEntries(Object.keys(env).map(key=>[key,process.env[key]]));Object.assign(process.env,env);
const originalFetch=globalThis.fetch;globalThis.fetch=()=>{throw Error("Live API calls are forbidden");};
const {translationsController}=await import("../controllers/translationController.js");
const {authMiddleware}=await import("../middleware/authMiddleware.js");
after(async()=>{globalThis.fetch=originalFetch;for(const[k,v]of Object.entries(before)){if(v===undefined)delete process.env[k];else process.env[k]=v;}await rm(directory,{recursive:true,force:true});});
const cacheFor=(file,now=Date.now)=>createPracticeAssessmentCache({cache:createPersistentValueCache({permanent:true,now,
    repository:createTranslationSamplesRepository({collectionName:"campaign-test",permanent:true,mongoEnabled:false,poolSize:1,filePath:join(directory,file)})})});
const correct={meaning:"correct",grammar:"correct",feedback:"Так, це природний переклад.",correctAnswer:"",naturalAnswer:""};

test("all 23 curated exercises accept their examples without model or cache work",async()=>{
    assert.equal(CAMPAIGN_EXERCISES.length,23);assert.equal(new Set(CAMPAIGN_EXERCISES.map(e=>e.id)).size,23);
    const evaluate=createCampaignEvaluator({client:()=>{throw Error("No AI for approved answers");},cache:{evaluate(){throw Error("No cache lookup needed");}}});
    for(const task of CAMPAIGN_EXERCISES)for(const answer of task.examples){
        const result=await evaluate({id:task.id,answer:answer.replaceAll("'","’").replace(/\.$/,"")});
        assert.equal(result.meaning,"correct");assert.equal(result.grammar,"correct");assert.equal(result.feedback,task.feedback);
    }
    assert.ok(getCampaignExercise("zip-jacket").examples.some(e=>e.startsWith("Button")));
    assert.ok(getCampaignExercise("queue").examples.some(e=>e.includes("in line")));
    assert.equal(getCampaignExercise("__proto__"),null);
});
test("unlisted natural equivalents have no target construction and share assessments across restart",async()=>{
    let calls=0,payload;
    const client=()=>({responses:{create:async request=>{calls++;payload=request;await new Promise(r=>setImmediate(r));return{output_text:JSON.stringify(correct)};}}});
    const make=now=>createCampaignEvaluator({client,model:"test-model",cache:cacheFor("synonym.json",now)});
    const evaluate=make(Date.now),input={id:"phone-battery",answer:"My mobile's battery went flat."};
    const[a,b]=await Promise.all([evaluate(input),evaluate(input)]);assert.equal(calls,1);assert.deepEqual(a,b);assert.equal(a.meaning,"correct");
    assert.match(payload.input[0].content[0].text,/NO target grammar/);
    assert.equal(JSON.parse(payload.input[1].content[0].text).source,"У мене розрядився телефон.");
    assert.equal((await make(()=>Date.UTC(2100,0,1))(input)).meaning,"correct");assert.equal(calls,1);
    await evaluate({...input,id:"lost-voice"});assert.equal(calls,2,"different sources use different keys");
});
test("negation never becomes a local match and confirmed errors are cached",async()=>{
    let calls=0;const evaluate=createCampaignEvaluator({cache:cacheFor("errors.json"),client:()=>({responses:{create:async()=>{
        calls++;return{output_text:JSON.stringify({meaning:"incorrect",grammar:"correct",feedback:"Заперечення змінює зміст.",correctAnswer:"My phone died."})};
    }}})});
    const input={id:"phone-battery",answer:"My phone didn't die."};
    assert.equal((await evaluate(input)).meaning,"incorrect");assert.equal((await evaluate(input)).correctAnswer,"My phone died.");assert.equal(calls,1);
});
test("uncertainty, malformed judgments and transport failures are retryable",async()=>{
    let calls=0;const outputs=['not json',JSON.stringify({meaning:"uncertain",grammar:"untested"}),null,JSON.stringify(correct)];
    const evaluate=createCampaignEvaluator({cache:cacheFor("retry.json"),client:()=>({responses:{create:async()=>{
        calls++;const result=outputs.shift();if(result===null)throw Error("temporary offline");return{output_text:result};
    }}})});const input={id:"phone-battery",answer:"My mobile ran out of charge."};
    assert.equal((await evaluate(input)).meaning,"uncertain");assert.equal((await evaluate(input)).meaning,"uncertain");
    await assert.rejects(evaluate(input),/temporary offline/);assert.equal((await evaluate(input)).meaning,"correct");assert.equal(calls,4);
    assert.equal((await evaluate(input)).meaning,"correct");assert.equal(calls,4);
});
const response=()=>({statusCode:200,status(code){this.statusCode=code;return this;},json(body){this.body=body;return this;}});
async function request(body,overrides={}){
    const res=response(),calls={limits:[],evaluation:[],usage:[]};
    await translationsController.handleCampaignRequest({body:{version:CAMPAIGN_EXERCISE_VERSION,...body},user:{id:"anonymous-session"}},res,error=>{throw error;},{
        checkLimit:async(...args)=>{calls.limits.push(args);return{allowed:true};},recordUsage:async(...args)=>{calls.usage.push(args);},
        evaluate:async ({timing,...input})=>{assert.equal(typeof timing.measure,"function");calls.evaluation.push(input);return{...correct,word:"untested"};},...overrides});return{res,calls};
}
test("campaign API keeps authentication and validates input before quota or AI work",async()=>{
    const routes=[];translationsController.mapRoutes({get(){},post:(...args)=>routes.push(args)});
    assert.equal(routes.find(([path])=>path==="/translations/campaign")[1],authMiddleware);
    for(const body of[{id:"missing",answer:"hello"},{id:"phone-battery",answer:" "},{id:"phone-battery",answer:"x".repeat(200)}]){
        const{res,calls}=await request(body);assert.equal(res.statusCode,400);assert.equal(calls.limits.length,0);assert.equal(calls.evaluation.length,0);
    }
});
test("quota denial skips evaluation and client source/examples/targets cannot redefine an ad",async()=>{
    const denied=await request({id:"phone-battery",answer:"My phone died."},{checkLimit:async()=>({allowed:false,waitTimeSeconds:30})});
    assert.equal(denied.res.statusCode,429);assert.equal(denied.calls.evaluation.length,0);
    const outdated=await request({id:"phone-battery",answer:"My phone died.",version:0});
    assert.equal(outdated.res.statusCode,409);assert.equal(outdated.calls.evaluation.length,0);assert.equal(outdated.calls.limits.length,0);
    const{res,calls}=await request({id:"phone-battery",answer:"My phone died.",source:"Injected source",examples:["wrong"],practice:{focus:"word"}});
    assert.equal(res.statusCode,200);assert.deepEqual(calls.evaluation,[{id:"phone-battery",answer:"My phone died."}]);
    assert.deepEqual(calls.limits,[["anonymous-session",true],["anonymous-session",false]]);assert.deepEqual(calls.usage,[["anonymous-session",0]]);
    assert.equal((await request({id:"phone-battery",answer:"hmm"},{evaluate:async()=>({meaning:"uncertain"})})).calls.usage.length,0);
});


test("campaign AI checks use the same low effort as ordinary practice",async()=>{
    let payload,report;
    const {createAssessmentTiming}=await import("../core/assessmentTiming.js");
    const timing=createAssessmentTiming({report:value=>{report=value;}});
    const evaluate=createCampaignEvaluator({model:"gpt-5.5",cache:cacheFor("low-effort.json"),
        client:()=>({responses:{create:async request=>{payload=request;return{output_text:JSON.stringify(correct),
            usage:{output_tokens:250,output_tokens_details:{reasoning_tokens:100}}};}}})});
    const input={id:"phone-battery",answer:"My mobile phone has run out of battery.",timing};
    assert.equal((await evaluate(input)).meaning,"correct");
    timing.finish({});
    assert.equal(payload.model,"gpt-5.5");assert.equal(payload.reasoning.effort,"low");
    assert.equal(report.reasoningTokens,100);assert.equal(report.path,"ai");
    const cachedTiming=createAssessmentTiming({report:value=>{report=value;}});
    await evaluate({...input,timing:cachedTiming});cachedTiming.finish({});
    assert.equal(report.path,"cached_assessment");assert.equal(report.ms.ai,undefined);
});


test("campaign accepts empty feedback for correct answers and preserves natural alternatives and error explanations", async () => {
    const outputs = [
        {meaning: "correct", grammar: "correct", feedback: "", naturalAnswer: "My phone died."},
        {meaning: "correct", grammar: "incorrect", feedback: "Use the past participle died.", correctAnswer: "My phone has died."},
        {meaning: "incorrect", grammar: "correct", feedback: "", correctAnswer: "My phone died."},
    ];
    let payload;
    const evaluate = createCampaignEvaluator({cache: cacheFor("empty-feedback.json"), client: () => ({responses: {create: async request => {
        payload = request; return {output_text: JSON.stringify(outputs.shift())};
    }}})});
    const accepted = await evaluate({id: "phone-battery", answer: "My mobile battery is completely flat."});
    assert.equal(accepted.meaning, "correct");assert.equal(accepted.feedback, "");
    assert.equal(accepted.naturalAnswer, "My phone died.");
    assert.match(payload.input[0].content[0].text, /Leave feedback empty for error-free answers/);
    const incorrect = await evaluate({id: "phone-battery", answer: "My phone has die."});
    assert.equal(incorrect.grammar, "incorrect");assert.equal(incorrect.feedback, "Use the past participle died.");
    assert.equal(incorrect.correctAnswer, "My phone has died.");
    const unexplainedError = await evaluate({id: "phone-battery", answer: "My phone is fully charged."});
    assert.equal(unexplainedError.meaning, "uncertain", "A diagnosed error still requires an explanation");
});

const localizedAds = [
    ['phone-battery-ko','ko-KR','휴대폰 배터리가 다 됐어요.','phone-battery'],
    ['on-my-way-ko','ko-KR','벌써 가고 있어요.','on-my-way'],
    ['not-on-purpose-es','es-ES','No lo hice a propósito.','not-on-purpose'],
    ['thanks-reminder-es','es-ES','Menos mal que me lo has recordado.','thanks-reminder'],
    ['kettle-it','it-IT','Metti su il bollitore.','kettle'],
    ['queue-it','it-IT','Sono dietro di te in fila.','queue'],
];
test('localized ad IDs bind the agreed source, examples, feedback language and cache identity on the server',async()=>{
    const {getNextCampaignExercise}=await import('../../shared/campaignExercises.mjs');
    const cacheInputs=[];const requests=[];
    const evaluate=createCampaignEvaluator({model:'test-model',cache:{evaluate:async(input,compute)=>{cacheInputs.push(input);return compute();}},
        client:()=>({responses:{create:async request=>{requests.push(request);return{output_text:'not-json'};}}})});
    for(const [id,locale,source,baseId] of localizedAds){
        const task=getCampaignExercise(id);assert.equal(task.locale,locale);assert.equal(task.source,source);
        assert.deepEqual(task.examples,getCampaignExercise(baseId).examples);
        assert.notEqual(task.hint,getCampaignExercise(baseId).hint);assert.notEqual(task.feedback,getCampaignExercise(baseId).feedback);
        const next=getNextCampaignExercise(id);assert.equal(next.locale,locale);assert.notEqual(next.id,id);
        assert.equal(getNextCampaignExercise(next.id).id,id);
        const result=await evaluate({id,answer:'A different translation.'});assert.equal(result.meaning,'uncertain');
        assert.ok(result.feedback);assert.doesNotMatch(result.feedback,/[А-Яа-яІіЇїЄє]/);
        assert.equal(cacheInputs.at(-1).locale,locale);assert.equal(cacheInputs.at(-1).source,source);
        assert.equal(cacheInputs.at(-1).exercise.sampleKey,`campaign:${CAMPAIGN_EXERCISE_VERSION}:${id}`);
        const prompt=requests.at(-1).input[0].content[0].text;
        assert.ok(prompt.includes(`${locale}-to-English`));assert.ok(prompt.includes(`uncertainty in ${locale}`));
        assert.equal(JSON.parse(requests.at(-1).input[1].content[0].text).source,source);
    }
    assert.equal(getNextCampaignExercise('door-ajar').id,'toilet-paper');
    assert.equal(getNextCampaignExercise('missing'),null);
});
