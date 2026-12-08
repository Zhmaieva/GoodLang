import {getGrammarVariant, grammarVariantEvidenceFits} from "../../shared/grammarVariants.mjs";
import {containsVocabularyWord, isCompatibleVocabularyUse} from "../../shared/vocabularyUsage.mjs";
import {isVocabularyExcluded} from "../../shared/vocabularyWords.mjs";
import {vocabularyLevelMetadata, hasVocabularyLevelAssessment} from "../../shared/vocabularyLevels.mjs";

export function expandDictionarySense(item, dictionary, locale) {
    const entry = Number.isInteger(item?.dictionarySense) && dictionary[item.dictionarySense];
    if (!entry || (item.word && (typeof item.word !== "string" || item.word.toLowerCase() !== entry.word))
        || (item.meaning && item.meaning !== entry.meaning)) return item;
    if (!item.kind && !item.word && !containsVocabularyWord(item.fragment || "", entry.word)) return item;
    const translation = entry.translations?.[locale]
        || Object.entries(entry.translations || {}).find(([key]) => key.split("-")[0] === locale.split("-")[0])?.[1];
    return {...item, word: entry.word, meaning: entry.meaning, ...(translation && {translation}),
        ...(hasVocabularyLevelAssessment(entry) && vocabularyLevelMetadata(entry.level))};
}

const contains = (text, fragment) => {
    if (typeof fragment !== "string" || !fragment.trim()) return false;
    const source = text.toLowerCase().replace(/[’‘]/g, "'");
    const quote = fragment.trim().toLowerCase().replace(/[’‘]/g, "'");
    for (let index = source.indexOf(quote); index >= 0; index = source.indexOf(quote, index + 1)) {
        if (!/[\p{L}\p{N}'-]/u.test(source[index - 1] || "") && !/[\p{L}\p{N}'-]/u.test(source[index + quote.length] || "")) return true;
    }
    return false;
};

// Only evidence approved together with the generated example can support the local fast path.
export function normalizeApprovedExampleEvidence(items, examples) {
    if (!Array.isArray(items) || items.length !== examples.length) return undefined;
    return items.map((item, index) => {
        const text = examples[index];
        const seen = new Set();
        const grammarChecks = (Array.isArray(item?.grammarChecks) ? item.grammarChecks : []).filter((check) => {
            const key = `${check?.rule}:${check?.variantId}`;
            if (seen.has(key) || !getGrammarVariant(check?.rule, check?.variantId) || check.outcome !== "correct"
                || !contains(text, check.fragment) || check.fragment.length > 300
                || !grammarVariantEvidenceFits(check.rule, check.variantId, check.fragment)) return false;
            seen.add(key); return true;
        }).slice(0, 12).map(({rule, variantId, fragment}) => ({rule, variantId, outcome: "correct", fragment: fragment.trim()}));
        const words = new Set();
        const usedWords = (Array.isArray(item?.usedWords) ? item.usedWords : []).filter((word) => {
            if (typeof word?.word !== "string" || !/^[a-z]+(?:[ '-][a-z]+)*$/i.test(word.word) || word.word.length > 60
                || words.has(word.word.toLowerCase()) || isVocabularyExcluded(word) || typeof word.meaning !== "string"
                || !word.meaning.trim() || word.meaning.length > 160 || !contains(text, word.fragment)
                || !containsVocabularyWord(word.fragment, word.word)
                || !isCompatibleVocabularyUse(word, word.fragment, {allowContext: true})) return false;
            words.add(word.word.toLowerCase()); return true;
        }).slice(0, 24).map((word) => ({word: word.word.toLowerCase(), meaning: word.meaning.trim(), fragment: word.fragment.trim(),
            ...(typeof word.translation === "string" && word.translation.trim() && word.translation.length <= 160
                ? {translation: word.translation.trim()} : {}), ...vocabularyLevelMetadata(word.level)}));
        return {grammarChecks, usedWords};
    });
}
