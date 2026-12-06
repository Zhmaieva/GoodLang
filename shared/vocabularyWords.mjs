export function isVocabularyArticle(value) {
    const word = String(value ?? "").trim().toLowerCase().replace(/^[^a-z]+|[^a-z]+$/gi, "");
    return word === "a" || word === "an" || word === "the";
}

export function isVocabularyPersonalName(record) {
    if (record?.isPersonalName === true || record?.lexicalCategory === "personal_name") return true;
    const meaning = String(record?.definition || record?.meaning || "").trim().toLowerCase();
    // Recognize explicit descriptions in legacy records, not lists of spellings: marina, rose,
    // will and similar strings also have legitimate common-word senses.
    return /^(?:(?:a|an|the)\s+)?(?:female|male|woman'?s|man'?s|girl'?s|boy'?s)\s+(?:(?:given|first|personal)\s+)?name\b/.test(meaning)
        || /^(?:(?:a|an|the)\s+)?(?:given|first|personal|proper)\s+name\s+(?:for|of|corresponding|used|equivalent)\b/.test(meaning);
}

export function isVocabularyExcluded(record) {
    return isVocabularyArticle(record?.word) || isVocabularyPersonalName(record);
}

export function formatVocabularyWord(value) {
    const word = String(value ?? "").trim();
    return word.toLowerCase() === "i" ? "I" : word;
}

export function getVocabularyTranslation(record, locale = "uk-UA") {
    const translations = record?.translations || {};
    const language = locale.toLowerCase().split("-")[0];
    const value = translations[locale] || translations[language]
        || Object.entries(translations).find(([key]) => key.toLowerCase().split("-")[0] === language)?.[1];
    return typeof value === "string" ? value.trim() : "";
}
