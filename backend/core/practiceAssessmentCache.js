import {createPersistentValueCache, cacheDigest} from "./persistentValueCache.js";
import {getGrammarVariant} from "../../shared/grammarVariants.mjs";
// Bump when assessment prompts, diagnostics or the stored result schema change.
export const ASSESSMENT_CACHE_VERSION = 1;

// Do not remove articles, commas, question marks, negation, or change internal capitalization.
export const normalizeExampleAnswer = (text) => String(text ?? "").normalize("NFC").trim()
    .replace(/[’‘]/g, "'").replace(/\s+/g, " ").replace(/(?<!\.)\.$/, "");

export function localExampleAssessment(exercise, answer, verifiedSample) {
    const index = verifiedSample?.en.findIndex((example) => normalizeExampleAnswer(example) === normalizeExampleAnswer(answer));
    if (index == null || index < 0) return null;
    const grammar = exercise.focus === "grammar";
    if (grammar && !getGrammarVariant(exercise.rule, exercise.variantId)) return null;
    const evidence = verifiedSample.exampleEvidence?.[index];
    const checks = [...(evidence?.grammarChecks || [])];
    if (grammar && !checks.some((check) => check.rule === exercise.rule && check.variantId === exercise.variantId)) {
        checks.push({rule: exercise.rule, variantId: exercise.variantId, outcome: "correct", fragment: answer.trim()});
    }
    const usedGrammar = [...new Set(checks.map(({rule}) => rule))].filter((rule) => !grammar || rule !== exercise.rule)
        .map((rule) => ({rule, outcome: "correct", fragment: checks.find((check) => check.rule === rule).fragment}));
    return {meaning: "correct", grammar: grammar ? "correct" : "untested", word: grammar ? "untested" : "correct",
        grammarChecks: checks, otherGrammar: [], usedGrammar, otherWords: [], usedWords: structuredClone(evidence?.usedWords || []),
        feedback: "", correctAnswer: "", naturalAnswer: ""};
}

const sharedResult = (value) => {
    const copy = structuredClone(value);
    copy.usedWords = (copy.usedWords || []).map(({recordId, senseId, ...word}) => word);
    for (const key of ["grammarChecks", "usedGrammar", "otherGrammar", "otherWords"]) copy[key] ||= [];
    return copy;
};

export function createPracticeAssessmentCache({cache = createPersistentValueCache({namespace: `practice_assessments_v${ASSESSMENT_CACHE_VERSION}`,
    permanent: true, maxKeys: 3000, writeBehind: true})} = {}) {
    async function evaluate({exercise, source, userEnglish, locale, model}, load) {
        const key = cacheDigest([ASSESSMENT_CACHE_VERSION, model, locale, source, exercise.context || "", exercise.sampleKey,
            exercise.focus, exercise.rule, exercise.variantId, exercise.target?.word, exercise.target?.meaning,
            // Deliberately retain exact punctuation and capitalization for diagnostic feedback.
            String(userEnglish).normalize("NFC").trim()]);
        return cache.getOrCreate(key, async () => sharedResult(await load()),
            (value) => value && typeof value === "object" && !value.target && ["correct", "incorrect"].includes(value.meaning)
                && ["correct", "incorrect", "untested"].includes(value.grammar) && ["correct", "incorrect", "untested"].includes(value.word)
                && ["grammarChecks", "usedWords", "usedGrammar", "otherGrammar", "otherWords"].every((key) => Array.isArray(value[key])));
    }
    return {evaluate};
}

export const practiceAssessmentCache = createPracticeAssessmentCache();
