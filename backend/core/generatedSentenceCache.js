import {createHash} from "node:crypto";
import {GrammarRule} from "./rules.js";
import {getGrammarVariant} from "../../shared/grammarVariants.mjs";
import {isVocabularyExcluded} from "../../shared/vocabularyWords.mjs";
import {legacyVocabularyTargetCorrection} from "../../shared/vocabularyRecords.mjs";
import {isCompatibleVocabularyUse} from "../../shared/vocabularyUsage.mjs";
import {createTranslationSamplesRepository} from "../database/repositories/translationSamplesRepository.js";
import {normalizeApprovedExampleEvidence} from "./approvedExampleEvidence.js";

// Bump when generation instructions, quality checks or the target schema change.
export const SENTENCE_CACHE_VERSION = 2;
const RULES = new Set(Object.values(GrammarRule));
const TTL = 90 * 86400000;
const POOL_SIZE = 12;
const MAX_KEYS = 2000;
const hash = (value) => createHash("sha256").update(value).digest("hex");
const normalize = (value) => String(value ?? "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const clean = (value) => String(value ?? "").normalize("NFKC").trim().replace(/\s+/g, " ");
const containsFragment = (text, fragment) => {
    if (typeof fragment !== "string" || !fragment.trim()) return false;
    const source = clean(text).toLowerCase();
    const quote = clean(fragment).toLowerCase();
    const index = source.indexOf(quote);
    return index >= 0 && !/[a-z]/i.test(source[index - 1] || "") && !/[a-z]/i.test(source[index + quote.length] || "");
};

function identity(options) {
    const practice = options.practice;
    const focus = practice?.focus === "word" ? "word" : "grammar";
    let locale = clean(options.targetLocale);
    if (!locale || locale.toLowerCase() === "null") locale = "uk-UA";
    try {locale = Intl.getCanonicalLocales(locale)[0];} catch {return null;}
    const rules = [...new Set((Array.isArray(options.targetRules) ? options.targetRules : []).filter((rule) => RULES.has(rule)))];
    const variantId = practice?.variantId || null;
    const target = focus === "word" ? practice.target : null;
    if (focus === "grammar" && (!rules.length || (variantId && !getGrammarVariant(rules[0], variantId)))) return null;
    if (focus === "word" && (typeof target?.word !== "string" || !target.word.trim()
        || typeof target.meaning !== "string" || !target.meaning.trim() || isVocabularyExcluded(target)
        || legacyVocabularyTargetCorrection(target))) return null;
    return {focus, rules, variantId, target, key: hash(JSON.stringify([
        SENTENCE_CACHE_VERSION, "translation", locale, options.level || "", Boolean(practice), focus,
        focus === "grammar" ? [rules, variantId] : [clean(target.word).toLowerCase(), clean(target.meaning)],
    ]))};
}

export const buildSentenceCacheKey = (options) => identity(options)?.key ?? null;

function shareableSample(sample, target) {
    // A repaired dictionary target belongs to the requesting user's record, not the shared pool.
    if (!sample || sample.target || typeof sample.text !== "string" || !sample.text.trim() || sample.text.length > 300
        || !Array.isArray(sample.en) || !sample.en.length || sample.en.length > 2
        || sample.en.some((text) => typeof text !== "string" || !text.trim() || text.length > 600)
        || !Array.isArray(sample.rules)
        || (target.focus === "grammar" ? sample.rules.length !== 1 || sample.rules[0] !== target.rules[0]
            || (sample.variantId || null) !== target.variantId : sample.rules.length !== 0)) return null;
    const result = {rules: [...sample.rules], text: sample.text, en: [...sample.en],
        hint: typeof sample.hint === "string" ? sample.hint.slice(0, 600) : ""};
    if (typeof sample.context === "string") result.context = sample.context.slice(0, 160);
    const exampleEvidence = normalizeApprovedExampleEvidence(sample.exampleEvidence, sample.en);
    if (exampleEvidence) result.exampleEvidence = exampleEvidence;
    if (target.variantId) result.variantId = target.variantId;
    if (target.focus === "word") {
        if (!Array.isArray(sample.targetUses) || sample.targetUses.length !== sample.en.length
            || sample.targetUses.some((use, index) => typeof use?.word !== "string" || use.word.toLowerCase() !== target.target.word.toLowerCase()
                || !containsFragment(sample.en[index], use.fragment)
                || !isCompatibleVocabularyUse(target.target, use.fragment))) return null;
        result.targetUses = sample.targetUses.map(({word, fragment}) => ({word, fragment}));
    }
    // Never share exercise IDs, learning history, reasons, learner answers or feedback.
    return result;
}

export function createGeneratedSentenceCache({repository = createTranslationSamplesRepository(), now = Date.now,
    random = Math.random, ttl = TTL, poolSize = POOL_SIZE, maxKeys = MAX_KEYS} = {}) {
    const pools = new Map();
    const pending = new Map();

    function remember(key, records, target) {
        const byId = new Map();
        for (const entry of [...(pools.get(key) || []), ...records]) {
            if (entry?.key !== key || !Number.isFinite(entry.createdAt) || !(entry.expiresAt > now())) continue;
            const sample = shareableSample(entry.sample, target);
            if (sample) byId.set(normalize(sample.text), {...entry, sample});
        }
        const pool = [...byId.values()].sort((a, b) => b.createdAt - a.createdAt).slice(0, poolSize);
        pools.delete(key);
        pools.set(key, pool);
        while (pools.size > maxKeys) pools.delete(pools.keys().next().value);
        return pool;
    }

    async function get(options, generate) {
        const target = identity(options);
        if (!target) return generate();
        const {key} = target;
        const excluded = new Set([options.avoidSentence, ...(options.practice?.recentSentences || []),
            ...(options.practice?.seenSentences || [])].map(normalize).filter(Boolean));
        const choose = () => {
            const eligible = (pools.get(key) || []).filter((entry) => entry.expiresAt > now() && !excluded.has(normalize(entry.sample.text)));
            return eligible.length ? structuredClone(eligible[Math.floor(random() * eligible.length)].sample) : null;
        };
        for (;;) {
            const cached = choose();
            if (cached) return cached;
            if (pending.has(key)) {
                await pending.get(key);
                // Concurrent users can have different exclusions; recheck for this request.
                continue;
            }
            const promise = (async () => {
                let saved = [];
                try {saved = await repository.read(key);} catch { /* Cache outages must not prevent practice. */ }
                remember(key, saved, target);
                const stored = choose();
                if (stored) return stored;
                // This callback returns only after generation AND the existing AI quality check.
                const sample = await generate();
                if (excluded.has(normalize(sample?.text))) {
                    throw Object.assign(new Error("The exercise repeats a previously seen sentence."), {code: "AI_PRACTICE_PAIR"});
                }
                const safe = shareableSample(sample, target);
                if (safe) {
                    const createdAt = now();
                    const entry = {id: hash(`${key}:${normalize(safe.text)}`), key, createdAt, expiresAt: createdAt + ttl, sample: safe};
                    remember(key, [entry], target);
                    try {await repository.save(entry);} catch { /* The in-memory pool remains available. */ }
                }
                return structuredClone(sample);
            })();
            pending.set(key, promise);
            try {return await promise;} finally {if (pending.get(key) === promise) pending.delete(key);}
        }
    }

    async function verified({exercise, source, locale}) {
        if (!exercise?.sampleKey || !exercise.generationLevel) return null;
        const target = identity({targetRules: exercise.focus === "word" ? [] : [exercise.rule],
            targetLocale: locale, level: exercise.generationLevel, practice: exercise});
        if (!target || target.key !== exercise.sampleKey) return null;
        let entries = pools.get(target.key) || [];
        if (!entries.some((entry) => entry.sample.text.trim() === String(source).trim())) {
            try {entries = remember(target.key, await repository.read(target.key), target);} catch {return null;}
        }
        const entry = entries.find((entry) => entry.expiresAt > now() && entry.sample.text.trim() === String(source).trim()
            && (entry.sample.context || "") === (exercise.context || ""));
        return entry ? structuredClone(entry.sample) : null;
    }
    return {get, verified};
}

const sharedCache = createGeneratedSentenceCache();
export const getCachedTranslationSample = (options, generate) => sharedCache.get(options, generate);
export const getVerifiedTranslationSample = (input) => sharedCache.verified(input);
