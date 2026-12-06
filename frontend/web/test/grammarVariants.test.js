import assert from "node:assert/strict";
import {beforeEach, test} from "node:test";
import {chooseTranslationTargets, readTranslationPractice, recordTranslationOutcome, recordTranslationShown} from "../src/services/translationPractice.js";
import {getGrammarVariants} from "../../../shared/grammarVariants.mjs";

const DAY = 86400000;
const now = Date.UTC(2026, 11, 5);
beforeEach(() => {
    const values = new Map();
    globalThis.localStorage = {getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value),
        removeItem: (key) => values.delete(key)};
    globalThis.window = {localStorage};
});
const pick = (time = now) => chooseTranslationTargets({rulePool: ["ARTICLES"], knownWords: [], now: time, random: () => 0});
function record(part, outcome = "correct", time = now, id = part) {
    const task = {id, rule: "ARTICLES", focus: "grammar", variantId: part, sentence: `Independent sentence ${id}`};
    return recordTranslationOutcome(task, {meaning: "correct", grammar: outcome,
        grammarChecks: [{rule: task.rule, variantId: part, outcome, fragment: "a book"}]}, {now: time});
}

test("the queue tests remaining parts rather than repeating an already passed article case", () => {
    assert.equal(pick().variantId, "indefinite");
    record("indefinite");
    assert.equal(pick(now + 33 * DAY).variantId, "definite");
    record("definite");
    assert.equal(pick().variantId, "zero");
    record("zero");
    assert.equal(pick(now + 100 * DAY), null);
    assert.equal(readTranslationPractice().grammar.ARTICLES.status, "learned");
});

test("an errored part precedes untested ones and only that part returns for its review", () => {
    record("indefinite");
    record("definite", "incorrect", now, "wrong");
    assert.equal(pick().variantId, "definite");
    assert.equal(pick().reason, "review");
    record("definite", "correct", now + DAY, "fixed");
    assert.equal(pick(now + DAY).variantId, "zero");
    assert.equal(pick(now + 15 * DAY).variantId, "definite");
    record("zero", "correct", now + 2 * DAY);
    assert.equal(pick(now + 2 * DAY), null);
    record("definite", "correct", now + 15 * DAY, "review");
    assert.equal(pick(now + 30 * DAY), null);
});

test("incidental mixed article results preserve passed parts, one rule attempt and duplicate protection", () => {
    const task = {id: "mixed", focus: "grammar", rule: "PRESENT_SIMPLE_FREQ", variantId: "affirmative", sentence: "Речення."};
    const assessment = {meaning: "correct", grammar: "correct", grammarChecks: [
        {rule: "PRESENT_SIMPLE_FREQ", variantId: "affirmative", outcome: "correct"},
        {rule: "ARTICLES", variantId: "indefinite", outcome: "correct"},
        {rule: "ARTICLES", variantId: "definite", outcome: "incorrect"},
    ]};
    const result = recordTranslationOutcome(task, assessment, {now});
    assert.deepEqual(result.otherGrammar, ["ARTICLES"]);
    assert.equal(result.grammarResults.ARTICLES.outcome, "incorrect");
    const skill = readTranslationPractice().grammar.ARTICLES;
    assert.deepEqual(skill.coverage, {tested: 2, learned: 1, total: 3});
    assert.equal(skill.history.length, 1);
    assert.deepEqual(recordTranslationOutcome(task, assessment, {now}), {});
});

test("showing a part does not credit it and a failed generation can try another part of the same rule", async () => {
    const first = pick();
    recordTranslationShown({...first, id: "shown", sentence: "Це книжка."}, now);
    assert.equal(readTranslationPractice().grammar.ARTICLES, undefined);
    const next = chooseTranslationTargets({rulePool: ["ARTICLES"], knownWords: [], now, random: () => 0, excluded: [first]});
    assert.equal(next.rule, "ARTICLES");
    assert.notEqual(next.variantId, first.variantId);
    assert.equal(getGrammarVariants(next.rule).some(({id}) => id === next.variantId), true);
});
