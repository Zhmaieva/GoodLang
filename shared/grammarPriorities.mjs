// Product priorities for practical English, separate from CEFR and mastery.
export const GRAMMAR_PRIORITY_GROUPS = Object.freeze({
    common: Object.freeze({weight: 80, rules: Object.freeze([
        "TO_BE", "THERE_IS_ARE", "HAVE_HAVE_GOT", "POSSESSIVE_S",
        "POSSESSIVE_ADJECTIVES", "ARTICLES", "DEMONSTRATIVES", "PERSONAL_PRONOUNS",
        "SIMPLE_ADJ", "PRESENT_SIMPLE_FREQ", "YES_NO_Q", "WH_Q",
        "IMPERATIVES", "CAN_CANT", "COUNT_UNCOUNT", "BE_FROM_NATIONALITY",
        "PRESENT_CONT_NOW", "PREP_PLACE", "PREP_TIME", "ORDINALS_DATES",
        "WOULD_LIKE_TO", "LETS", "TOO_VERY", "PAST_SIMPLE",
        "WAS_WERE", "PAST_CONTINUOUS", "GOING_TO_PLANS", "WILL_PREDICTIONS",
        "BE_GOING_TO_VS_WILL", "MUST_MUSTNT", "SHOULD_SHOULDNT", "HAVE_TO_DONT_HAVE_TO",
        "MAY_MIGHT", "COMPARATIVES", "SUPERLATIVES", "ADVERBS_FREQUENCY_OFTEN_NEVER",
        "QUANTIFIERS_SOME_ANY_A_LOT_MUCH_MANY", "LIKE_LOVE_HATE_ING", "ZERO_CONDITIONAL", "FIRST_CONDITIONAL",
        "TIME_CLAUSE_FUTURE", "HOW_OFTEN_LONG_MUCH", "BECAUSE_SO_BUT_ALTHOUGH", "BEFORE_AFTER_ING",
        "BE_GOOD_AT_INTERESTED_IN_ING", "MAKE_DO_DIFFERENCE", "PRESENT_PERFECT", "SINCE_FOR",
        "PRESENT_PERFECT_CONT", "ALREADY_YET_JUST", "USED_TO", "BE_USED_TO_GET_USED_TO",
        "SECOND_CONDITIONAL", "GERUND_VS_INFINITIVE", "REPORTED_SPEECH", "QUESTION_TAGS",
        "TOO_ENOUGH_SO_SUCH", "RELATIVE_CLAUSES", "REFLEXIVE_PRONOUNS", "ADVERBS_OF_MANNER",
        "MODALS_OF_PROBABILITY", "BE_SUPPOSED_TO", "LET_MAKE_ALLOW", "REPORTED_QUESTIONS",
        "EACH_OTHER_ONE_ANOTHER", "SO_DO_I_NEITHER_DO_I", "ENOUGH_TOO_MUCH_MANY",
        "COMPLEX_PREPOSITIONS", "DESPITE_IN_SPITE_OF_ING", "WOULD_RATHER_PREFER", "HAD_BETTER",
        "PREP_DIRECTION",
    ])}),
    extended: Object.freeze({weight: 15, rules: Object.freeze([
        "PAST_PERFECT", "THIRD_CONDITIONAL", "WISH_PAST_PAST_PERFECT", "MODAL_PERFECTS",
        "PASSIVE_VOICE_ALL_TENSES", "GET_PAST_PARTICIPLE", "IN_ORDER_TO_SO_THAT", "CAUSATIVE_HAVE_GET",
        "CLEFT_SENTENCES", "MIXED_CONDITIONALS", "ADVANCED_MODALS_OF_DEDUCTION", "COMPLEX_NOUN_PHRASES",
        "INDIRECT_SPEECH_QUESTION_FORMS", "CORRELATIVE_CONJUNCTIONS",
    ])}),
    specialist: Object.freeze({weight: 5, rules: Object.freeze([
        "THIRD_CONDITIONAL_VARIATIONS", "ADV_PASSIVES_REPORTING_VERBS", "PARTICIPLE_CLAUSES", "REDUCED_RELATIVE_CLAUSES",
    ])}),
});

const groups = Object.keys(GRAMMAR_PRIORITY_GROUPS);
const groupForRule = new Map(groups.flatMap((group) => GRAMMAR_PRIORITY_GROUPS[group].rules.map((rule) => [rule, group])));
export const grammarPriorityGroup = (rule) => groupForRule.get(rule);

export function availablePracticalGrammar(candidates) {
    const seen = new Set();
    const known = candidates.filter(({rule}) => {
        if (!groupForRule.has(rule) || seen.has(rule)) return false;
        seen.add(rule);
        return true;
    });
    return known.filter((item) => item.eligible !== false);
}

export function selectPracticalGrammar(candidates, {recentRules = [], random = Math.random} = {}) {
    const available = availablePracticalGrammar(candidates);
    const buckets = groups.map((name) => ({...GRAMMAR_PRIORITY_GROUPS[name],
        items: available.filter(({rule}) => groupForRule.get(rule) === name)})).filter(({items}) => items.length);
    if (!buckets.length) return null;
    const draw = () => Math.max(0, Math.min(1 - Number.EPSILON, Number(random()) || 0));
    let remaining = draw() * buckets.reduce((sum, {weight}) => sum + weight, 0);
    let bucket = buckets.at(-1);
    for (const candidate of buckets) {
        remaining -= candidate.weight;
        if (remaining < 0) {bucket = candidate; break;}
    }
    // Mistakes precede scheduled reviews and untested rules within the chosen group.
    const priority = Math.min(...bucket.items.map((item) => item.priority ?? 0));
    const urgent = bucket.items.filter((item) => (item.priority ?? 0) === priority);
    const fresh = urgent.filter(({rule}) => !recentRules.includes(rule));
    const oldest = Math.min(...urgent.map(({rule}) => recentRules.indexOf(rule)));
    const choices = fresh.length ? fresh : urgent.filter(({rule}) => recentRules.indexOf(rule) === oldest);
    return choices[Math.floor(draw() * choices.length)];
}

export function recommendPracticalGrammarRules({levelRules, stats = new Map(), max = 7, random = Math.random, now = Date.now()}) {
    const levels = ["A1", "A2", "B1", "B2"];
    const levelOf = new Map(levels.flatMap((level) => (levelRules[level] || []).map((rule) => [rule, level])));
    let candidates = [...levelOf.keys()].map((rule) => {
        const stat = stats.get(rule);
        const attempts = stat?.attemptsNumber ?? stat?.attempts ?? 0;
        const mastery = stat?.mastery;
        const weak = mastery ? mastery.status === "needs practice" : attempts > 0 && stat.accuracy < 75;
        const due = mastery?.dueAt != null && mastery.dueAt <= now;
        const isNew = mastery ? ["not defined", "in progress"].includes(mastery.status) : attempts === 0;
        return {rule, eligible: weak || due || isNew, priority: weak ? 0 : due ? 1 : 2};
    });
    const selected = [];
    while (candidates.length && selected.length < max) {
        const item = selectPracticalGrammar(candidates, {random});
        if (!item) break;
        selected.push(item.rule);
        candidates = candidates.filter(({rule}) => rule !== item.rule);
    }
    return selected.sort((a, b) => levels.indexOf(levelOf.get(a)) - levels.indexOf(levelOf.get(b))
        || (stats.get(a)?.attemptsNumber ?? stats.get(a)?.attempts ?? 0) - (stats.get(b)?.attemptsNumber ?? stats.get(b)?.attempts ?? 0)
        || a.localeCompare(b));
}
