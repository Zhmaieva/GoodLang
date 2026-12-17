import assert from "node:assert/strict";
import test from "node:test";
import {GrammarRule, LEVEL_RULES as backendLevels} from "../backend/core/rules.js";
import {LEVEL_RULES as frontendLevels} from "../frontend/web/src/utils/rules.js";
import {matchesCatalogueLevel} from "../frontend/web/src/utils/catalogueLevels.js";
import {recommendPracticalGrammarRules} from "./grammarPriorities.mjs";

const advanced = ["CLEFT_SENTENCES", "THIRD_CONDITIONAL_VARIATIONS"];

test("existing C1 rules have one matching category on frontend and backend", () => {
    assert.deepEqual(frontendLevels, backendLevels);
    assert.deepEqual(backendLevels.C1, advanced);
    const rules = Object.values(backendLevels).flat();
    assert.equal(rules.length, 90);
    assert.equal(new Set(rules).size, rules.length);
    assert.deepEqual([...rules].sort(), Object.values(GrammarRule).sort());
    for (const rule of advanced) assert.equal(backendLevels.B2.includes(rule), false);
    assert.equal(backendLevels.B2.length, 13);
    assert.equal(matchesCatalogueLevel("C1", "advanced"), true);
    assert.equal(matchesCatalogueLevel("C1", "intermediate"), false);
});

test("C1 rules remain available to automatic recommendations", () => {
    const stats = new Map(Object.values(GrammarRule).map((rule) => [rule, {
        attempts: 5,
        mastery: {status: advanced.includes(rule) ? "needs practice" : "learned", dueAt: null},
    }]));
    const result = recommendPracticalGrammarRules({levelRules: backendLevels, stats, max: 7, random: () => 0});
    assert.deepEqual([...result].sort(), [...advanced].sort());
});
