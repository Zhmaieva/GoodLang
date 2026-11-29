export function isVocabularyArticle(value) {
    const word = String(value ?? "").trim().toLowerCase().replace(/^[^a-z]+|[^a-z]+$/gi, "");
    return word === "a" || word === "an" || word === "the";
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
