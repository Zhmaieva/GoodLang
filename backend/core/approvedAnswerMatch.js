// A conservative shortcut for subject + have in independently approved Present Perfect examples.
// Ambiguous 's / 'd, other constructions, and auxiliary ellipsis still need normal evaluation.
const PERFECT_RULES = new Set(["PRESENT_PERFECT", "PRESENT_PERFECT_CONT"]);
const HAVE_PREDICATE = /^\s+(?:(?:not|already|just|never|ever|always|also|only|recently|often|finally|probably|certainly)\s+)*(?:[a-z]{2,}ed|been|left|gone|done|seen|had|got|gotten|made|taken|given|written|read|said|told|found|bought|brought|thought|known|become|come|run|put|sent|spent|lost|met|eaten|drunk|spoken|broken|chosen|forgotten|begun|kept|felt|heard|won|paid|sold|built|caught|taught|understood)\b/i;
const WORD_CHARACTER = /[\p{L}\p{N}\p{M}'-]/u;

// This form is deliberately separate from assessment cache identity: answers retain their
// exact punctuation and capitalization in the persistent assessment/feedback cache.
export const normalizeExampleAnswer = (text) => String(text ?? "").normalize("NFC").trim()
    .replace(/[’‘]/g, "'").replace(/\s+/g, " ").replace(/(?<!\.)\.$/, "");

function comparison(value, allowHaveContractions) {
    const original = String(value ?? "");
    let text = "";
    const spans = [], changes = [];
    for (const match of original.matchAll(/[\p{L}\p{N}\p{M}]+(?:['’‘][\p{L}\p{M}]+)?|\s+|[^\s]/gu)) {
        let token = match[0].normalize("NFC").replace(/[’‘]/g, "'");
        if (/^\s+$/.test(token)) {
            if (!text || text.endsWith(" ")) continue;
            token = " ";
        }
        const have = allowHaveContractions && /^(I|you|we|they)'ve$/i.exec(token);
        if (have && HAVE_PREDICATE.test(original.slice(match.index + match[0].length))) {
            token = `${have[1]} ${token === token.toUpperCase() ? "HAVE" : "have"}`;
            changes.push({start: text.length + have[1].length + 1, end: text.length + token.length});
        }
        text += token;
        // A projected quotation always consists of real characters in the learner's answer.
        for (let index = 0; index < token.length; index++) spans.push([match.index, match.index + match[0].length]);
    }
    if (text.endsWith(" ")) {text = text.slice(0, -1); spans.pop();}
    if (text.endsWith(".") && !text.endsWith("..")) {text = text.slice(0, -1); spans.pop();}
    return {text, original, spans, changes};
}

function* fragmentRanges(text, fragment) {
    const escaped = fragment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    for (const found of text.matchAll(new RegExp(escaped, "giu"))) {
        const start = found.index, end = start + found[0].length;
        if (!WORD_CHARACTER.test(text[start - 1] || "") && !WORD_CHARACTER.test(text[end] || "")) yield {start, end};
    }
}

export function matchApprovedAnswer(answer, sample) {
    if (!Array.isArray(sample?.en)) return null;
    for (let index = 0; index < sample.en.length; index++) {
        const checks = sample.exampleEvidence?.[index]?.grammarChecks || [];
        const direct = normalizeExampleAnswer(answer) === normalizeExampleAnswer(sample.en[index]);
        const allowHaveContractions = !direct && checks.some(check => check.outcome === "correct" && PERFECT_RULES.has(check.rule));
        const actual = comparison(answer, allowHaveContractions);
        const expected = comparison(sample.en[index], allowHaveContractions);
        if (!actual.text || actual.text !== expected.text) continue;
        const approvedRanges = checks.filter(check => check.outcome === "correct" && PERFECT_RULES.has(check.rule)
            && typeof check.fragment === "string" && check.fragment.trim()).flatMap(check =>
            [...fragmentRanges(expected.text, comparison(check.fragment, true).text)]);
        // A perfect construction in another clause cannot authorize a possessive have contraction.
        if ([...actual.changes, ...expected.changes].some(change => !approvedRanges.some(range =>
            range.start <= change.start && range.end >= change.end))) continue;
        return {index, quote(fragment) {
            if (typeof fragment !== "string" || !fragment.trim()) return null;
            const quote = comparison(fragment, allowHaveContractions).text;
            if (!quote) return null;
            for (const {start, end} of fragmentRanges(actual.text, quote)) {
                return actual.original.slice(actual.spans[start][0], actual.spans[end - 1][1]);
            }
            return null;
        }};
    }
    return null;
}
