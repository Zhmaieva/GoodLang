import {hasVocabularyLevelAssessment, vocabularyLevelMetadata} from "../../../../shared/vocabularyLevels.mjs";
import {getVocabularyTranslation} from "../../../../shared/vocabularyWords.mjs";
import {getLocalVocabularyWords, saveVocabularySenseTranslations} from "./vocabularyService.js";

export async function refreshVocabularyMetadata(items, {locale = "uk-UA", request, requested = new Set(), onUpdate = () => {},
    isCancelled = () => false} = {}) {
    const key = (item) => `${locale}:${item.senseId || item.word}`;
    const needsMetadata = (item) => (item.definition || item.meaning)
        && (!hasVocabularyLevelAssessment(item) || !getVocabularyTranslation(item, locale));
    const pending = items.filter((item) => needsMetadata(item) && !requested.has(key(item)))
        .sort((a, b) => Number(Boolean(getVocabularyTranslation(a, locale))) - Number(Boolean(getVocabularyTranslation(b, locale)))
            || Number(b.status === "needsPractice") - Number(a.status === "needsPractice"));
    for (const item of pending) requested.add(key(item));
    const completed = new Set();
    try {
        for (let index = 0; index < pending.length && !isCancelled(); index += 24) {
            const batch = pending.slice(index, index + 24);
            const response = await request({locale, includeLevels: true, senses: batch.map((item) => ({
                senseId: item.senseId || item.word, word: item.word, meaning: item.definition || item.meaning,
                ...(getVocabularyTranslation(item, locale) && {translation: getVocabularyTranslation(item, locale)}),
                ...(hasVocabularyLevelAssessment(item) && vocabularyLevelMetadata(item.level)),
                existing: items.filter((other) => other.word === item.word && other.senseId !== item.senseId)
                    .map((other) => ({recordId: other.senseId || other.word, meaning: other.definition || other.meaning,
                        translation: getVocabularyTranslation(other, locale)})),
            }))});
            if (isCancelled() || !response.isSuccess || !response.senseTranslations) break;
            const updated = saveVocabularySenseTranslations(response.senseTranslations, locale);
            for (const item of batch) {
                const record = updated.find((word) => key(word) === key(item)
                    || word.identityAliases?.includes(item.senseId || item.word));
                const result = response.senseTranslations[item.senseId || item.word];
                // A successful but uncertain assessment is retried next time the
                // catalogue opens, not on every refresh while this page is mounted.
                const assessedThisVisit = result && typeof result === 'object' && Object.hasOwn(result, 'level');
                if (record && (!needsMetadata(record) || (assessedThisVisit && getVocabularyTranslation(record, locale)))) completed.add(key(item));
            }
            if (!isCancelled()) onUpdate(updated);
        }
    } finally {
        for (const item of pending) if (!completed.has(key(item))) requested.delete(key(item));
    }
    return getLocalVocabularyWords(locale);
}
