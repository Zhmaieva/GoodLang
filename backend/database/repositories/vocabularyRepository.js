import { connectDB } from "../mongo.js";
import { normalizeVocabularyCandidate } from "../../core/vocabulary.js";
import {getVocabularyMastery, mergeVocabularyHistory} from "../../../shared/vocabularyMastery.mjs";
import {isVocabularyExcluded} from "../../../shared/vocabularyWords.mjs";
import {mergeVocabularyRecords} from "../../../shared/vocabularyRecords.mjs";
import {getVocabularyLevelMetadata, hasVocabularyLevelAssessment} from "../../../shared/vocabularyLevels.mjs";

const COLLECTION = "good_lang_vocabulary";
const CAPTURE_VERSION = 5;

function getLastMistakeLabel(lastMistakeAt) {
    if (!lastMistakeAt) return "Ages ago";

    const date = lastMistakeAt instanceof Date ? lastMistakeAt : new Date(lastMistakeAt);
    if (Number.isNaN(date.getTime())) return "Ages ago";

    const now = new Date();
    const diffDays = Math.floor((now.getTime() - date.getTime()) / (24 * 60 * 60 * 1000));

    if (diffDays <= 0) return "Today";
    if (diffDays === 1) return "Yesterday";
    if (diffDays <= 7) return "Last week";
    return "Ages ago";
}

export function toVocabularyItem(doc) {
    const mistakeCount = Math.max(0, Number(doc.mistakeCount) || 0);
    const correctStreak = Math.max(0, Number(doc.correctStreak) || 0);
    const attempts = Math.max(0, Number(doc.attempts) || 0);
    const correctCount = Math.max(0, Number(doc.correctCount) || 0);
    const usageHistory = mergeVocabularyHistory(doc.usageHistory);
    const mastery = getVocabularyMastery({...doc, usageHistory});
    const status = mastery.status;

    return {
        id: doc.senseId ?? doc.word,
        senseId: doc.senseId ?? null,
        definition: doc.definition || doc.meaning || "",
        identityAliases: doc.identityAliases,
        targetCorrections: doc.targetCorrections,
        baselineCounts: doc.baselineCounts,
        word: doc.word,
        meaning: doc.translations?.uk ?? doc.meaning ?? "",
        translations: doc.translations ?? {},
        ...getVocabularyLevelMetadata(doc),
        status,
        displayStatus: status,
        mastery,
        usageHistory,
        attempts: Math.max(attempts, usageHistory.filter((entry) => typeof entry.correct === "boolean").length),
        correctCount: Math.max(correctCount, usageHistory.filter((entry) => entry.correct === true).length),
        previousMistakes: mistakeCount,
        correctStreak,
        lastPracticeAt: usageHistory.at(-1)?.occurredAt ?? doc.lastPracticeAt ?? doc.updatedAt ?? null,
        lastMistake: getLastMistakeLabel(usageHistory.findLast((entry) => entry.correct === false)?.occurredAt ?? doc.lastMistakeAt),
        lastMistakeAt: usageHistory.findLast((entry) => entry.correct === false)?.occurredAt ?? doc.lastMistakeAt ?? null,
        example: doc.example ?? "",
        captureVersion: doc.captureVersion ?? 0,
        updatedAt: doc.updatedAt,
    };
}

export async function upsertVocabularyCandidates(userId, candidates = [], updatedOn = new Date()) {
    const normalized = candidates
        .filter((candidate) => !isVocabularyExcluded(candidate))
        .map((candidate) => normalizeVocabularyCandidate(candidate))
        .filter(Boolean);

    if (!normalized.length) return { inserted: 0 };

    const db = await connectDB();
    const bulk = db.collection(COLLECTION).initializeUnorderedBulkOp();

    for (const candidate of normalized) {
        const isCorrect = candidate.isCorrect === true;
        const setFields = {
            userId,
            word: candidate.word,
            partOfSpeech: candidate.partOfSpeech,
            source: candidate.source,
            example: candidate.example,
            captureVersion: CAPTURE_VERSION,
            lastPracticeAt: candidate.occurredAt ?? updatedOn,
            updatedAt: updatedOn,
            ...(isCorrect ? {} : { lastMistakeAt: candidate.occurredAt }),
        };

        if (candidate.meaning) {
            setFields.meaning = candidate.meaning;
        }

        bulk.find({ userId, word: candidate.word, senseId: null })
            .upsert()
            .updateOne({
                $set: setFields,
                $inc: {
                    attempts: 1,
                    correctCount: isCorrect ? 1 : 0,
                    mistakeCount: isCorrect ? 0 : 1,
                },
                $setOnInsert: {
                    createdAt: updatedOn,
                    correctStreak: 0,
                },
                $addToSet: {usageHistory: {outcome: isCorrect ? "correct" : "incorrect",
                    occurredAt: new Date(candidate.occurredAt).toISOString(), sentence: candidate.example,
                    targeted: false, assisted: false}},
            });
    }

    await bulk.execute();

    for (const candidate of normalized) {
        const isCorrect = candidate.isCorrect === true;
        await db.collection(COLLECTION).updateOne(
            { userId, word: candidate.word, senseId: null },
            isCorrect
                ? { $inc: { correctStreak: 1 } }
                : { $set: { correctStreak: 0 } }
        );
    }

    return { inserted: normalized.length };
}

