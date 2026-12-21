import assert from "node:assert/strict";
import test, {after} from "node:test";
import {createBackgroundTasks} from "../core/backgroundTasks.js";
import {vocabularyLevelMetadata} from "../../shared/vocabularyLevels.mjs";

const env={STRIPE_SECRET_KEY:process.env.STRIPE_SECRET_KEY,OPENAI_API_KEY:process.env.OPENAI_API_KEY};
process.env.STRIPE_SECRET_KEY="sk_test_no_network";process.env.OPENAI_API_KEY="unit-test-no-network";
const originalFetch=globalThis.fetch;globalThis.fetch=()=>{throw Error("No real AI requests in background tests");};
const {evaluateTranslationPractice}=await import("../core/core.js");
const {translationsController}=await import("../controllers/translationController.js");
after(()=>{globalThis.fetch=originalFetch;for(const[key,value]of Object.entries(env)){if(value===undefined)delete process.env[key];else process.env[key]=value;}});
const gate=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return{promise,resolve};};
const assessment={meaning:"correct",grammar:"incorrect",word:"untested",feedback:"Use went.",correctAnswer:"I went home.",naturalAnswer:"",
    usedWords:[{word:"go",meaning:"move to a place",translation:"іти",...vocabularyLevelMetadata("A1")}],otherWords:[],otherGrammar:[],grammarChecks:[],usedGrammar:[]};
const exercise={id:"answer-one",focus:"grammar",rule:"PAST_SIMPLE",variantId:"irregular",knownVocabulary:[{recordId:"user-go",word:"go",meaning:"move to a place"}]};

test("completed AI feedback is returned before dictionary storage finishes",{timeout:3000},async()=>{
    const started=gate(),release=gate();let saved=false;const jobs=createBackgroundTasks();
    const dictionary={lookupCached:()=>null,translation:()=>"",observe:async()=>{started.resolve();await release.promise;saved=true;}};
    try{
        const result=await evaluateTranslationPractice({exercise,source:"Я пішов додому.",userEnglish:"I go home."},
            {dictionary,background:jobs,verifySample:async()=>null,assess:async()=>structuredClone(assessment)});
        assert.equal(result.feedback,"Use went.");assert.equal(result.usedWords[0].recordId,"user-go");
        assert.equal(result.usedWords[0].translation,"іти");assert.equal(result.usedWords[0].level,"A1");
        await started.promise;assert.equal(saved,false);
    }finally{release.resolve();await jobs.drain();}
    assert.equal(saved,true);
});

const request={method:"POST",user:{id:"test-account"},body:{task_type:0,rules:["PAST_SIMPLE"],practice:exercise,textToTranslate:"Я пішов додому.",translation:"I go home."}};
const response=()=>({statusCode:200,status(code){this.statusCode=code;return this;},json(body){this.body=body;return this;}});

test("feedback response precedes marathon persistence while quota accounting still completes first",{timeout:3000},async()=>{
    const jobs=createBackgroundTasks(),started=gate(),release=gate();let saved=false;const events=[];const res=response();
    try{
        await translationsController.handleTranslationRequest(request,res,error=>{throw error;},{background:jobs,
            checkLimit:async(_id,soft)=>{events.push(soft?"quota checked":"quota consumed");return{allowed:true};},
            recordUsage:async()=>events.push("usage saved"),evaluate:async()=>assessment,
            saveProgress:async()=>{started.resolve();await release.promise;saved=true;}});
        assert.equal(res.body.assessment.feedback,"Use went.");assert.equal(res.statusCode,200);
        assert.deepEqual(events,["quota checked","quota consumed","usage saved"]);
        await started.promise;assert.equal(saved,false);
    }finally{release.resolve();await jobs.drain();}
    assert.equal(saved,true);
});

test("a denied final quota cannot return feedback or enqueue progress",async()=>{
    const jobs=createBackgroundTasks(),res=response();
    await translationsController.handleTranslationRequest(request,res,error=>{throw error;},{background:jobs,
        checkLimit:async(_id,soft)=>({allowed:soft,waitTimeSeconds:30}),evaluate:async()=>assessment,
        recordUsage:()=>assert.fail("no accepted usage"),saveProgress:()=>assert.fail("no progress")});
    assert.equal(res.statusCode,429);assert.equal(res.body.assessment,undefined);assert.equal(jobs.size,0);
});

test("uncertain assessments preserve retry behaviour and do not save scored progress",async()=>{
    const jobs=createBackgroundTasks(),res=response();let checks=0;
    await translationsController.handleTranslationRequest(request,res,error=>{throw error;},{background:jobs,
        checkLimit:async()=>{checks++;return{allowed:true};},evaluate:async()=>({...assessment,meaning:"uncertain"}),
        recordUsage:()=>assert.fail("uncertain is not consumed"),saveProgress:()=>assert.fail("uncertain is not progress")});
    assert.equal(res.body.assessment.meaning,"uncertain");assert.equal(checks,1);assert.equal(jobs.size,0);
});

test("the reported contracted answer bypasses AI and assessment-cache lookup, keeping grammar credit", async () => {
    const jobs=createBackgroundTasks();
    const {createAssessmentTiming}=await import("../core/assessmentTiming.js");
    let report;
    const timing=createAssessmentTiming({report:value=>{report=value;}});
    const proof={en:["They have already left."],exampleEvidence:[{grammarChecks:[
        {rule:"PRESENT_PERFECT",variantId:"affirmative",outcome:"correct",fragment:"have already left"},
        {rule:"ALREADY_YET_JUST",variantId:"already",outcome:"correct",fragment:"already"},
    ],usedWords:[{word:"they",meaning:"third-person plural subject pronoun",fragment:"They",level:"A1"},
        {word:"leave",meaning:"go away from a place",fragment:"left"}]}]};
    const task={id:"reported-they",focus:"word",target:{word:"they",meaning:"third-person plural subject pronoun"}};
    const dictionary={lookupCached:()=>null,translation:()=>"",observe:async()=>{}};
    const result=await evaluateTranslationPractice({exercise:task,source:"Вони вже пішли.",userEnglish:"They've already left",timing},
        {dictionary,background:jobs,verifySample:async()=>proof,
            assessmentCache:{evaluate:()=>assert.fail("approved example does not need assessment storage")},
            assess:()=>assert.fail("approved contraction must not call AI")});
    timing.finish({});await jobs.drain();
    assert.equal(result.meaning,"correct");assert.equal(result.word,"correct");
    assert.deepEqual(result.usedGrammar.map(item=>item.rule),["PRESENT_PERFECT","ALREADY_YET_JUST"]);
    assert.equal(result.grammarChecks[0].fragment,"They've already left");
    assert.equal(report.path,"approved_example");assert.equal(report.ms.ai,undefined);
});

test("client-supplied contracted examples cannot authorize a local correct result", async () => {
    const jobs=createBackgroundTasks();let calls=0;
    const result=await evaluateTranslationPractice({exercise:{...exercise,examples:["They've already left."]},
        source:"Вони вже пішли.",userEnglish:"They've already left."},{background:jobs,verifySample:async()=>null,
        dictionary:{lookupCached:()=>null,translation:()=>"",observe:async()=>{}},
        assess:async()=>{calls++;return{...assessment,meaning:"uncertain"};}});
    await jobs.drain();assert.equal(calls,1);assert.equal(result.meaning,"uncertain");
});
