export function isVocabularyArticle(value) {
    const word = String(value ?? "").trim().toLowerCase().replace(/^[^a-z]+|[^a-z]+$/gi, "");
    return word === "a" || word === "an" || word === "the";
}

export function formatVocabularyWord(value) {
    const word = String(value ?? "").trim();
    return word.toLowerCase() === "i" ? "I" : word;
}
