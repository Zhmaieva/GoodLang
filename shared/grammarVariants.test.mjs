import assert from "node:assert/strict";
import {test} from "node:test";
import {GRAMMAR_VARIANTS, getGrammarVariants, normalizeGrammarVariants} from "./grammarVariants.mjs";
import {getGrammarMastery, getMissingGrammarAnswers, grammarAnswerMetadata} from "./grammarMastery.mjs";
import {GrammarRule as frontendRules} from "../frontend/web/src/utils/rules.js";
import {GrammarRule as backendRules} from "../backend/core/rules.js";

const DAY = 86400000;
const start = Date.UTC(2026, 11, 5);
const attempt = (id, part, outcome = "correct", day = 0, extra = {}) => ({id, at: start + day * DAY,
    sentence: `Independent sentence ${id}`, outcome, variants: [{id: part, outcome}], ...extra});

test("the part catalogue covers all active rules with distinct bounded practical targets", () => {
    assert.deepEqual(Object.keys(GRAMMAR_VARIANTS).sort(), Object.values(frontendRules).sort());
    assert.deepEqual(Object.keys(GRAMMAR_VARIANTS).sort(), Object.values(backendRules).sort());
    for (const [rule, variants] of Object.entries(GRAMMAR_VARIANTS)) {
        assert.ok(variants.length >= 1 && variants.length <= 5, rule);
        assert.equal(new Set(variants.map(({id}) => id)).size, variants.length, rule);
        for (const {id, uk, en, instruction} of variants) {
            assert.match(id, /^[a-z][a-z0-9_]{0,59}$/);
            assert.ok(uk && en && instruction && instruction.length <= 200, `${rule}/${id}`);
        }
    }
    assert.deepEqual(getGrammarVariants("ARTICLES").map(({id}) => id), ["indefinite", "definite", "zero"]);
    assert.deepEqual(getGrammarVariants("DEMONSTRATIVES").map(({id}) => id), ["this", "that", "these", "those"]);
    assert.deepEqual(getGrammarVariants("PRESENT_SIMPLE_FREQ").map(({id}) => id), ["affirmative", "negative", "question"]);
});

test("a first-pass success closes only its part and all parts are required for Learned", () => {
    const history = [attempt("a", "indefinite")];
    const partial = getGrammarMastery({rule: "ARTICLES", history});
    assert.equal(partial.status, "in progress");
    assert.deepEqual(partial.coverage, {tested: 1, learned: 1, total: 3});
    assert.equal(partial.dueAt, null);
    assert.equal(partial.variants.find(({id}) => id === "definite").status, "not defined");
    history.push(attempt("the", "definite"), attempt("bare", "zero"));
    const complete = getGrammarMastery({rule: "ARTICLES", history});
    assert.equal(complete.status, "learned");
    assert.deepEqual(complete.coverage, {tested: 3, learned: 3, total: 3});
    assert.equal(complete.dueAt, null);
});

test("only an errored part needs recovery and its one fourteen-day review", () => {
    const history = [attempt("a", "indefinite"), attempt("bare", "zero"), attempt("wrong-the", "definite", "incorrect")];
    let skill = getGrammarMastery({rule: "ARTICLES", history});
    assert.equal(skill.status, "needs practice");
    assert.deepEqual(skill.coverage, {tested: 3, learned: 2, total: 3});
    history.push(attempt("fixed-the", "definite", "correct", 1));
    skill = getGrammarMastery({rule: "ARTICLES", history});
    assert.equal(skill.status, "learned");
    assert.equal(skill.dueAt, start + 15 * DAY);
    assert.equal(skill.variants.find(({id}) => id === "indefinite").dueAt, null);
    history.push(attempt("review-the", "definite", "correct", 15));
    skill = getGrammarMastery({rule: "ARTICLES", history});
    assert.equal(skill.dueAt, null);
    history.push(attempt("new-bare-error", "zero", "incorrect", 20));
    skill = getGrammarMastery({rule: "ARTICLES", history});
    assert.equal(skill.status, "needs practice");
    assert.equal(skill.variants.find(({id}) => id === "definite").status, "learned");
});

test("one answer can demonstrate several parts without becoming several rule attempts", () => {
    const history = [{...attempt("mixed", "indefinite", "incorrect"), variants: [
        {id: "indefinite", outcome: "correct"}, {id: "definite", outcome: "incorrect"},
    ]}];
    const skill = getGrammarMastery({rule: "ARTICLES", history});
    assert.deepEqual(skill.coverage, {tested: 2, learned: 1, total: 3});
    const answers = getMissingGrammarAnswers({rule: "ARTICLES", history});
    assert.equal(answers.length, 1);
    assert.equal(answers[0].score, 0);
    assert.equal(answers[0].variants.length, 2);
    assert.deepEqual(getGrammarMastery({rule: "ARTICLES", answers}).coverage, skill.coverage);
});

test("old scores retain history but cannot stand in for unknown parts; hints and uncertainty do not close parts", () => {
    const answers = [{id: "old", rule: "ARTICLES", score: 100, date: new Date(start).toISOString()}];
    const legacy = getGrammarMastery({rule: "ARTICLES", answers});
    assert.equal(legacy.history.length, 1);
    assert.equal(legacy.status, "in progress");
    assert.deepEqual(legacy.coverage, {tested: 0, learned: 0, total: 3});
    const history = [attempt("hinted", "indefinite", "correct", 0, {assisted: true}),
        attempt("uncertain", "definite", "uncertain")];
    const helped = getGrammarMastery({rule: "ARTICLES", history});
    assert.deepEqual(helped.coverage, {tested: 0, learned: 0, total: 3});
    assert.equal(helped.status, "not defined");
});

test("metadata validates part IDs and old score replicas preserve recovered part evidence", () => {
    assert.deepEqual(normalizeGrammarVariants([null, {}, {id: "unknown", outcome: "correct"}, {id: "definite", outcome: "correct"},
        {id: "definite", outcome: "incorrect"}], "ARTICLES"), [{id: "definite", outcome: "incorrect"}]);
    const history = [attempt("linked", "these")];
    const answers = [{id: "score", practiceId: "linked", score: 100, date: new Date(start).toISOString()}];
    const skill = getGrammarMastery({rule: "DEMONSTRATIVES", history, answers});
    assert.equal(skill.history.length, 1);
    assert.deepEqual(skill.coverage, {tested: 1, learned: 1, total: 4});
    assert.equal(grammarAnswerMetadata({rule: "ARTICLES", variants: [{id: "these", outcome: "correct"}]}).variants, undefined);
});

test("an unclassified later error cannot silently leave a previously completed rule closed", () => {
    const history = getGrammarVariants("ARTICLES").map(({id}) => attempt(id, id));
    history.push({id: "older-client-error", at: start + DAY, sentence: "New bad sentence", outcome: "incorrect"});
    const reopened = getGrammarMastery({rule: "ARTICLES", history});
    assert.equal(reopened.status, "needs practice");
    assert.equal(reopened.legacyReview, true);
    history.push(attempt("fresh-check", "definite", "correct", 2));
    assert.equal(getGrammarMastery({rule: "ARTICLES", history}).status, "learned");
});