export async function getVocabularyForUser(userId) {
    const db = await connectDB();
    const docs = await db.collection(COLLECTION)
        .find({ userId, captureVersion: { $gte: CAPTURE_VERSION } })
        .sort({ updatedAt: -1, word: 1 })
        .toArray();

    return mergeVocabularyRecords(docs.filter((doc) => !isVocabularyExcluded(doc))).map(toVocabularyItem);
}

export async function upsertLocalVocabularyRecords(userId, records = [], updatedOn = new Date()) {
    const valid = mergeVocabularyRecords(Array.isArray(records) ? records.filter((record) => record?.word && !isVocabularyExcluded(record)) : []);
    if (!valid.length) return;
    const db = await connectDB();
    const bulk = db.collection(COLLECTION).initializeUnorderedBulkOp();
    for (const record of valid) {
        const word = String(record.word).trim().toLowerCase();
        const usageHistory = mergeVocabularyHistory(record.usageHistory);
        const lastPracticeAt = record.lastPracticeAt
            ?? usageHistory[usageHistory.length - 1]?.occurredAt
            ?? record.updatedAt
            ?? updatedOn;
        const parsedLastPracticeAt = new Date(lastPracticeAt);
        const safeLastPracticeAt = Number.isNaN(parsedLastPracticeAt.getTime())
            ? updatedOn
            : parsedLastPracticeAt;
        const senseId = typeof record.senseId === "string" ? record.senseId : null;
        bulk.find({ userId, word, senseId }).upsert().updateOne({
            $set: {
                userId, word, senseId, ...(record.meaning && { meaning: record.meaning }), definition: record.definition || record.meaning || "",
                ...(hasVocabularyLevelAssessment(record) ? getVocabularyLevelMetadata(record) : {}),
                translations: record.translations ?? {}, example: record.example ?? "",
                correctStreak: Math.max(0, Number(record.correctStreak) || 0),
                lastMistakeAt: record.lastMistakeAt ? new Date(record.lastMistakeAt) : null,
                updatedAt: updatedOn, captureVersion: CAPTURE_VERSION,
            },
            // Merge events rather than replacing another device's learning history.
            $addToSet: {usageHistory: {$each: usageHistory},
                targetCorrections: {$each: record.targetCorrections},
                identityAliases: {$each: record.identityAliases}, baselineCounts: {$each: record.baselineCounts}},
            $max: {
                attempts: Math.max(0, Number(record.attempts) || 0),
                correctCount: Math.max(0, Number(record.correctCount) || 0),
                mistakeCount: Math.max(0, Number(record.mistakeCount) || 0),
                lastPracticeAt: safeLastPracticeAt,
            },
            $setOnInsert: { createdAt: updatedOn },
        });
    }
    await bulk.execute();
}

export function buildVocabularySummary(words = []) {
    words = words.filter((word) => !isVocabularyExcluded(word));
    const displayStatus = (word) => word.displayStatus || word.status;
    const learnedWords = words.filter((word) => displayStatus(word) === "learned").length;
    const needsPractice = words.filter((word) => displayStatus(word) === "needsPractice").length;
    const recovered = words.filter((word) => displayStatus(word) === "recovered").length;
    return {
        vocabularyLevel: {
            value: words.some((word) => word.level === "B2") ? "B2" : words.some((word) => word.level === "B1") ? "B1" : "-",
            note: "Based on practiced words",
        },
        learnedWords: {
            value: learnedWords,
            note: "Stable in recent tasks",
        },
        needsPractice: {
            value: needsPractice,
            note: "Should return in the queue",
        },
        recovered: {
            value: recovered,
            note: "Was weak, now correct",
        },
    };
}
