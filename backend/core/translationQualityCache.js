import {isCompatibleVocabularyUse} from "../../shared/vocabularyUsage.mjs";
import {normalizeApprovedExampleEvidence} from "./approvedExampleEvidence.js";
import {cacheDigest, createPersistentValueCache} from "./persistentValueCache.js";

// Bump when reviewer prompts, quality criteria or normalized evidence change.
export const TRANSLATION_QUALITY_VERSION = 1;
function validOutcome(value, input) {
    if (value?.verdict === "reject") return typeof value.reason === "string" && Boolean(value.reason.trim());
    const proof = value?.evidence;
    if (value?.verdict !== "ok" || !proof || typeof proof !== "object" || Array.isArray(proof)) return false;
    if (proof.exampleEvidence !== undefined && !normalizeApprovedExampleEvidence(proof.exampleEvidence, input.en)) return false;
    if (input.focus !== "word") return true;
    if (typeof input.target?.word !== "string") return false;
    return Array.isArray(proof.targetUses) && proof.targetUses.length === input.en.length && proof.targetUses.every((use, index) => {
        if (typeof use?.word !== "string" || use.word.toLowerCase() !== input.target.word.toLowerCase()
            || typeof use.fragment !== "string" || !use.fragment.trim() || !isCompatibleVocabularyUse(input.target, use.fragment)
            || (!input.target.word.includes(" ") && !/^[a-z]+(?:['’‘-][a-z]+)*$/i.test(use.fragment.trim()))) return false;
        const source = input.en[index].toLowerCase().replace(/[’‘]/g, "'");
        const quote = use.fragment.trim().toLowerCase().replace(/[’‘]/g, "'");
        for (let at = source.indexOf(quote); at >= 0; at = source.indexOf(quote, at + 1)) {
            if (!/[\p{L}\p{N}'-]/u.test(source[at - 1] || "") && !/[\p{L}\p{N}'-]/u.test(source[at + quote.length] || "")) return true;
        }
        return false;
    });
}
export function createTranslationQualityCache({cache = createPersistentValueCache({
    namespace: `translation_quality_v${TRANSLATION_QUALITY_VERSION}`, permanent: true, archive: true,
})} = {}) {
    async function review(input, load) {
        const word = (target) => target ? {word: target.word?.toLowerCase(), meaning: target.meaning} : null;
        const key = cacheDigest([TRANSLATION_QUALITY_VERSION, input.cacheVersion, input.dictionaryVersion, input.model,
            input.locale, input.text, input.context || "", input.en, input.focus, input.rule || null,
            input.variant?.id || null, input.variant?.instruction || null, word(input.target), word(input.requestedTarget)]);
        // Cache fully expanded evidence, never numeric dictionary references whose order can change.
        return cache.getOrCreate(key, load, (value) => validOutcome(value, input));
    }
    return {review};
}
export const translationQualityCache = createTranslationQualityCache();
