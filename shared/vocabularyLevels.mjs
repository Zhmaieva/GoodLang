import {isVocabularyPersonalName} from './vocabularyWords.mjs';
export const VOCABULARY_LEVEL_VERSION = 1;
const LEVELS = new Set(["A1", "A2", "B1", "B2", "C1", "C2"]);

export function normalizeVocabularyLevel(value) {
    const level = typeof value === "string" ? value.trim().toUpperCase() : "";
    return LEVELS.has(level) ? level : null;
}

export function vocabularyLevelMetadata(value) {
    const level = normalizeVocabularyLevel(value);
    const assessed = level !== null;
    return {level, levelSource: assessed ? "lexical" : null, levelVersion: assessed ? VOCABULARY_LEVEL_VERSION : 0};
}

export function hasVocabularyLevelAssessment(record) {
    return record?.levelSource === "lexical" && record.levelVersion === VOCABULARY_LEVEL_VERSION
        && normalizeVocabularyLevel(record.level) !== null;
}

export function getVocabularyLevelMetadata(record) {
    // Cambridge: early (near the beginning / before the expected time) is A1.
    if (String(record?.word || '').trim().toLowerCase() === 'early' && !isVocabularyPersonalName(record)) return vocabularyLevelMetadata('A1');
    return hasVocabularyLevelAssessment(record) ? vocabularyLevelMetadata(record.level) : vocabularyLevelMetadata(undefined);
}

// Calibration examples checked against Cambridge Dictionary's entries for late, exit, lie and mean.
export const VOCABULARY_LEVEL_GUIDANCE = `Assign CEFR to the English word or phrase in its specific intended
sense, independently of the exercise's grammar, sentence complexity, learner level, or an old saved level.
Use A1, A2, B1, B2, C1, or C2; return null when the lexical level cannot be established confidently.
Calibration: "early" meaning near the beginning or before the expected time is A1; "be late" meaning arrive after the expected time is A1; "exit" meaning a way out is A2;
"lie" meaning be in a flat position is A2, and meaning be located in a place is B1;
"mean" meaning intend is B1, while meaning express or signify is A2.
Different senses of a headword may have different levels. Proper names do not have a vocabulary CEFR level.
Never substitute the exercise or learner level when the word's level is missing or uncertain.`;
