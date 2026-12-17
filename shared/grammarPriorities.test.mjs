import assert from "node:assert/strict";
import {test} from "node:test";
import {GrammarRule as backendRules, LEVEL_RULES} from "../backend/core/rules.js";
import {GrammarRule as frontendRules} from "../frontend/web/src/utils/rules.js";
import {GRAMMAR_PRIORITY_GROUPS, availablePracticalGrammar, grammarPriorityGroup, recommendPracticalGrammarRules, selectPracticalGrammar} from "./grammarPriorities.mjs";

test("all 90 grammar rules have exactly one practical priority and exclude the retired phrasal verb category", () => {
    const rules = Object.values(GRAMMAR_PRIORITY_GROUPS).flatMap(({rules}) => rules);
    assert.equal(new Set(rules).size, rules.length);
    assert.equal(rules.length, 90);
    assert.equal(rules.includes("PHRASAL_VERBS_COMMON"), false);
    assert.deepEqual([...rules].sort(), Object.values(backendRules).sort());
    assert.deepEqual([...rules].sort(), Object.values(frontendRules).sort());
    assert.equal(grammarPriorityGroup("ADV_PASSIVES_REPORTING_VERBS"), "specialist");
    for (const rule of ["ARTICLES", "PRESENT_PERFECT", "PREP_PLACE", "RELATIVE_CLAUSES", "HAD_BETTER"]) {
        assert.equal(grammarPriorityGroup(rule), "common");
    }
});

test("group weights remain 80/15/5 even with many specialist mistakes", () => {
    const candidates = Object.values(backendRules).map((rule) => ({rule,
        priority: grammarPriorityGroup(rule) === "specialist" ? 0 : 2}));
    const counts = {common: 0, extended: 0, specialist: 0};
    for (let index = 0; index < 1000; index += 1) {
        let draw = 0;
        const selected = selectPracticalGrammar(candidates, {random: () => draw++ % 2 === 0 ? (index + 0.5) / 1000 : 0});
        counts[grammarPriorityGroup(selected.rule)] += 1;
    }
    assert.deepEqual(counts, {common: 800, extended: 150, specialist: 50});
});

test("recent mistakes still beat due reviews and new rules inside the chosen group", () => {
    const candidates = [{rule: "ARTICLES", priority: 0}, {rule: "PAST_SIMPLE", priority: 1},
        {rule: "RELATIVE_CLAUSES", priority: 2}, {rule: "ADV_PASSIVES_REPORTING_VERBS", priority: 0}];
    assert.equal(selectPracticalGrammar(candidates, {random: () => 0}).rule, "ARTICLES");
    assert.equal(selectPracticalGrammar(candidates, {recentRules: ["ARTICLES"], random: () => 0}).rule, "ARTICLES");
    assert.equal(selectPracticalGrammar(candidates, {recentRules: ["ARTICLES", "PAST_SIMPLE"], random: () => 0}).rule, "ARTICLES");
    assert.equal(selectPracticalGrammar(candidates, {recentRules: ["ARTICLES", "PAST_SIMPLE", "RELATIVE_CLAUSES"], random: () => 0}).rule, "ARTICLES");
});

test("recent due reviews beat new rules, and learned rules remain excluded", () => {
    const candidates = [{rule: "HAD_BETTER", eligible: false, priority: 3},
        {rule: "PRESENT_PERFECT", priority: 1}, {rule: "WOULD_RATHER_PREFER", priority: 2},
        {rule: "COMPLEX_PREPOSITIONS", priority: 2}, {rule: "MIXED_CONDITIONALS", priority: 2}];
    assert.equal(selectPracticalGrammar(candidates, {
        recentRules: ["PRESENT_PERFECT"], random: () => 0,
    }).rule, "PRESENT_PERFECT");
    assert.equal(selectPracticalGrammar(candidates.filter(({rule}) => rule !== "PRESENT_PERFECT"), {
        recentRules: ["COMPLEX_PREPOSITIONS", "WOULD_RATHER_PREFER"], random: () => 0,
    }).rule, "COMPLEX_PREPOSITIONS");
});

