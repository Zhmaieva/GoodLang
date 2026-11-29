import assert from "node:assert/strict";
import {test} from "node:test";
import {GrammarRule} from "../src/utils/rules.js";
import {getGrammarConstruction, GRAMMAR_CONSTRUCTIONS} from "../src/utils/grammarConstructions.js";

test("every grammar rule has a readable construction rather than a rule name", () => {
    assert.deepEqual(Object.keys(GRAMMAR_CONSTRUCTIONS).sort(), Object.keys(GrammarRule).sort());
    for (const rule of Object.values(GrammarRule)) {
        const pattern = getGrammarConstruction(rule);
        assert.ok(pattern.length > 0 && pattern.length < 160, rule);
        assert.doesNotMatch(pattern, /Conditional|Passive Voice|Advanced passives|Complex prepositions|V3/, rule);
    }
});

test("the reported rain exercise shows It is said that without revealing its answer", () => {
    const pattern = getGrammarConstruction("ADV_PASSIVES_REPORTING_VERBS", ["It is said that it will rain tomorrow."]);
    assert.equal(pattern, "It is said that …");
    assert.doesNotMatch(pattern, /rain|tomorrow/);
});

test("reporting patterns follow the actual voice, reporting verb and tense in the exercise", () => {
    const cases = [
        ["It is believed that the painting is genuine.", "It is believed that …"],
        ["It was reported that the road was closed.", "It was reported that …"],
        ["He is said to live abroad.", "… is said to …"],
        ["She is believed to have left.", "… is believed to have …"],
        ["The passengers were expected to arrive at noon.", "… were expected to …"],
    ];
    for (const [example, expected] of cases) assert.equal(getGrammarConstruction("ADV_PASSIVES_REPORTING_VERBS", [example]), expected);
});

test("construction variants match questions, negatives and the preposition actually used", () => {
    assert.equal(getGrammarConstruction("PAST_SIMPLE", ["Did you see the film?"]), "Did …?");
    assert.equal(getGrammarConstruction("PAST_SIMPLE", ["I didn't see it."]), "didn't + …");
    assert.equal(getGrammarConstruction("PRESENT_SIMPLE_FREQ", ["Does she work here?"]), "Do / Does …?");
    assert.equal(getGrammarConstruction("COMPLEX_PREPOSITIONS", ["The train was late because of a breakdown."]), "because of …");
    assert.equal(getGrammarConstruction("CORRELATIVE_CONJUNCTIONS", ["Neither Jane nor John came."]), "neither … nor …");
});

test("cached and legacy exercises work without examples and malformed or unknown inputs never expose a rule ID", () => {
    assert.equal(getGrammarConstruction("ADV_PASSIVES_REPORTING_VERBS"), GRAMMAR_CONSTRUCTIONS.ADV_PASSIVES_REPORTING_VERBS);
    assert.equal(getGrammarConstruction("PRESENT_PERFECT", null), GRAMMAR_CONSTRUCTIONS.PRESENT_PERFECT);
    assert.equal(getGrammarConstruction("PRESENT_PERFECT", [null, 42, ""]), GRAMMAR_CONSTRUCTIONS.PRESENT_PERFECT);
    assert.equal(getGrammarConstruction("UNKNOWN_INTERNAL_RULE", ["Full answer."]), "");
    assert.equal(getGrammarConstruction(null), "");
    assert.equal(getGrammarConstruction("constructor"), "");
});
