import {normalizeSentenceFormatting, normalizeTranslationSample} from "../../shared/sentenceFormatting.mjs";
import {cacheDigest, createPersistentValueCache} from "./persistentValueCache.js";
import {normalizeApprovedExampleEvidence} from "./approvedExampleEvidence.js";

export const EXERCISE_RECEIPT_VERSION = 1;
const hex = (value) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
function binding({exercise, source, locale, cacheVersion}) {
    if (!["grammar", "word"].includes(exercise?.focus) || !exercise.generationLevel || !String(source || "").trim()) return null;
    let language;
    try {language = Intl.getCanonicalLocales(locale || "uk-UA")[0];} catch {return null;}
    return {cacheVersion, locale: language, source: String(source).trim(), context: exercise.context || "",
        focus: exercise.focus, rule: exercise.rule || null, variantId: exercise.variantId || null,
        target: exercise.focus === "word" ? {word: exercise.target?.word?.toLowerCase(), meaning: exercise.target?.meaning} : null,
        generationLevel: exercise.generationLevel, sampleKey: exercise.sampleKey || null};
}
function matchesReceipt(receipt, bound, key) {
    if (!bound || !receipt?.binding || typeof receipt.binding !== "object" || !Array.isArray(receipt.sample?.en)
        || !receipt.sample.en.length || receipt.sample.en.some((text) => typeof text !== "string" || !text.trim())) return false;
    const canonical = value => ({...value, source: normalizeSentenceFormatting(value.source)});
    return cacheDigest(canonical(receipt.binding)) === cacheDigest(canonical(bound))
        // Verify the original stored proof, including for receipts issued before formatting repair.
        && cacheDigest([EXERCISE_RECEIPT_VERSION, receipt.binding, receipt.sample]) === key;
}
export function createExerciseReceiptCache({cache = createPersistentValueCache({
    namespace: `exercise_receipts_v${EXERCISE_RECEIPT_VERSION}`, permanent: true, archive: true,
})} = {}) {
    async function record(input) {
        const bound = binding(input), sample = input.sample;
        if (!bound || !Array.isArray(sample?.en) || !sample.en.length || sample.en.some((text) => typeof text !== "string" || !text.trim())) return null;
        const proof = {rules: [...(sample.rules || [])], text: bound.source, en: [...sample.en],
            hint: sample.hint || "", context: bound.context,
            ...(sample.variantId && {variantId: sample.variantId}),
            ...(sample.targetUses && {targetUses: sample.targetUses.map(({word, fragment}) => ({word, fragment}))})};
        const evidence = normalizeApprovedExampleEvidence(sample.exampleEvidence, sample.en);
        if (evidence) proof.exampleEvidence = evidence;
        const key = cacheDigest([EXERCISE_RECEIPT_VERSION, bound, proof]);
        await cache.getOrCreate(key, async () => ({binding: bound, sample: proof}), (value) => matchesReceipt(value, bound, key));
        return key;
    }
    async function verified(input) {
        if (!hex(input.exercise?.receiptKey)) return null;
        const bound = binding(input), receipt = await cache.get(input.exercise.receiptKey);
        if (!matchesReceipt(receipt, bound, input.exercise.receiptKey)) return null;
        return normalizeTranslationSample(structuredClone(receipt.sample));
    }
    return {record, verified};
}
export const exerciseReceiptCache = createExerciseReceiptCache();
