import {getVocabularyMastery, mergeVocabularyHistory} from "../../../../shared/vocabularyMastery.mjs";
import {isVocabularyArticle, isVocabularyExcluded} from "../../../../shared/vocabularyWords.mjs";
import {correctVocabularyRecord, findVocabularyRecord, mergeVocabularyRecords, vocabularyRecordKey} from "../../../../shared/vocabularyRecords.mjs";
import {getVocabularyLevelMetadata, hasVocabularyLevelAssessment, vocabularyLevelMetadata} from "../../../../shared/vocabularyLevels.mjs";
import {containsVocabularyWord} from "../../../../shared/vocabularyUsage.mjs";

const STORAGE_KEY = "goodlang_vocabulary_local";
const STORAGE_VERSION_KEY = "goodlang_vocabulary_local_version";
const STORAGE_VERSION = "8";
const ONE_MONTH_MS = 30 * 24 * 60 * 60 * 1000;
const LOCAL_STOP_WORDS = new Set([
    "a",
    "an",
    "and",
    "are",
    "as",
    "at",
    "be",
    "been",
    "being",
    "but",
    "by",
    "can",
    "could",
    "did",
    "do",
    "does",
    "for",
    "from",
    "had",
    "has",
    "have",
    "he",
    "her",
    "him",
    "his",
    "i",
    "if",
    "in",
    "is",
    "it",
    "its",
    "may",
    "might",
    "more",
    "must",
    "my",
    "not",
    "now",
    "of",
    "on",
    "or",
    "our",
    "she",
    "should",
    "so",
    "than",
    "that",
    "the",
    "their",
    "them",
    "there",
    "they",
    "this",
    "to",
    "was",
    "we",
    "were",
    "will",
    "with",
    "would",
    "you",
    "your",
]);

function canUseStorage() {
    return typeof window !== "undefined" && !!window.localStorage;
}

function normalizeWord(value) {
    return String(value ?? "")
        .trim()
        .toLowerCase()
        .replace(/[“”]/g, "\"")
        .replace(/[’‘]/g, "'")
        .replace(/^[^a-z]+|[^a-z]+$/gi, "");
}

