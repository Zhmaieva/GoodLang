import assert from "node:assert/strict";
import {test} from "node:test";
import {getGrammarHintPolicy} from "../src/utils/grammarHintPolicy.js";
import {GrammarRule} from "../src/utils/rules.js";
import {getGrammarVariants} from "../../../shared/grammarVariants.mjs";

test("clear constructions stay hidden but remain available on request", () => {
    for (const rule of ["ARTICLES", "DEMONSTRATIVES", "PRESENT_SIMPLE_FREQ", "PAST_SIMPLE", "COMPARATIVES", "PREP_TIME", "LETS"]) {
        const hint = getGrammarHintPolicy(rule);
        assert.equal(hint.required, false, rule);
        assert.ok(hint.construction);
    }
});

test("targets with natural alternative translations require a short cue", () => {
    for (const rule of ["CLEFT_SENTENCES", "PARTICIPLE_CLAUSES", "REDUCED_RELATIVE_CLAUSES", "ADV_PASSIVES_REPORTING_VERBS",
        "PASSIVE_VOICE_ALL_TENSES", "GET_PAST_PARTICIPLE", "CAUSATIVE_HAVE_GET", "IN_ORDER_TO_SO_THAT", "BEFORE_AFTER_ING",
        "DESPITE_IN_SPITE_OF_ING", "COMPLEX_PREPOSITIONS", "SO_DO_I_NEITHER_DO_I", "CORRELATIVE_CONJUNCTIONS",
        "COMPLEX_NOUN_PHRASES", "INDIRECT_SPEECH_QUESTION_FORMS", "PRESENT_PERFECT", "PAST_PERFECT", "BE_GOING_TO_VS_WILL"]) {
        assert.equal(getGrammarHintPolicy(rule).required, true, rule);
    }
});

test("interchangeable forms need a cue only when the exercise tests one form", () => {
    for (const [rule, variantId, construction] of [
        ["WOULD_RATHER_PREFER", "prefer", "would prefer to …"],
        ["WOULD_RATHER_PREFER", "rather", "would rather …"],
        ["HAVE_HAVE_GOT", "have_got", "have / has got …"],
        ["EACH_OTHER_ONE_ANOTHER", "one_another", "one another"],
        ["MAY_MIGHT", "might", "might …"],
    ]) {
        assert.equal(getGrammarHintPolicy(rule).required, false, rule);
        assert.deepEqual(getGrammarHintPolicy(rule, {variantId}), {required: true, construction});
    }
});

test("cues follow the target variant without revealing example vocabulary", () => {
    assert.equal(getGrammarHintPolicy("CAUSATIVE_HAVE_GET", {variantId: "get"}).construction, "get something done");
    assert.equal(getGrammarHintPolicy("BE_GOING_TO_VS_WILL", {variantId: "decision"}).construction, "will …");
    assert.equal(getGrammarHintPolicy("HAD_BETTER", {variantId: "negative"}).construction, "had better not …");
    assert.equal(getGrammarHintPolicy("COMPLEX_PREPOSITIONS", {variantId: "instead_of"}).construction, "instead of …");
    assert.equal(getGrammarHintPolicy("PARTICIPLE_CLAUSES", {variantId: "passive"}).construction, "past participle …, …");
    const hint = getGrammarHintPolicy("ADV_PASSIVES_REPORTING_VERBS", {examples: ["The passengers were expected to arrive at noon."]});
    assert.equal(hint.construction, "… were expected to …");
    assert.doesNotMatch(hint.construction, /passengers|arrive|noon/);
});

test("mandatory cues stay short for every variant and malformed inputs are safe", () => {
    for (const rule of Object.values(GrammarRule)) {
        for (const variantId of [undefined, ...getGrammarVariants(rule).map(({id}) => id)]) {
            const hint = getGrammarHintPolicy(rule, {variantId});
            if (hint.required) assert.ok(hint.construction.length > 0 && hint.construction.length <= 80, `${rule}/${variantId}`);
        }
    }
    for (const rule of [null, "UNKNOWN_RULE", "constructor", "__proto__"]) {
        assert.deepEqual(getGrammarHintPolicy(rule, {variantId: "constructor"}), {required: false, construction: ""});
    }
    assert.equal(getGrammarHintPolicy("WOULD_RATHER_PREFER", {variantId: "constructor"}).required, false);
});
