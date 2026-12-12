import {getGrammarConstruction} from "./grammarConstructions.js";

// A natural translation can avoid these targets. The short cue specifies the
// exercise requirement; it is not optional help and does not mark an answer assisted.
const REQUIRED_RULES = new Set([
    "CLEFT_SENTENCES", "PARTICIPLE_CLAUSES", "REDUCED_RELATIVE_CLAUSES", "ADV_PASSIVES_REPORTING_VERBS",
    "PASSIVE_VOICE_ALL_TENSES", "GET_PAST_PARTICIPLE", "CAUSATIVE_HAVE_GET", "IN_ORDER_TO_SO_THAT",
    "BEFORE_AFTER_ING", "DESPITE_IN_SPITE_OF_ING", "COMPLEX_PREPOSITIONS", "SO_DO_I_NEITHER_DO_I",
    "CORRELATIVE_CONJUNCTIONS", "COMPLEX_NOUN_PHRASES", "INDIRECT_SPEECH_QUESTION_FORMS",
    // Context in a source language does not always select one English tense or modal.
    "BE_SUPPOSED_TO", "HAD_BETTER", "MUST_MUSTNT", "HAVE_TO_DONT_HAVE_TO",
    "GOING_TO_PLANS", "WILL_PREDICTIONS", "BE_GOING_TO_VS_WILL", "USED_TO",
    "PRESENT_PERFECT", "PRESENT_PERFECT_CONT", "PAST_PERFECT",
]);

// A broad rule can accept both forms, but a specific coverage target cannot be
// inferred from the source: e.g. rather vs prefer, or may vs might.
const REQUIRED_WHEN_SPECIFIC = new Set(["HAVE_HAVE_GOT", "EACH_OTHER_ONE_ANOTHER", "WOULD_RATHER_PREFER", "MAY_MIGHT"]);
const SHORT_PATTERNS = {
    PASSIVE_VOICE_ALL_TENSES: "be + past participle",
    GET_PAST_PARTICIPLE: "get + past participle",
    PRESENT_PERFECT: "have / has + past participle",
    PRESENT_PERFECT_CONT: "have / has been + …ing",
    PAST_PERFECT: "had + past participle",
    BE_SUPPOSED_TO: "be supposed to …",
    COMPLEX_NOUN_PHRASES: "noun + noun / noun + preposition + …",
    REDUCED_RELATIVE_CLAUSES: "noun + …ing / past participle",
};
const VARIANT_PATTERNS = {
    HAVE_HAVE_GOT: {have: "have / has …", have_got: "have / has got …"},
    EACH_OTHER_ONE_ANOTHER: {each_other: "each other", one_another: "one another"},
    WOULD_RATHER_PREFER: {rather: "would rather …", prefer: "would prefer to …"},
    MAY_MIGHT: {may: "may …", might: "might …"},
    CLEFT_SENTENCES: {it: "It is / was … that …", what: "What … is / was …"},
    PARTICIPLE_CLAUSES: {passive: "past participle …, …"},
    COMPLEX_PREPOSITIONS: {due_to: "due to …", thanks_to: "thanks to …", instead_of: "instead of …"},
    CAUSATIVE_HAVE_GET: {have: "have something done", get: "get something done"},
    IN_ORDER_TO_SO_THAT: {in_order_to: "in order to …", so_that: "so that …"},
    BEFORE_AFTER_ING: {before: "before + …ing", after: "after + …ing"},
    DESPITE_IN_SPITE_OF_ING: {despite: "despite + noun / …ing", in_spite_of: "in spite of + noun / …ing"},
    SO_DO_I_NEITHER_DO_I: {so: "So + auxiliary + subject", neither: "Neither + auxiliary + subject"},
    CORRELATIVE_CONJUNCTIONS: {either_or: "either … or …", neither_nor: "neither … nor …", both_and: "both … and …"},
    COMPLEX_NOUN_PHRASES: {noun_modifier: "noun + noun", postmodifier: "noun + preposition + …"},
    INDIRECT_SPEECH_QUESTION_FORMS: {wh: "Could you tell me + wh-word …?", yes_no: "I was wondering if / whether …"},
    REDUCED_RELATIVE_CLAUSES: {active: "noun + …ing", passive: "noun + past participle"},
    GET_PAST_PARTICIPLE: {event: "get + past participle", negative: "not get + past participle"},
    PASSIVE_VOICE_ALL_TENSES: {present: "am / is / are + past participle", past: "was / were + past participle",
        future: "will be + past participle", perfect: "have / has been + past participle", modal: "modal + be + past participle"},
    BE_GOING_TO_VS_WILL: {plan: "be going to …", decision: "will …", evidence: "be going to …"},
    MUST_MUSTNT: {obligation: "must …", prohibition: "mustn't …"},
    HAVE_TO_DONT_HAVE_TO: {obligation: "have to / has to …", no_obligation: "don't / doesn't have to …", question: "Do / Does … have to …?"},
    HAD_BETTER: {positive: "had better …", negative: "had better not …"},
};

export function getGrammarHintPolicy(rule, {variantId, examples} = {}) {
    const construction = getGrammarConstruction(rule, examples);
    if (!construction) return {required: false, construction: ""};
    const variants = Object.hasOwn(VARIANT_PATTERNS, rule) ? VARIANT_PATTERNS[rule] : null;
    const specific = variants && Object.hasOwn(variants, variantId) ? variants[variantId] : "";
    return {
        required: REQUIRED_RULES.has(rule) || (REQUIRED_WHEN_SPECIFIC.has(rule) && Boolean(specific)),
        construction: specific || (Object.hasOwn(SHORT_PATTERNS, rule) ? SHORT_PATTERNS[rule] : construction),
    };
}
