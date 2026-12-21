import assert from "node:assert/strict";
import {test} from "node:test";
import {localExampleAssessment} from "../core/practiceAssessmentCache.js";
import {matchApprovedAnswer, normalizeExampleAnswer} from "../core/approvedAnswerMatch.js";

// The independently reviewed example/evidence from the reported type of exercise.
const sample = {en: ["They have already left."], exampleEvidence: [{grammarChecks: [
    {rule: "PRESENT_PERFECT", variantId: "affirmative", outcome: "correct", fragment: "have already left"},
    {rule: "ALREADY_YET_JUST", variantId: "already", outcome: "correct", fragment: "already"},
], usedWords: [{word: "they", meaning: "third-person plural subject pronoun", fragment: "They", level: "A1"},
    {word: "leave", meaning: "go away from a place", fragment: "left"}]}]};
const exercise = {focus: "word", target: {word: "they", meaning: "third-person plural subject pronoun"}};

test("They've already left is confirmed locally and all evidence quotes the actual answer", () => {
    const before = structuredClone(sample);
    for (const answer of ["They've already left", "  They’ve   already left.  "]) {
        const result = localExampleAssessment(exercise, answer, sample);
        assert.equal(result.meaning, "correct");
        assert.equal(result.word, "correct");
        assert.equal(result.feedback, "");
        assert.equal(result.grammar, "untested");
        assert.deepEqual(result.usedGrammar.map(item => item.rule), ["PRESENT_PERFECT", "ALREADY_YET_JUST"]);
        assert.deepEqual(result.usedWords.map(item => item.word), ["they", "leave"]);
        for (const item of [...result.grammarChecks, ...result.usedWords, ...result.usedGrammar]) {
            assert.ok(answer.includes(item.fragment), item.fragment);
        }
        assert.match(result.grammarChecks[0].fragment, /^They['’]ve/);
    }
    assert.deepEqual(sample, before, "projection must not mutate the approved evidence");
});

test("the same matching works for a grammar target and in the full-form direction", () => {
    const grammar = {focus: "grammar", rule: "PRESENT_PERFECT", variantId: "affirmative"};
    const result = localExampleAssessment(grammar, "They've already left.", sample);
    assert.equal(result.grammar, "correct");
    assert.equal(result.grammarChecks.length, 2);
    assert.deepEqual(result.usedGrammar.map(item => item.rule), ["ALREADY_YET_JUST"]);
    const contracted = {...sample, en: ["They've already left."], exampleEvidence: [{...sample.exampleEvidence[0], grammarChecks: [
        {...sample.exampleEvidence[0].grammarChecks[0], fragment: "They've already left"},
    ]}]};
    const full = localExampleAssessment(grammar, "They have already left.", contracted);
    assert.equal(full.grammar, "correct");
    assert.equal(full.grammarChecks[0].fragment, "They have already left");
});

test("I, you, we and they have contractions support independently evidenced predicates", () => {
    for (const [prefix, contraction] of [["I", "I've"], ["You", "You've"], ["We", "We've"], ["They", "They've"]]) {
        for (const predicate of ["already left", "not gone", "been working", "run out of milk", "finished the work"]) {
            const proof = {...sample, en: [`${prefix} have ${predicate}.`], exampleEvidence: [{grammarChecks: [
                {...sample.exampleEvidence[0].grammarChecks[0], fragment: `have ${predicate}`},
            ]}]};
            assert.ok(matchApprovedAnswer(`${contraction} ${predicate}.`, proof));
        }
    }
});

test("negation, changed verbs, punctuation, articles and capitalization still require assessment", () => {
    for (const answer of ["They've not already left.", "They've already leave.", "They've already left?",
        "They've already, left.", "they've already left.", "They've already left the.", "They already left."]) {
        assert.equal(localExampleAssessment(exercise, answer, sample), null, answer);
    }
    assert.equal(normalizeExampleAnswer("They've already left."), "They've already left");
    assert.notEqual(normalizeExampleAnswer("They've already left."), normalizeExampleAnswer("They have already left."),
        "general/campaign comparison does not broaden without approved grammar evidence");
});

test("missing perfect evidence, ambiguous contractions and auxiliary ellipsis never use this shortcut", () => {
    assert.equal(matchApprovedAnswer("They've already left.", {en: sample.en}), null);
    assert.equal(matchApprovedAnswer("They've already left.", {...sample, exampleEvidence: [{grammarChecks: [
        {...sample.exampleEvidence[0].grammarChecks[0], outcome: "uncertain"},
    ]}]}), null);
    for (const [answer, example] of [["He's left.", "He has left."], ["They'd left.", "They had left."],
        ["They've.", "They have."], ["They've too.", "They have too."],
        ["They've in the past.", "They have in the past."], ["They've to go.", "They have to go."]]) {
        assert.equal(matchApprovedAnswer(answer, {...sample, en: [example]}), null, answer);
    }
    assert.equal(matchApprovedAnswer("", {en: [""]}), null);
});

test("evidence projection respects word boundaries and preserves Unicode source spans", () => {
    const match = matchApprovedAnswer("  İpek has a café.  ", {en: ["İpek has a café."]});
    assert.equal(match.quote("has a café"), "has a café");
    assert.equal(match.quote("has"), "has");
    assert.equal(match.quote("pek"), null);
    assert.equal(match.quote("invented"), null);
    const decomposed = "Cafe\u0301 has closed.";
    assert.equal(matchApprovedAnswer(decomposed, {en: ["Café has closed."]}).quote("Café"), "Cafe\u0301");
});


test("perfect evidence in a different clause does not authorize changing another use of have", () => {
    const proof = {en: ["They have painted walls, and we have left."], exampleEvidence: [{grammarChecks: [
        {rule: "PRESENT_PERFECT", variantId: "affirmative", outcome: "correct", fragment: "we have left"},
    ]}]};
    assert.equal(matchApprovedAnswer("They've painted walls, and we have left.", proof), null);
    assert.ok(matchApprovedAnswer("They have painted walls, and we've left.", proof));
});
