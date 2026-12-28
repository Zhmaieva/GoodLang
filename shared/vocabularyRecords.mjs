import {mergeVocabularyHistory} from "./vocabularyMastery.mjs";
import {isVocabularyArticle} from "./vocabularyWords.mjs";
import {getVocabularyLevelMetadata, hasVocabularyLevelAssessment, vocabularyLevelMetadata} from "./vocabularyLevels.mjs";
import {differentVocabularyUsageFamilies, sameVocabularyUsageFamily, vocabularyUsageFamily} from "./vocabularyUsage.mjs";

export const vocabularyRecordKey = (record) => record.senseId || String(record.word ?? "").trim().toLowerCase();
const normalized = (value) => String(value ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const number = (value) => Math.max(0, Number(value) || 0);
const aliases = (record) => [...new Set([vocabularyRecordKey(record), ...(record.identityAliases || [])])].sort();
const meanings = (record) => new Set([record.definition, record.meaning, ...Object.values(record.translations || {})]
    .map(normalized).filter((value) => value && value !== normalized(record.word)));

export function legacyVocabularyTargetCorrection(record = {}) {
    // Repair only the known corrupt sense, never ordinary sleep or arbitrary synonyms.
    if (normalized(record?.word) !== "sleep" || ![
        "oversleep", "oversleep sleep longer than intended", "sleep longer than intended",
    ].includes(normalized(record.definition || record.meaning))) return null;
    return {id: "oversleep:sleep longer than intended", word: "oversleep", meaning: "sleep longer than intended",
        translations: {uk: "проспати", "uk-UA": "проспати", ru: "проспать", "ru-RU": "проспать"}};
}

function repairLegacyVocabularyRecord(record) {
    const target = legacyVocabularyTargetCorrection(record);
    return target ? {...correctVocabularyRecord(record, target), translations: target.translations} : record;
}

function correctionSources(record) {
    return (Array.isArray(record.targetCorrections) ? record.targetCorrections : [])
        .filter((source) => source && typeof source.word === "string" && typeof source.definition === "string")
        .map((source) => ({word: source.word, senseId: String(source.senseId || source.word), definition: source.definition}));
}

function correctsRecord(corrected, original) {
    return correctionSources(corrected).some((source) => normalized(source.word) === normalized(original.word)
        && aliases(original).includes(source.senseId) && meanings(original).has(normalized(source.definition)));
}

export function correctVocabularyRecord(record, target, {locale = "uk-UA"} = {}) {
    const word = String(target?.word ?? "").trim().toLowerCase();
    const definition = String(target?.meaning ?? "").trim();
    if (!/^[a-z]+(?:[ '-][a-z]+)*$/.test(word) || word.length > 60 || isVocabularyArticle(word)
        || !definition || definition.length > 160 || normalized(word) === normalized(record.word)) return null;
    const source = {word: record.word, senseId: vocabularyRecordKey(record), definition: record.definition || record.meaning || ""};
    const senseId = typeof target.id === "string" && target.id ? target.id : `${word}:${definition}`;
    const history = mergeVocabularyHistory(record.usageHistory);
    return {...record, word, senseId, definition, meaning: definition,
        translations: target.translation ? {[locale]: target.translation} : {},
        ...(Object.hasOwn(target, "levelVersion") ? getVocabularyLevelMetadata(target) : vocabularyLevelMetadata(target.level)),
        targetCorrections: [...correctionSources(record), source],
        identityAliases: [...new Set([...aliases(record), `${source.word}:${source.definition}`, senseId])].sort(),
        baselineCounts: baselineCounts(record, history), usageHistory: history, _synced: false};
}

export function findVocabularyRecord(records, probe) {
    const word = normalized(probe.word);
    const candidates = records.filter((record) => normalized(record.word) === word && !differentVocabularyUsageFamilies(record, probe));
    if (probe.senseId) {
        const exact = candidates.find((record) => aliases(record).includes(probe.senseId));
        if (exact) return exact;
    }
    const values = meanings(probe);
    const matching = candidates.filter((record) => [...meanings(record)].some((value) => values.has(value)));
    if (matching.length === 1) return matching[0];
    const related = candidates.filter((record) => sameVocabularyUsageFamily(record, probe));
    return related.length === 1 ? related[0] : null;
}

function baselineCounts(record, history) {
    if (Array.isArray(record.baselineCounts)) return record.baselineCounts;
    return [{key: vocabularyRecordKey(record),
        attempts: Math.max(0, number(record.attempts) - history.filter((entry) => typeof entry.correct === "boolean").length),
        correctCount: Math.max(0, number(record.correctCount) - history.filter((entry) => entry.correct === true).length),
        mistakeCount: Math.max(0, number(record.mistakeCount ?? record.previousMistakes) - history.filter((entry) => entry.correct === false).length),
    }];
}

function mergeRecords(records) {
    // Prefer a stable, explicit sense ID; the bare word remains an alias for its old statistics.
    const ordered = [...records].sort((a, b) => correctionSources(b).length - correctionSources(a).length
        || Number(Boolean(b.senseId)) - Number(Boolean(a.senseId))
        || vocabularyRecordKey(a).localeCompare(vocabularyRecordKey(b))
        || (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0));
    const base = ordered[0];
    const assessed = ordered.filter((record) => normalized(record.word) === normalized(base.word)
        && hasVocabularyLevelAssessment(record)).sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0))[0];
    const history = mergeVocabularyHistory(...ordered.map((record) => record.usageHistory));
    const baselines = new Map();
    for (const record of ordered) {
        for (const counts of baselineCounts(record, mergeVocabularyHistory(record.usageHistory))) {
            const previous = baselines.get(counts.key) || {};
            baselines.set(counts.key, {key: counts.key,
                attempts: Math.max(number(previous.attempts), number(counts.attempts)),
                correctCount: Math.max(number(previous.correctCount), number(counts.correctCount)),
                mistakeCount: Math.max(number(previous.mistakeCount), number(counts.mistakeCount)),
            });
        }
    }
    const baseline = [...baselines.values()].sort((a, b) => a.key.localeCompare(b.key));
    const count = (key, predicate) => baseline.reduce((sum, entry) => sum + entry[key], 0) + history.filter(predicate).length;
    const latest = (key) => ordered.map((record) => record[key]).filter((value) => Number.isFinite(new Date(value).getTime()))
        .sort((a, b) => new Date(b) - new Date(a))[0];
    return {
        ...Object.assign({}, ...ordered.slice().reverse()),
        word: String(base.word).trim().toLowerCase(), senseId: base.senseId || null,
        ...getVocabularyLevelMetadata({...base, ...assessed, word: base.word}),
        definition: base.definition || base.meaning || "",
        translations: Object.assign({}, ...ordered.slice().reverse()
            .filter((record) => normalized(record.word) === normalized(base.word)).map((record) => record.translations)),
        targetCorrections: [...new Map(ordered.flatMap(correctionSources).map((source) => [JSON.stringify(source), source])).values()],
        identityAliases: [...new Set(ordered.flatMap(aliases))].sort(), baselineCounts: baseline,
        usageHistory: history,
        attempts: count("attempts", (entry) => typeof entry.correct === "boolean"),
        correctCount: count("correctCount", (entry) => entry.correct === true),
        mistakeCount: count("mistakeCount", (entry) => entry.correct === false),
        lastPracticeAt: [latest("lastPracticeAt"), history.at(-1)?.occurredAt]
            .filter(Boolean).sort((a, b) => new Date(b) - new Date(a))[0],
        updatedAt: latest("updatedAt"),
        _synced: ordered.some((record) => record._synced === false) ? false : base._synced,
    };
}

export function mergeVocabularyRecords(records = []) {
    const groups = [];
    // Resolve explicit senses before assigning old records that have no sense identifier.
    const ordered = records.filter((record) => record?.word).map(repairLegacyVocabularyRecord)
        .sort((a, b) => correctionSources(b).length - correctionSources(a).length
        || Number(Boolean(b.senseId)) - Number(Boolean(a.senseId)));
    for (const record of ordered) {
        const sameWord = groups.filter((group) => normalized(group.word) === normalized(record.word));
        const recordAliases = new Set(aliases(record));
        const exact = sameWord.find((group) => !differentVocabularyUsageFamilies(group, record)
            && aliases(group).some((key) => recordAliases.has(key)));
        const matching = groups.find((group) => correctsRecord(group, record) || correctsRecord(record, group))
            || exact || findVocabularyRecord(sameWord, record);
        if (matching) groups[groups.indexOf(matching)] = mergeRecords([matching, record]);
        else groups.push(mergeRecords([record]));
    }
    // Distinct legacy senses can still share a bare-word key; keep both when saved back to a map.
    const seen = new Set();
    const duplicateKeys = new Set();
    for (const group of groups) {
        const key = vocabularyRecordKey(group);
        if (seen.has(key)) duplicateKeys.add(key);
        seen.add(key);
    }
    return groups.map((group) => {
        const family = vocabularyUsageFamily(group);
        return family && duplicateKeys.has(vocabularyRecordKey(group)) ? {...group, senseId: family,
            identityAliases: [...new Set([...aliases(group), family])].sort()} : group;
    });
}
