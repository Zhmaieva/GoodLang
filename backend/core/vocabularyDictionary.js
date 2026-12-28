import SEED from "../../shared/vocabularyDictionary.json" with {type: "json"};
import {getVocabularyLevelMetadata, hasVocabularyLevelAssessment, vocabularyLevelMetadata} from "../../shared/vocabularyLevels.mjs";
import {createPersistentValueCache, cacheDigest} from "./persistentValueCache.js";
import {isVocabularyExcluded} from "../../shared/vocabularyWords.mjs";

const normalized = (text) => String(text ?? "").normalize("NFKC").trim().replace(/\s+/g, " ");
// Bump when translation, meaning-alias or lexical calibration semantics change.
export const VOCABULARY_DICTIONARY_VERSION = 1;
const headword = (text) => normalized(text).toLowerCase();
const meaningKey = (text) => normalized(text);
const translation = (text) => typeof text === "string" && text.trim() && text.length <= 160 ? text.trim() : "";
export const dictionaryLocale = (locale) => {
    try {return Intl.getCanonicalLocales(String(locale || "uk-UA"))[0] || "uk-UA";} catch {return "uk-UA";}
};
const wordKey = (word) => cacheDigest([VOCABULARY_DICTIONARY_VERSION, "dictionary", headword(word)]);
const validWord = (word) => /^[a-z]+(?:[ '-][a-z]+)*$/i.test(word) && word.length <= 60;
const getTranslation = (entry, locale) => {
    const language = dictionaryLocale(locale);
    return translation(entry?.translations?.[language]) || translation(Object.entries(entry?.translations || {})
        .find(([key, text]) => key.split("-")[0] === language.split("-")[0] && translation(text))?.[1]);
};

export function createVocabularyDictionary({cache = createPersistentValueCache({namespace: `vocabulary_dictionary_v${VOCABULARY_DICTIONARY_VERSION}`, permanent: true, writeBehind: true}), seed = SEED} = {}) {
    const pending = new Map();
    const seedFor = (word) => seed.filter((entry) => entry.word === word).map((entry) => ({...entry,
        aliases: [...new Set([entry.meaning, ...(entry.aliases || [])])], translations: {...entry.translations},
        ...vocabularyLevelMetadata(Object.hasOwn(entry, "level") ? entry.level : undefined)}));
    function mergeEntries(word, stored) {
        const result = seedFor(word);
        for (const item of Array.isArray(stored?.senses) ? stored.senses : []) {
            if (typeof item?.meaning !== "string" || item.meaning.length > 160) continue;
            const existing = result.find((entry) => entry.aliases.includes(item.meaning));
            if (existing) Object.assign(existing, item, {translations: {...existing.translations, ...item.translations}});
            else result.push(item);
        }
        return result.map(entry => ({...entry, ...getVocabularyLevelMetadata({...entry, word})}));
    }
    async function entries(word) {
        return mergeEntries(word, await cache.get(wordKey(word)));
    }
    function lookupCached(word, meaning) {
        const normalizedWord = headword(word);
        return mergeEntries(normalizedWord, cache.peek?.(wordKey(normalizedWord)))
            .find(entry => entry.aliases?.some(alias => meaningKey(alias) === meaningKey(meaning))) || null;
    }
    async function lookup(word, meaning, locale) {
        return (await entries(headword(word))).find((entry) => entry.aliases?.some((alias) => meaningKey(alias) === meaningKey(meaning))) || null;
    }
    async function observe(items, locale) {
        locale = dictionaryLocale(locale);
        await Promise.all((items || []).map(async (item) => {
            const word = headword(item.word);
            const meaning = meaningKey(item.meaning);
            if (!validWord(word) || isVocabularyExcluded(item) || meaning.length > 160
                || (!translation(item.translation) && !hasVocabularyLevelAssessment(item))) return;
            await cache.update(wordKey(word), (prior) => {
                const senses = [...(prior?.senses || seedFor(word))];
                const index = senses.findIndex((entry) => entry.aliases?.includes(meaning));
                const old = senses[index] || {meaning, aliases: [meaning], translations: {}};
                const aliases = [...new Set([...(old.aliases || []), meaning, ...(item.aliases || []).filter((alias) => typeof alias === "string" && alias.length <= 160)])];
                const value = {meaning: old.meaning, aliases, translations: {...old.translations,
                    ...(translation(item.translation) && !getTranslation(old, locale) ? {[locale]: translation(item.translation)} : {})},
                    ...(hasVocabularyLevelAssessment(old) ? vocabularyLevelMetadata(old.level)
                        : hasVocabularyLevelAssessment(item) ? vocabularyLevelMetadata(item.level) : vocabularyLevelMetadata(undefined))};
                if (index >= 0 && JSON.stringify(value) === JSON.stringify(old)) return prior;
                if (index >= 0) senses[index] = value; else senses.push(value);
                return {word, senses: senses.slice(-48)};
            });
        }));
    }
    async function forWords(words) {
        const unique = [...new Set(words.map(headword).filter(validWord))].slice(0, 64);
        return (await Promise.all(unique.map(async (word) => (await entries(word)).map((entry) => ({word, ...entry}))))).flat().slice(0, 96);
    }
    async function resolve(senses, {locale = "uk-UA", includeLevels = false, load} = {}) {
        locale = dictionaryLocale(locale);
        const result = {};
        const owned = [];
        const waiting = [];
        for (const item of senses) {
            const word = headword(item.word);
            const meaning = meaningKey(item.meaning);
            if (!validWord(word) || meaning.length > 160) continue;
            const entry = await lookup(word, meaning, locale);
            const text = getTranslation(entry, locale);
            const attach = (resolved) => {
                if (!resolved?.translation) return;
                const existing = item.existing?.find((other) => meaningKey(other.meaning) === meaning
                    || resolved.aliases?.includes(meaningKey(other.meaning)));
                result[item.senseId] = {...(includeLevels ? {word, ...vocabularyLevelMetadata(hasVocabularyLevelAssessment(resolved) ? resolved.level : undefined)} : {}),
                    translation: resolved.translation, ...(existing && {recordId: existing.recordId})};
            };
            if (text && (!includeLevels || hasVocabularyLevelAssessment(entry))) {
                attach({...entry, translation: text});
                continue;
            }
            const key = cacheDigest([word, meaning, locale, includeLevels]);
            if (!pending.has(key)) {
                let finish;
                const promise = new Promise((resolve) => {finish = resolve;});
                pending.set(key, promise);
                owned.push({item, word, meaning, key, finish, entry, translation: text});
            }
            waiting.push(pending.get(key).then(attach));
        }
        if (owned.length) {
            try {
                const requested = owned.map(({item, entry, translation: text}) => {
                    // Only server dictionary metadata can seed the shared bank, never client-supplied values.
                    const {translation: ignoredTranslation, level, levelSource, levelVersion, ...identity} = item;
                    return {...identity, existing: (item.existing || []).map((other) => ({...other, translation: ""})),
                        ...(text && {translation: text}), ...(hasVocabularyLevelAssessment(entry) && vocabularyLevelMetadata(entry.level))};
                });
                const generated = await load(requested);
                for (const own of owned) {
                    const raw = generated?.[own.item.senseId];
                    const data = typeof raw === "string" ? {translation: raw} : raw;
                    const existing = own.item.existing?.find((entry) => entry.recordId === data?.recordId);
                    const value = data && {word: own.word, meaning: own.meaning,
                        translation: own.translation || translation(data.translation),
                        ...(hasVocabularyLevelAssessment(own.entry) ? vocabularyLevelMetadata(own.entry.level)
                            : vocabularyLevelMetadata(data.level)),
                        aliases: existing ? [existing.meaning] : []};
                    if (value) await observe([value], locale);
                    own.finish(value);
                }
            } finally {
                for (const own of owned) {own.finish(null); pending.delete(own.key);}
            }
        }
        await Promise.all(waiting);
        return result;
    }
    return {entries, lookup, lookupCached, observe, forWords, resolve, translation: getTranslation};
}

export const vocabularyDictionary = createVocabularyDictionary();
