// Match only the word and the translation shown in the catalogue, never hidden definitions.
const normalize = value => String(value ?? '').normalize('NFC').toLocaleLowerCase().replace(/\s+/gu, ' ').trim();
export function matchesVocabularySearch(word, translation, query) {
    const search = normalize(query);
    return !search || [word, translation].some(value => normalize(value).includes(search));
}
