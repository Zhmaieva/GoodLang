export const VOCABULARY_USAGE_GUIDANCE = `A saved definition identifies a related meaning family, not a scene to reconstruct.
Related uses and grammatical inflections count: lie meaning rest or be positioned includes lying on a sofa,
lay in bed, and lie down.
For physical lie, count lie down as a related use of lie and retain the existing lie record.
Keep unrelated meanings separate: lie meaning tell an untruth, or book meaning reserve versus a book to read.
Never credit a synonym or a different compound as use of the target headword.`;

const normalize = (value) => String(value ?? "").toLowerCase().replace(/[’‘]/g, "'").trim();

export function vocabularyUsageFamily(record = {}) {
    if (normalize(record.word) !== "lie") return null;
    const meaning = normalize(record.definition || record.meaning);
    const position = /\b(flat|horizontal|reclin\w*|located|situated|position|rest|resting)\b|\blie down\b|\blying down\b|\bin bed\b|\bstretched out\b|леж|лягти/.test(meaning);
    const untruth = /\b(untrue|untruth\w*|false\w*|dishonest\w*|deceiv\w*)\b|\bnot\b.*\b(true|truth)\b|\btell\b.*\blie\b|брех|лгать|обман/.test(meaning);
    if (position === untruth) return null;
    return position ? "lie:position" : "lie:untruth";
}

export function sameVocabularyUsageFamily(left, right) {
    const family = vocabularyUsageFamily(left);
    return Boolean(family && family === vocabularyUsageFamily(right));
}

export function differentVocabularyUsageFamilies(left, right) {
    const a = vocabularyUsageFamily(left);
    const b = vocabularyUsageFamily(right);
    return Boolean(a && b && a !== b);
}

// Surface forms find candidate dictionary records; the evaluator still checks meaning in context.
const IRREGULAR_FORMS = {
    be: ["be", "am", "is", "are", "was", "were", "been", "being"],
    have: ["have", "has", "had", "having"], do: ["do", "does", "did", "done", "doing"],
    lie: ["lie", "lies", "lay", "lain", "lying", "lied"],
    sleep: ["sleep", "sleeps", "slept", "sleeping"], oversleep: ["oversleep", "oversleeps", "overslept", "oversleeping"],
    go: ["go", "goes", "went", "gone", "going"], come: ["come", "comes", "came", "coming"],
    get: ["get", "gets", "got", "gotten", "getting"], take: ["take", "takes", "took", "taken", "taking"],
    make: ["make", "makes", "made", "making"], buy: ["buy", "buys", "bought", "buying"],
    bring: ["bring", "brings", "brought", "bringing"], think: ["think", "thinks", "thought", "thinking"],
    say: ["say", "says", "said", "saying"], tell: ["tell", "tells", "told", "telling"],
    see: ["see", "sees", "saw", "seen", "seeing"], read: ["read", "reads", "reading"],
    write: ["write", "writes", "wrote", "written", "writing"], eat: ["eat", "eats", "ate", "eaten", "eating"],
    drink: ["drink", "drinks", "drank", "drunk", "drinking"], run: ["run", "runs", "ran", "running"],
    sit: ["sit", "sits", "sat", "sitting"], stand: ["stand", "stands", "stood", "standing"],
    leave: ["leave", "leaves", "left", "leaving"], find: ["find", "finds", "found", "finding"],
    feel: ["feel", "feels", "felt", "feeling"], give: ["give", "gives", "gave", "given", "giving"],
    keep: ["keep", "keeps", "kept", "keeping"], know: ["know", "knows", "knew", "known", "knowing"],
    put: ["put", "puts", "putting"], wear: ["wear", "wears", "wore", "worn", "wearing"],
};

export function vocabularyWordForms(word) {
    const [head, ...tail] = normalize(word).split(/\s+/);
    if (!head) return [];
    const forms = IRREGULAR_FORMS[head] || [head,
        /[^aeiou]y$/.test(head) ? `${head.slice(0, -1)}ies` : /(?:s|sh|ch|x|z|o)$/.test(head) ? `${head}es` : `${head}s`,
        /[^aeiou]y$/.test(head) ? `${head.slice(0, -1)}ied` : `${head}${head.endsWith("e") ? "d" : "ed"}`,
        head.endsWith("ie") ? `${head.slice(0, -2)}ying` : `${head.replace(/(?<!e)e$/, "")}ing`];
    return forms.map((form) => [form, ...tail].join(" "));
}

function containsForm(source, form) {
    for (let index = source.indexOf(form); index >= 0; index = source.indexOf(form, index + 1)) {
        if (!/[\p{L}\p{N}'-]/u.test(source[index - 1] || "")
            && !/[\p{L}\p{N}'-]/u.test(source[index + form.length] || "")) return true;
    }
    return false;
}

export function containsVocabularyWord(text, word) {
    const source = normalize(text).replace(/\s+/g, " ");
    return vocabularyWordForms(word).some((form) => containsForm(source, form) || containsForm(source, `${form}'s`));
}

// Lookup candidates only: the evaluator still identifies the actual headword and its sense.
export function vocabularyDictionaryCandidates(text) {
    const tokens = String(text ?? "").toLowerCase().match(/[a-z]+(?:['’-][a-z]+)*/g) || [];
    const result = new Set(tokens);
    for (const token of tokens) {
        for (const [head, forms] of Object.entries(IRREGULAR_FORMS)) if (forms.includes(token)) result.add(head);
        if (token.endsWith("'s") || token.endsWith("’s")) result.add(token.slice(0, -2));
        if (token.endsWith("ies")) result.add(token.slice(0, -3) + "y");
        if (token.endsWith("s")) result.add(token.slice(0, -1));
        if (token.endsWith("es")) result.add(token.slice(0, -2));
        for (const suffix of ["ed", "ing"]) if (token.endsWith(suffix)) {
            const stem = token.slice(0, -suffix.length);
            result.add(stem); result.add(stem + "e");
            if (/(.)\1$/.test(stem)) result.add(stem.slice(0, -1));
        }
    }
    for (let index = 0; index < tokens.length; index++) {
        for (const size of [2, 3]) if (index + size <= tokens.length) result.add(tokens.slice(index, index + size).join(" "));
    }
    return [...result].filter((word) => word.length > 1 || word === "i").slice(0, 64);
}

export function isCompatibleVocabularyUse(target, fragment, {allowContext = false} = {}) {
    const word = normalize(target.word);
    // Keep local guards limited to these ambiguous cases; other forms are judged in context by the evaluator.
    if (!["lie", "sleep", "oversleep"].includes(word)) return true;
    const form = normalize(fragment).replace(/(?:'s|')$/, "");
    const forms = IRREGULAR_FORMS[word];
    if (!forms) return true;
    const family = vocabularyUsageFamily(target);
    const allowed = forms.filter((item) => family === "lie:position" ? item !== "lied"
        : family === "lie:untruth" ? item !== "lay" && item !== "lain" : true);
    return allowContext ? allowed.some((item) => containsForm(form, item) || containsForm(form, `${item}'s`))
        : allowed.includes(form);
}