function createVocabularyEventId() {
    return globalThis.crypto?.randomUUID?.()
        || `vocabulary-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

function readMap() {
    if (!canUseStorage()) return {};

    try {
        if (window.localStorage.getItem(STORAGE_VERSION_KEY) !== STORAGE_VERSION) {
            window.localStorage.removeItem(STORAGE_KEY);
            window.localStorage.setItem(STORAGE_VERSION_KEY, STORAGE_VERSION);
            return {};
        }

        const raw = window.localStorage.getItem(STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
        const merged = Object.fromEntries(mergeVocabularyRecords(Object.values(parsed)).map((record) => [vocabularyRecordKey(record), record]));
        if (JSON.stringify(merged) !== JSON.stringify(parsed)) {
            for (const [key, record] of Object.entries(merged)) {
                if (JSON.stringify(record) !== JSON.stringify(parsed[key])) record._synced = false;
            }
            writeMap(merged);
        }
        return merged;
    } catch {
        return {};
    }
}

function writeMap(value) {
    if (!canUseStorage()) return;

    try {
        window.localStorage.setItem(STORAGE_VERSION_KEY, STORAGE_VERSION);
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
    } catch {
        // Local vocabulary is a fallback cache, so storage failures should not block practice.
    }
}

function getLastMistakeLabel(value) {
    if (!value) return "Ages ago";

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "Ages ago";

    const elapsedDays = Math.floor((Date.now() - date.getTime()) / 86400000);
    if (elapsedDays <= 0) return "Today";
    if (elapsedDays === 1) return "Yesterday";
    if (elapsedDays <= 7) return "Last week";
    return "Ages ago";
}

function toVocabularyItem(record, locale = record.displayLocale) {
    const word = normalizeWord(record.word);
    const displayLocale = locale || record.displayLocale || "uk-UA";
    const mastery = getVocabularyMastery(record);
    const status = mastery.status;
    const attempts = Math.max(0, Number(record.attempts) || 0);
    const correctCount = Math.max(0, Number(record.correctCount) || 0);
    const usageHistory = mergeVocabularyHistory(record.usageHistory);
    const lastPracticeAt = usageHistory.at(-1)?.occurredAt
        || record.lastPracticeAt
        || record.updatedAt
        || record.createdAt
        || null;

    return {
        id: `local-${record.senseId ?? word}`,
        senseId: record.senseId || null,
        definition: record.definition || record.meaning || "",
        identityAliases: record.identityAliases,
        targetCorrections: record.targetCorrections,
        baselineCounts: record.baselineCounts,
        word,
        meaning: record.translations?.[displayLocale]
            || record.translations?.[String(displayLocale).split("-")[0]]
            || record.translations?.uk || record.meaning || "",
        translations: record.translations || {},
        ...getVocabularyLevelMetadata(record),
        status,
        displayStatus: status,
        mastery,
        usageHistory,
        attempts,
        correctCount,
        previousMistakes: Number(record.mistakeCount) || 0,
        correctStreak: Number(record.correctStreak) || 0,
        lastPracticeAt,
        lastMistake: getLastMistakeLabel(usageHistory.findLast((entry) => entry.correct === false)?.occurredAt ?? record.lastMistakeAt),
        lastMistakeAt: usageHistory.findLast((entry) => entry.correct === false)?.occurredAt ?? record.lastMistakeAt ?? null,
        example: record.example || "",
        source: "local",
        updatedAt: record.updatedAt,
    };
}

export function getLocalVocabularyWords(locale = null) {
    return Object.values(readMap())
        .filter((record) => !isVocabularyExcluded(record))
        .map((record) => toVocabularyItem(record, locale || record.displayLocale))
        .filter((item) => item.word && item.displayStatus);
}

export function correctLocalVocabularyTarget(original, target, {locale = "uk-UA", now = Date.now()} = {}) {
    const records = Object.values(readMap());
    const previous = findVocabularyRecord(records, {word: original.word, senseId: original.id, definition: original.meaning});
    if (!previous) return getLocalVocabularyWords(locale).find((item) => item.word === target.word
        && item.identityAliases?.includes(original.id)) ?? null;
    const corrected = correctVocabularyRecord(previous, target, {locale});
    if (!corrected) return null;
    corrected.lastPracticeAt = previous.lastPracticeAt || previous.usageHistory?.at(-1)?.occurredAt
        || previous.updatedAt || previous.createdAt;
    corrected.updatedAt = new Date(now).toISOString();
    corrected.displayLocale = locale;
    const merged = mergeVocabularyRecords([...records.filter((item) => item !== previous), corrected]);
    writeMap(Object.fromEntries(merged.map((item) => [vocabularyRecordKey(item), item])));
    return getLocalVocabularyWords(locale).find((item) => item.word === corrected.word
        && item.identityAliases?.includes(vocabularyRecordKey(previous))) ?? null;
}

export function buildLocalVocabularySummary(words = []) {
    const safeWords = Array.isArray(words) ? words.filter((word) => !isVocabularyExcluded(word)) : [];
    const count = (status) => safeWords.filter((word) => (word.displayStatus || word.status) === status).length;
    const records = Object.values(readMap()).filter((record) => !isVocabularyExcluded(record));
    const cutoff = Date.now() - ONE_MONTH_MS;
    const bands = [
        { value: "Advanced", label: "B2+", levels: new Set(["B2", "C1", "C2"]) },
        { value: "Intermediate", label: "A2–B1", levels: new Set(["A2", "B1"]) },
        { value: "Beginner", label: "A1", levels: new Set(["A1"]) },
    ];

    const scoredBands = bands.map((band) => {
        let weightedAttempts = 0;
        let weightedCorrect = 0;
        for (const record of records) {
            const recordLevel = String(record?.level ?? "").toUpperCase();
            if (!band.levels.has(recordLevel)) continue;
            const history = (Array.isArray(record.usageHistory) ? record.usageHistory : [])
                .filter((attempt) => typeof attempt.correct === "boolean");
            if (history.length) {
                const trackedCorrect = history.filter((attempt) => attempt?.correct === true).length;
                const untrackedAttempts = Math.max(0, (Number(record?.attempts) || 0) - history.length);
                const untrackedCorrect = Math.max(0, Math.min(
                    untrackedAttempts,
                    (Number(record?.correctCount) || 0) - trackedCorrect,
                ));
                if (untrackedAttempts > 0) {
                    const baselineTime = new Date(record?.createdAt || record?.updatedAt).getTime();
                    const baselineWeight = Number.isFinite(baselineTime) && baselineTime < cutoff ? 0.5 : 1;
                    weightedAttempts += untrackedAttempts * baselineWeight;
                    weightedCorrect += untrackedCorrect * baselineWeight;
                }
                for (const attempt of history) {
                    const occurredAt = new Date(attempt?.occurredAt).getTime();
                    const weight = Number.isFinite(occurredAt) && occurredAt < cutoff ? 0.5 : 1;
                    weightedAttempts += weight;
                    if (attempt?.correct === true) weightedCorrect += weight;
                }
            } else {
                const attempts = Math.max(0, Number(record?.attempts) || 0);
                const correct = Math.max(0, Math.min(attempts, Number(record?.correctCount) || 0));
                const recordTime = new Date(record?.updatedAt || record?.createdAt).getTime();
                const weight = Number.isFinite(recordTime) && recordTime < cutoff ? 0.5 : 1;
                weightedAttempts += attempts * weight;
                weightedCorrect += correct * weight;
            }
        }
        const accuracy = weightedAttempts > 0 ? weightedCorrect / weightedAttempts : null;
        return { ...band, accuracy };
    });
    const earnedLevel = scoredBands.find((band) => band.accuracy !== null && band.accuracy >= 0.75);
    const beginnerBand = scoredBands.find((band) => band.value === "Beginner");
    const vocabularyLevel = earnedLevel
        ? {
            value: earnedLevel.value,
            note: `${earnedLevel.label} · ${Math.round(earnedLevel.accuracy * 100)}% weighted accuracy`,
            progress: Math.round(earnedLevel.accuracy * 100),
        }
        : {
            value: "Beginner",
            note: beginnerBand?.accuracy != null
                ? `A1 · ${Math.round(beginnerBand.accuracy * 100)}% weighted accuracy`
                : "Not enough data yet",
            progress: beginnerBand?.accuracy != null
                ? Math.round(beginnerBand.accuracy * 100)
                : 0,
        };

    return {
        vocabularyLevel,
        learnedWords: { value: count("learned"), note: "Stable in recent tasks" },
        needsPractice: { value: count("needsPractice"), note: "Should return in the queue" },
        recovered: { value: count("recovered"), note: "Was weak, now correct" },
    };
}

export function saveLocalVocabularyEvaluation({ words = [], translations = {}, locale = "uk",
    exerciseId = null, sentence = "", assisted = false, targeted = false, now = Date.now(),
} = {}) {
    const current = readMap();
    const timestamp = new Date(now).toISOString();
    for (const evaluation of Array.isArray(words) ? words : []) {
        if (evaluation?.isRealEnglishWord !== true) continue;
        const word = normalizeWord(evaluation?.word);
        if (!word || isVocabularyExcluded(evaluation)) continue;
        const requestedSense = typeof evaluation.senseId === "string" ? evaluation.senseId : null;
        const translation = evaluation.translation || (typeof translations[word] === "string"
            ? translations[word] : translations[word]?.[locale]);
        const definition = evaluation.definition || evaluation.meaning || "";
        const matched = (evaluation.recordId && findVocabularyRecord(Object.values(current), {word, senseId: evaluation.recordId, definition}))
            || findVocabularyRecord(Object.values(current), {
            word, senseId: requestedSense, definition,
            translations: translation ? {[locale]: translation} : {},
        }) || (!requestedSense && !definition && !translation ? current[word] : null);
        const senseId = matched?.senseId || requestedSense
            || (!matched && Object.values(current).some((item) => item.word === word) && definition ? `${word}:${definition}` : null);
        const key = senseId || (matched ? vocabularyRecordKey(matched) : word);
        const existing = matched ?? current[key] ?? {
            word, attempts: 0, correctCount: 0, mistakeCount: 0, correctStreak: 0,
            translations: {}, createdAt: timestamp,
            ...(senseId && { senseId, meaning: evaluation.meaning }),
        };
        const outcome = evaluation.outcome || (evaluation.correct === true ? "correct" : "incorrect");
        const previousHistory = mergeVocabularyHistory(existing.usageHistory);
        const assessed = Object.hasOwn(evaluation, "levelVersion")
            ? getVocabularyLevelMetadata(evaluation) : vocabularyLevelMetadata(evaluation.level);
        const levelMetadata = hasVocabularyLevelAssessment(existing) && existing.level !== null
            ? getVocabularyLevelMetadata(existing) : hasVocabularyLevelAssessment(assessed) ? assessed : getVocabularyLevelMetadata(existing);
        if (exerciseId && previousHistory.some((entry) => entry.id === exerciseId && entry.outcome !== "uncertain")) {
            if (JSON.stringify(getVocabularyLevelMetadata(existing)) !== JSON.stringify(levelMetadata)) {
                Object.assign(existing, levelMetadata, {updatedAt: timestamp, _synced: false});
                current[vocabularyRecordKey(existing)] = existing;
            }
            continue;
        }
        const previousKey = vocabularyRecordKey(existing);
        existing.senseId = senseId;
        // A new example can narrow the wording without changing the saved word's meaning family.
        existing.definition = matched?.definition && /[a-z]/i.test(matched.definition)
            ? matched.definition : definition || existing.definition || existing.meaning || "";
        existing.meaning = existing.meaning || evaluation.meaning || "";
        existing.identityAliases = [...new Set([...(existing.identityAliases || []), previousKey, key,
            ...(requestedSense ? [requestedSense] : [])])].sort();
        const evidence = !assisted && ["correct", "incorrect"].includes(outcome);
        const correct = outcome === "correct";
        if (evidence) {
            existing.attempts = (Number(existing.attempts) || 0) + 1;
            existing.correctCount = (Number(existing.correctCount) || 0) + Number(correct);
            existing.mistakeCount = (Number(existing.mistakeCount) || 0) + Number(!correct);
            existing.correctStreak = correct ? (Number(existing.correctStreak) || 0) + 1 : 0;
        }
        Object.assign(existing, levelMetadata);
        existing.usageHistory = mergeVocabularyHistory(previousHistory, [{
            id: exerciseId || createVocabularyEventId(), outcome, assisted, targeted, sentence, occurredAt: timestamp,
        }]);
        existing.lastPracticeAt = timestamp;
        existing.updatedAt = timestamp;
        existing._synced = false;
        existing.displayLocale = String(locale || "uk-UA");
        existing.translations = { ...existing.translations, ...(translation ? { [existing.displayLocale]: translation } : {}) };
        if (evidence && !correct) existing.lastMistakeAt = timestamp;
        current[key] = existing;
        if (matched && previousKey !== key) delete current[previousKey];
    }
    writeMap(current);
    return getLocalVocabularyWords();
}

export function recordVocabularyPracticeOutcome(task, outcome, {
    assisted = false, now = Date.now(), targeted = true, locale = "uk-UA", translation = "", recordId, level,
} = {}) {
    const previous = findVocabularyRecord(Object.values(readMap()), {
        word: task.target.word, senseId: task.target.id, definition: task.target.meaning,
    });
    const duplicate = previous?.usageHistory?.some((entry) => entry.id === task.id && entry.outcome !== "uncertain");
    const lexicalLevel = level !== undefined ? level : hasVocabularyLevelAssessment(previous) ? previous.level
        : hasVocabularyLevelAssessment(task.target) ? task.target.level : undefined;
    saveLocalVocabularyEvaluation({
        words: [{word: task.target.word, senseId: task.target.id, meaning: task.target.meaning,
            level: lexicalLevel, isRealEnglishWord: true, outcome, translation, recordId}],
        exerciseId: task.id, sentence: task.sentence, assisted, targeted, locale, now,
    });
    if (duplicate) return null;
    return findVocabularyRecord(getLocalVocabularyWords(locale), {
        word: task.target.word, senseId: task.target.id, definition: task.target.meaning,
    });
}

export function recordObservedVocabulary(task, words, {locale = "uk-UA", now = Date.now(), assisted = false} = {}) {
    saveLocalVocabularyEvaluation({
        words: words.map((item) => ({...item, isRealEnglishWord: true, correct: true})),
        exerciseId: task.id, sentence: task.sentence, locale, now, assisted, targeted: true,
    });
}

export function buildVocabularyContext(answer, source, targetWord, locale) {
    return getLocalVocabularyWords(locale).filter((item) => {
        const word = item.word.toLowerCase();
        return word === targetWord || containsVocabularyWord(answer, word) || (typeof item.meaning === "string" && item.meaning
                && String(source).toLowerCase().includes(item.meaning.toLowerCase()));
    }).sort((a, b) => Number(b.word === targetWord) - Number(a.word === targetWord))
        .slice(0, 24).map((item) => ({recordId: item.senseId || item.word, word: item.word,
        meaning: item.definition || item.meaning, translation: item.meaning}));
}

export function saveVocabularySenseTranslations(translations, locale, {now = Date.now()} = {}) {
    const current = readMap();
    for (const [senseId, value] of Object.entries(translations || {})) {
        const translation = typeof value === "string" ? value : value?.translation;
        const record = Object.values(current).find((item) => vocabularyRecordKey(item) === senseId || item.identityAliases?.includes(senseId));
        if (!record || typeof translation !== "string" || !translation.trim()) continue;
        if (value?.word && normalizeWord(value.word) !== normalizeWord(record.word)) continue;
        record.lastPracticeAt ||= record.usageHistory?.at(-1)?.occurredAt || record.updatedAt || record.createdAt || null;
        record.translations = {...record.translations, [locale]: translation.trim()};
        if (hasVocabularyLevelAssessment(value) && (!hasVocabularyLevelAssessment(record) || record.level === null)) {
            Object.assign(record, getVocabularyLevelMetadata(value));
        }
        if (value?.recordId && Object.values(current).some((item) => item.word === record.word
            && (vocabularyRecordKey(item) === value.recordId || item.identityAliases?.includes(value.recordId)))) {
            record.identityAliases = [...new Set([...(record.identityAliases || []), value.recordId])].sort();
        }
        record._synced = false;
        record.updatedAt = new Date(now).toISOString();
    }
    writeMap(current);
    return getLocalVocabularyWords(locale);
}

export function saveLocalVocabularyTranslations(translations = {}, locale = null) {
    const current = readMap();
    for (const [rawWord, values] of Object.entries(translations || {})) {
        const word = normalizeWord(rawWord);
        if (!word || isVocabularyArticle(word) || !current[word]) continue;
        current[word].translations = {
            ...(current[word].translations || {}),
            ...(values && typeof values === "object" ? values : {}),
        };
        if (locale) current[word].displayLocale = locale;
        current[word]._synced = false;
    }
    writeMap(current);
    return getLocalVocabularyWords();
}

export function saveLocalVocabularyCandidates(candidates = []) {
    if (!Array.isArray(candidates) || candidates.length === 0) return getLocalVocabularyWords();

    const now = new Date().toISOString();
    const current = readMap();

    for (const candidate of candidates) {
        const word = normalizeWord(candidate?.word);
        if (!word || LOCAL_STOP_WORDS.has(word) || isVocabularyExcluded(candidate)) continue;

        const existing = current[word] ?? {
            word,
            attempts: 0,
            correctCount: 0,
            mistakeCount: 0,
            correctStreak: 0,
            createdAt: now,
        };
        const isCorrect = candidate?.isCorrect === true || Number(candidate?.score) >= 100;
        const meaning = candidate?.meaning || "";

        existing.word = word;
        existing.meaning = meaning || existing.meaning || "";
        Object.assign(existing, getVocabularyLevelMetadata(existing));
        existing.example = candidate?.example || existing.example || "";
        existing.attempts = (Number(existing.attempts) || 0) + 1;
        existing.lastPracticeAt = candidate?.occurredAt || now;
        existing.updatedAt = now;
        existing._synced = false;
        existing.usageHistory = mergeVocabularyHistory(existing.usageHistory, [{
            id: candidate.id || createVocabularyEventId(), occurredAt: existing.lastPracticeAt,
            outcome: isCorrect ? "correct" : "incorrect", sentence: candidate.example || "",
            targeted: false, assisted: candidate.assisted === true,
        }]);

        if (isCorrect) {
            existing.correctCount = (Number(existing.correctCount) || 0) + 1;
            existing.correctStreak = (Number(existing.correctStreak) || 0) + 1;
        } else {
            existing.mistakeCount = (Number(existing.mistakeCount) || 0) + 1;
            existing.correctStreak = 0;
            existing.lastMistakeAt = candidate?.occurredAt || now;
        }

        current[word] = existing;
    }

    writeMap(current);
    return getLocalVocabularyWords();
}

export function mergeVocabularyWords(remoteWords = [], locale = "uk-UA") {
    const remote = (Array.isArray(remoteWords) ? remoteWords : []).filter((word) => word?.word && !isVocabularyExcluded(word));
    const records = mergeVocabularyRecords([...Object.values(readMap()), ...remote]);
    const current = Object.fromEntries(records.map((record) => [vocabularyRecordKey(record), {...record, displayLocale: locale}]));
    writeMap(current);
    return getLocalVocabularyWords(locale);
}

export function getLocalVocabularyRecords() {
    return Object.values(readMap()).filter((record) => record?.word && !isVocabularyExcluded(record));
}

export function markLocalVocabularySynced(sentRecords = getLocalVocabularyRecords()) {
    const current = readMap();
    for (const record of sentRecords) {
        const key = record.senseId || normalizeWord(record.word);
        if (JSON.stringify(current[key]) === JSON.stringify(record)) current[key]._synced = true;
    }
    writeMap(current);
}
