import {getGrammarMastery, getMissingGrammarAnswers} from "../../../../shared/grammarMastery.mjs";
import {normalizeGrammarVariants} from "../../../../shared/grammarVariants.mjs";
import {LEVEL_RULES} from "../utils/rules.js";

function readStored(key, fallback) {
    try {
        return JSON.parse(localStorage.getItem(key)) ?? fallback;
    } catch {
        return fallback;
    }
}

export function repairGrammarAnswers(answers, state = readStored("goodlang_translation_practice_v1", {})) {
    const repaired = [];
    const positions = new Map();
    for (const answer of Array.isArray(answers) ? answers : []) {
        const key = answer?.practiceId && answer.rule ? `${answer.rule}:${answer.practiceId}` : null;
        const index = key ? positions.get(key) : undefined;
        if (index !== undefined) {
            const prior = repaired[index];
            // A late sync may return the original score after its history was recovered locally.
            const original = prior.id?.startsWith("grammar:") && !answer.id?.startsWith("grammar:") ? answer : prior;
            repaired[index] = {...original, assisted: prior.assisted === true || answer.assisted === true,
                ...(prior.variants?.length || answer.variants?.length
                    ? {variants: normalizeGrammarVariants([...(prior.variants || []), ...(answer.variants || [])], answer.rule)} : {})};
            continue;
        }
        if (key) positions.set(key, repaired.length);
        repaired.push(answer);
    }
    const levels = new Map(Object.entries(LEVEL_RULES).flatMap(([level, rules]) => rules.map((rule) => [rule, level])));
    for (const [rule, skill] of Object.entries(state?.grammar ?? {})) {
        if (!levels.has(rule)) continue;
        repaired.push(...getMissingGrammarAnswers({rule, level: levels.get(rule), history: skill?.history,
            answers: repaired.filter((answer) => answer?.rule === rule)}));
    }
    return Array.isArray(answers) && repaired.length === answers.length
        && repaired.every((answer, index) => answer === answers[index]) ? answers : repaired;
}

export function getGrammarMasteries(answers = readStored("answers_data", []),
    state = readStored("goodlang_translation_practice_v1", {})) {
    const byRule = new Map();
    for (const answer of Array.isArray(answers) ? answers : []) {
        if (!answer?.rule) continue;
        if (!byRule.has(answer.rule)) byRule.set(answer.rule, []);
        byRule.get(answer.rule).push(answer);
    }
    const localGrammar = state?.grammar ?? {};
    const rules = new Set([...byRule.keys(), ...Object.keys(localGrammar)]);
    return Object.fromEntries([...rules].map((rule) => [rule, getGrammarMastery({
        rule, answers: byRule.get(rule), history: localGrammar[rule]?.history,
    })]));
}
