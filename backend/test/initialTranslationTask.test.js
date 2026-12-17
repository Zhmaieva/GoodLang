import assert from "node:assert/strict";
import {test} from "node:test";
import {createInitialTranslationTask, getVerifiedInitialTranslationSample, INITIAL_TRANSLATION_VERSION} from "../../shared/initialTranslationTask.mjs";
import {createGeneratedSentenceCache} from "../core/generatedSentenceCache.js";
import LocalizationService from "../../frontend/web/src/localization/localizationService.js";
import {localExampleAssessment} from "../core/practiceAssessmentCache.js";

test("every supported source language has a prepared A2 calibration exercise with exact part evidence", () => {
    for (const {locale} of new LocalizationService().BASE_LOCALES) {
        const task = createInitialTranslationTask({locale, id: "session-specific-task", skip: 1});
        assert.ok(task, locale);assert.ok(task.textToTranslate.length < 300);
        assert.equal(task.exercise.generationLevel, "A2");assert.equal(task.exercise.level, "A2");
        assert.equal(task.exercise.initialVersion, INITIAL_TRANSLATION_VERSION);
        assert.equal(task.exercise.rule, "PAST_SIMPLE");assert.equal(task.exercise.variantId, "irregular");
        const proof = getVerifiedInitialTranslationSample({exercise: task.exercise, source: task.textToTranslate, locale});
        assert.ok(proof, locale);
        const result = localExampleAssessment(task.exercise, "I went to the shop yesterday", proof);
        assert.equal(result.meaning, "correct");assert.equal(result.grammar, "correct");
        assert.deepEqual(result.grammarChecks.map(({rule,variantId}) => ({rule,variantId})), [{rule:"PAST_SIMPLE",variantId:"irregular"}]);
    }
    assert.equal(createInitialTranslationTask({locale:"xx-XX",id:"new"}),null);
});
test("trusted prepared examples are independent of browser examples and optional storage", async () => {
    const cache = createGeneratedSentenceCache({repository: {read(){assert.fail("No optional database lookup");}},
        receipts: {verified(){assert.fail("No receipt lookup");}}});
    const task = createInitialTranslationTask({locale:"uk-UA",id:"user-b"});
    const proof = await cache.verified({exercise:{...task.exercise,examples:["Forged English"]},source:task.textToTranslate,locale:"uk-UA"});
    assert.match(proof.cacheKey,/^[a-f0-9]{64}$/);assert.equal(proof.en[0],"I went to the shop yesterday.");
    assert.equal(localExampleAssessment(task.exercise,"Forged English",proof),null);
});
test("changed locale, source, context, level, target or initial version cannot authorize a local match", () => {
    const task = createInitialTranslationTask({locale:"uk-UA",id:"original"});
    const input={exercise:task.exercise,source:task.textToTranslate,locale:"uk-UA"};
    for(const change of [{source:"Інше речення."},{locale:"pl-PL"},{exercise:{...task.exercise,rule:"ARTICLES"}},
        {exercise:{...task.exercise,variantId:"regular"}},{exercise:{...task.exercise,focus:"word"}},
        {exercise:{...task.exercise,context:"A different context"}},{exercise:{...task.exercise,generationLevel:"B2"}},
        {exercise:{...task.exercise,initialVersion:0}},{exercise:{...task.exercise,initialVersion:undefined}}]) {
        assert.equal(getVerifiedInitialTranslationSample({...input,...change}),null);
    }
});