test("equally urgent rules still avoid recent repeats and fall back to the oldest of that priority", () => {
    const candidates = [{rule: "ARTICLES", priority: 0}, {rule: "PAST_SIMPLE", priority: 0},
        {rule: "RELATIVE_CLAUSES", priority: 0}, {rule: "HAD_BETTER", priority: 2}];
    assert.equal(selectPracticalGrammar(candidates, {
        recentRules: ["ARTICLES"], random: () => 0,
    }).rule, "PAST_SIMPLE");
    assert.equal(selectPracticalGrammar(candidates, {
        recentRules: ["PAST_SIMPLE", "ARTICLES", "RELATIVE_CLAUSES"], random: () => 0,
    }).rule, "PAST_SIMPLE");
});

test("empty groups are skipped instead of reopening learned rules", () => {
    const candidates = [{rule: "ARTICLES", eligible: false, priority: 3},
        {rule: "ADV_PASSIVES_REPORTING_VERBS", eligible: true, priority: 0}];
    assert.equal(selectPracticalGrammar(candidates, {random: () => 0}).rule, "ADV_PASSIVES_REPORTING_VERBS");
    assert.equal(selectPracticalGrammar(candidates, {random: () => 0.999}).rule, "ADV_PASSIVES_REPORTING_VERBS");
    assert.deepEqual(availablePracticalGrammar(candidates.map((item) => ({...item, eligible: false}))), []);
    assert.equal(selectPracticalGrammar([]), null);
    assert.equal(selectPracticalGrammar([{rule: "ARTICLES"}], {random: () => 0.99}).rule, "ARTICLES");
});

test("automatic recommendations prioritize practical weak rules across all levels", () => {
    const stats = new Map(Object.values(backendRules).map((rule) => [rule, {attempts: 5,
        accuracy: grammarPriorityGroup(rule) === "specialist" ? 0 : 50}]));
    const plan = recommendPracticalGrammarRules({levelRules: LEVEL_RULES, stats, max: 7, random: () => 0});
    assert.equal(plan.length, 7);
    assert.equal(new Set(plan).size, 7);
    assert.ok(plan.every((rule) => grammarPriorityGroup(rule) === "common"));
    const specialist = recommendPracticalGrammarRules({levelRules: LEVEL_RULES, max: 1, random: () => 0.99});
    assert.ok([...LEVEL_RULES.B2, ...LEVEL_RULES.C1].includes(specialist[0]));
    assert.equal(grammarPriorityGroup(specialist[0]), "specialist");
});

test("remaining groups retain their relative weights when common rules are complete", () => {
    const candidates = [{rule: "ARTICLES", eligible: false}, {rule: "PAST_PERFECT"}, {rule: "PARTICIPLE_CLAUSES"}];
    const counts = {extended: 0, specialist: 0};
    for (let index = 0; index < 1000; index += 1) {
        let draw = 0;
        const selected = selectPracticalGrammar(candidates, {random: () => draw++ % 2 === 0 ? (index + 0.5) / 1000 : 0});
        counts[grammarPriorityGroup(selected.rule)] += 1;
    }
    assert.deepEqual(counts, {extended: 750, specialist: 250});
});

test("recommendations include only mistakes, due reviews and untested rules", () => {
    const now = Date.now();
    const stats = new Map(Object.values(backendRules).map((rule) => [rule, {
        attempts: 2, accuracy: 100, mastery: {status: "learned", dueAt: null},
    }]));
    stats.set("WOULD_RATHER_PREFER", {attempts: 1, accuracy: 100, mastery: {status: "learned", dueAt: now + 11 * 86400000}});
    assert.deepEqual(recommendPracticalGrammarRules({levelRules: LEVEL_RULES, stats, now}), []);
    stats.set("BE_FROM_NATIONALITY", {attempts: 0});
    stats.set("PAST_PERFECT", {attempts: 1, accuracy: 100, mastery: {status: "learned", dueAt: now}});
    assert.deepEqual(recommendPracticalGrammarRules({levelRules: LEVEL_RULES, stats, now, random: () => 0}),
        ["BE_FROM_NATIONALITY", "PAST_PERFECT"]);
    stats.set("BE_FROM_NATIONALITY", {attempts: 2, accuracy: 50, mastery: {status: "learned", dueAt: now + 86400000}});
    assert.deepEqual(recommendPracticalGrammarRules({levelRules: LEVEL_RULES, stats, now, random: () => 0}), ["PAST_PERFECT"]);
});
