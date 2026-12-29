// Compare wording, not formatting. Keep apostrophes so contractions remain distinct.
export function normalizeTranslation(value) {
    return String(value ?? '').normalize('NFC').toLowerCase().replace(/[’‘]/g, "'")
        .replace(/[^\p{L}\p{N}']+/gu, ' ').trim();
}
export function hasDistinctNaturalAnswer(natural, ...displayed) {
    const wording = normalizeTranslation(natural);
    return Boolean(wording) && displayed.every(answer => wording !== normalizeTranslation(answer));
}
