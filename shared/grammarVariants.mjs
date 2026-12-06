// Practical parts of each rule. These are learning targets, independent of CEFR.
const v = (id, uk, en, instruction = en) => Object.freeze({id, uk, en, instruction});
const forms = () => [
    v("affirmative", "Ствердження", "Affirmative", "Use an affirmative statement demonstrating this construction."),
    v("negative", "Заперечення", "Negative", "Use a natural negative form of this construction."),
    v("question", "Запитання", "Question", "Use a direct question demonstrating this construction."),
];

export const GRAMMAR_VARIANTS = Object.freeze(Object.fromEntries(Object.entries({
    TO_BE: [v("am", "am", "am"), v("is", "is", "is"), v("are", "are", "are"), ...forms().slice(1)],
    THERE_IS_ARE: [v("singular", "There is — однина", "There is — singular"), v("plural", "There are — множина", "There are — plural"), ...forms().slice(1)],
    HAVE_HAVE_GOT: [v("have", "Have / has", "Have / has"), v("have_got", "Have / has got", "Have / has got"), ...forms().slice(1)],
    POSSESSIVE_S: [v("singular", "Один власник: ’s", "Singular owner: ’s"), v("plural", "Кілька власників: s’", "Plural owners: s’")],
    POSSESSIVE_ADJECTIVES: [v("my_our", "My / our", "My / our"), v("your", "Your", "Your"), v("his_her_its", "His / her / its", "His / her / its"), v("their", "Their", "Their")],
    ARTICLES: [v("indefinite", "Неозначений артикль: a / an", "Indefinite article: a / an", "Use a/an with a singular countable noun introduced for the first time."),
        v("definite", "Означений артикль: the", "Definite article: the", "Use the for a specific, identifiable noun; give brief source context if needed."),
        v("zero", "Нульовий артикль", "Zero article", "Use a bare plural or uncountable noun in a general sense, with no article. Quote the noun phrase as evidence.")],
    DEMONSTRATIVES: [v("this", "This — цей / ця / це", "This — near, singular"), v("that", "That — той / та / те", "That — distant, singular"),
        v("these", "These — ці", "These — near, plural"), v("those", "Those — ті", "Those — distant, plural")],
    PERSONAL_PRONOUNS: [v("subject", "Підмет: I / he / we…", "Subject pronouns"), v("object", "Додаток: me / him / us…", "Object pronouns")],
    SIMPLE_ADJ: [v("before_noun", "Прикметник перед іменником", "Adjective before a noun"), v("after_be", "Прикметник після be", "Adjective after be")],
    PRESENT_SIMPLE_FREQ: [v("affirmative", "Ствердження", "Affirmative", "Use a Present Simple affirmative statement, preferably he/she/it with the third-person -s ending."), ...forms().slice(1)],
    YES_NO_Q: [v("be", "Запитання з be", "Questions with be"), v("do", "Запитання з do / does / did", "Questions with do / does / did"), v("modal", "Запитання з модальним дієсловом", "Questions with a modal verb")],
    WH_Q: [v("subject", "Запитання до підмета", "Subject questions", "Ask who/what performs an action; use no do-support for the subject question."),
        v("object", "Запитання до додатка", "Object questions", "Ask a wh-question with do/does/did and a separate subject."), v("be", "Wh-запитання з be", "Wh-questions with be")],
    IMPERATIVES: [v("positive", "Стверджувальний наказ / прохання", "Positive imperative"), v("negative", "Заперечний наказ / прохання", "Negative imperative with don't")],
    CAN_CANT: forms(),
    COUNT_UNCOUNT: [v("countable", "Злічувані іменники", "Countable nouns"), v("uncountable", "Незлічувані іменники", "Uncountable nouns")],
    BE_FROM_NATIONALITY: [v("from", "Be from + країна", "Be from + country"), v("nationality", "Be + національність", "Be + nationality adjective")],
    PRESENT_CONT_NOW: forms(),
    PREP_PLACE: [v("in", "In", "In"), v("on", "On", "On"), v("under", "Under", "Under"), v("next_to", "Next to", "Next to")],
    PREP_TIME: [v("at", "At — точний час", "At — clock times"), v("on", "On — дні / дати", "On — days / dates"), v("in", "In — місяці / роки / частини дня", "In — months / years / parts of the day")],
    ORDINALS_DATES: [v("ordinal", "Порядкові числівники", "Ordinal numbers"), v("date", "Календарні дати", "Calendar dates")],
    WOULD_LIKE_TO: forms(),
    LETS: [v("positive", "Let's + дієслово", "Let's + verb"), v("negative", "Let's not + дієслово", "Let's not + verb")],
    TOO_VERY: [v("too", "Too — надмірність", "Too — excessive degree"), v("very", "Very — підсилення", "Very — emphasis")],
    PAST_SIMPLE: [v("regular", "Ствердження: правильні дієслова", "Affirmative: regular verbs"), v("irregular", "Ствердження: неправильні дієслова", "Affirmative: irregular verbs"), ...forms().slice(1)],
    WAS_WERE: [v("was", "Was", "Was"), v("were", "Were", "Were"), ...forms().slice(1)],
    PAST_CONTINUOUS: forms(),
    GOING_TO_PLANS: forms(),
    WILL_PREDICTIONS: forms(),
    BE_GOING_TO_VS_WILL: [v("plan", "Going to — попередній намір", "Going to — prior intention"), v("decision", "Will — спонтанне рішення", "Will — spontaneous decision"), v("evidence", "Going to — прогноз за ознаками", "Going to — prediction based on evidence")],
    MUST_MUSTNT: [v("obligation", "Must — необхідність", "Must — obligation"), v("prohibition", "Mustn't — заборона", "Mustn't — prohibition")],
    SHOULD_SHOULDNT: [v("positive", "Should — порада", "Should — positive advice"), v("negative", "Shouldn't — негативна порада", "Shouldn't — negative advice"), v("question", "Should — запитання", "Should — question")],
    HAVE_TO_DONT_HAVE_TO: [v("obligation", "Have to — необхідність", "Have to — obligation"), v("no_obligation", "Don't have to — немає необхідності", "Don't have to — no obligation"), v("question", "Do I have to…?", "Do I have to…?")],
    MAY_MIGHT: [v("may", "May — можливість", "May — possibility"), v("might", "Might — можливість", "Might — possibility")],
    COMPARATIVES: [v("er", "Короткі прикметники: -er", "Short adjectives: -er"), v("more", "Довгі прикметники: more", "Long adjectives: more"), v("irregular", "Неправильні форми: better / worse", "Irregular forms: better / worse")],
    SUPERLATIVES: [v("est", "Короткі прикметники: -est", "Short adjectives: -est"), v("most", "Довгі прикметники: most", "Long adjectives: most"), v("irregular", "Неправильні форми: best / worst", "Irregular forms: best / worst")],
    ADVERBS_FREQUENCY_OFTEN_NEVER: [v("before_verb", "Прислівник перед основним дієсловом", "Adverb before the main verb"), v("after_be", "Прислівник після be", "Adverb after be"), v("never", "Never без подвійного заперечення", "Never without a double negative")],
    QUANTIFIERS_SOME_ANY_A_LOT_MUCH_MANY: [v("some", "Some", "Some"), v("any", "Any", "Any"), v("a_lot_of", "A lot of", "A lot of"), v("much", "Much + незлічуваний іменник", "Much + uncountable noun"), v("many", "Many + злічуваний іменник", "Many + countable noun")],
    LIKE_LOVE_HATE_ING: [v("like", "Like + -ing", "Like + -ing"), v("love", "Love + -ing", "Love + -ing"), v("hate", "Hate + -ing", "Hate + -ing")],
    ZERO_CONDITIONAL: [v("general", "Загальна закономірність", "General truth: if + present, present"), v("habit", "Повторювана ситуація", "Habitual result: if/when + present, present")],
    FIRST_CONDITIONAL: [v("positive", "Реальна умова і результат", "Real future condition: if + present, will"), v("negative", "Заперечна умова / результат", "Negative first conditional"), v("unless", "Unless — якщо не", "Unless — if not")],
    TIME_CLAUSE_FUTURE: [v("when", "When + Present Simple", "When + Present Simple for future time"), v("before_after", "Before / after + Present Simple", "Before / after + Present Simple for future time"), v("until", "Until + Present Simple", "Until + Present Simple for future time")],
    HOW_OFTEN_LONG_MUCH: [v("often", "How often", "How often — frequency"), v("long", "How long", "How long — duration"), v("much", "How much", "How much — amount or price")],
    BECAUSE_SO_BUT_ALTHOUGH: [v("because", "Because — причина", "Because — reason"), v("so", "So — наслідок", "So — result"), v("but", "But — протиставлення", "But — contrast"), v("although", "Although — поступка", "Although — concession")],
    BEFORE_AFTER_ING: [v("before", "Before + -ing", "Before + -ing"), v("after", "After + -ing", "After + -ing")],
    BE_GOOD_AT_INTERESTED_IN_ING: [v("good_at", "Be good at + -ing", "Be good at + -ing"), v("interested_in", "Be interested in + -ing", "Be interested in + -ing")],
    MAKE_DO_DIFFERENCE: [v("make", "Make + типова сполука", "Make + an ordinary collocation"), v("do", "Do + типова сполука", "Do + an ordinary collocation"), v("take", "Take + типова сполука", "Take + an ordinary collocation")],
    PRESENT_PERFECT: forms(),
    SINCE_FOR: [v("since", "Since — початок періоду", "Since — starting point"), v("for", "For — тривалість", "For — duration")],
    PRESENT_PERFECT_CONT: forms(),
    ALREADY_YET_JUST: [v("already", "Already", "Already"), v("yet", "Yet", "Yet"), v("just", "Just", "Just")],
    PAST_PERFECT: forms(),
    USED_TO: forms(),
    BE_USED_TO_GET_USED_TO: [v("be_used_to", "Be used to + іменник / -ing", "Be used to + noun / -ing"), v("get_used_to", "Get used to + іменник / -ing", "Get used to + noun / -ing")],
    SECOND_CONDITIONAL: [v("positive", "Уявна умова і результат", "Imaginary condition: if + past, would"), v("negative", "Заперечна умова / результат", "Negative second conditional"), v("were", "If I were you", "If I were you — advice")],
    THIRD_CONDITIONAL: [v("positive", "Нереалізована умова в минулому", "Past counterfactual: if + past perfect, would have"), v("negative", "Заперечна умова / результат", "Negative third conditional")],
    WISH_PAST_PAST_PERFECT: [v("present", "Wish + Past — теперішнє", "Wish + past — unreal present"), v("past", "Wish + Past Perfect — минуле", "Wish + past perfect — past regret")],
    MODAL_PERFECTS: [v("should_have", "Should have + V3", "Should have + past participle"), v("could_have", "Could have + V3", "Could have + past participle")],
    GERUND_VS_INFINITIVE: [v("gerund", "Дієслово + -ing", "Verb followed by -ing"), v("infinitive", "Дієслово + to-infinitive", "Verb followed by to-infinitive"), v("meaning", "Зміна значення: remember / stop…", "Meaning changes with -ing vs to, e.g. remember or stop")],
    PASSIVE_VOICE_ALL_TENSES: [v("present", "Present Simple Passive", "Present Simple Passive"), v("past", "Past Simple Passive", "Past Simple Passive"), v("future", "Future Passive", "Future Passive"), v("perfect", "Present Perfect Passive", "Present Perfect Passive"), v("modal", "Модальне дієслово + be + V3", "Modal + be + past participle")],
    GET_PAST_PARTICIPLE: [v("event", "Get-passive: подія", "Get-passive describing an event"), v("negative", "Get-passive: заперечення", "Negative get-passive")],
    REPORTED_SPEECH: [v("statement", "Передавання твердження", "Reporting a statement with appropriate tense backshift"), v("command", "Передавання прохання / наказу", "Reporting a request or command with told/asked + object + to")],
    QUESTION_TAGS: [v("positive_statement", "Ствердження + заперечний хвостик", "Positive statement + negative tag"), v("negative_statement", "Заперечення + стверджувальний хвостик", "Negative statement + positive tag")],
    TOO_ENOUGH_SO_SUCH: [v("too", "Too + прикметник", "Too + adjective"), v("enough", "Прикметник + enough", "Adjective + enough"), v("so", "So + прикметник", "So + adjective"), v("such", "Such + іменникова група", "Such + noun phrase")],
    RELATIVE_CLAUSES: [v("who", "Who — люди", "Who — people"), v("which", "Which — речі", "Which — things"), v("that", "That — уточнення", "That — defining relative clause"), v("where", "Where — місце", "Where — place"), v("non_defining", "Додаткова інформація з комами", "Non-defining relative clause with commas")],
    REFLEXIVE_PRONOUNS: [v("singular", "Myself / yourself / himself / herself…", "Singular reflexive pronouns"), v("plural", "Ourselves / yourselves / themselves", "Plural reflexive pronouns")],
    ADVERBS_OF_MANNER: [v("ly", "Прислівники на -ly", "Regular -ly adverbs of manner"), v("irregular", "Неправильні форми: well / fast / hard", "Irregular adverbs: well / fast / hard")],
    IN_ORDER_TO_SO_THAT: [v("in_order_to", "In order to + дієслово", "In order to + verb"), v("so_that", "So that + речення", "So that + clause")],
    MODALS_OF_PROBABILITY: [v("must", "Must — упевнений висновок", "Must — strong positive deduction"), v("might", "Might / may / could — можливість", "Might / may / could — possibility"), v("cant", "Can't — неможливість", "Can't — strong negative deduction")],
    BE_SUPPOSED_TO: forms(),
    LET_MAKE_ALLOW: [v("let", "Let + додаток + дієслово", "Let + object + bare infinitive"), v("make", "Make + додаток + дієслово", "Make + object + bare infinitive"), v("allow", "Allow + додаток + to", "Allow + object + to-infinitive")],
    REPORTED_QUESTIONS: [v("wh", "Непряме wh-запитання", "Reported wh-question with statement word order"), v("yes_no", "Непряме запитання з if / whether", "Reported yes/no question with if / whether")],
    CAUSATIVE_HAVE_GET: [v("have", "Have something done", "Have + object + past participle"), v("get", "Get something done", "Get + object + past participle")],
    EACH_OTHER_ONE_ANOTHER: [v("each_other", "Each other", "Each other"), v("one_another", "One another", "One another")],
    SO_DO_I_NEITHER_DO_I: [v("so", "So + допоміжне дієслово + підмет", "Positive agreement: so + auxiliary + subject"), v("neither", "Neither + допоміжне дієслово + підмет", "Negative agreement: neither + auxiliary + subject")],
    ENOUGH_TOO_MUCH_MANY: [v("enough", "Enough + іменник", "Enough + noun"), v("too_much", "Too much + незлічуваний іменник", "Too much + uncountable noun"), v("too_many", "Too many + злічуваний іменник", "Too many + countable noun")],
    CLEFT_SENTENCES: [v("it", "It is / was … that …", "It-cleft"), v("what", "What … is …", "What-cleft")],
    MIXED_CONDITIONALS: [v("past_present", "Минула умова → теперішній результат", "Past condition → present result"), v("present_past", "Теперішня умова → минулий результат", "Present condition → past result")],
    THIRD_CONDITIONAL_VARIATIONS: [v("could", "Could have у результаті", "Third conditional with could have"), v("might", "Might have у результаті", "Third conditional with might have")],
    ADV_PASSIVES_REPORTING_VERBS: [v("impersonal", "It is said / believed that…", "Impersonal reporting passive: it is said/believed that"), v("personal", "He is said / believed to…", "Personal reporting passive: subject + is said/believed + to")],
    PARTICIPLE_CLAUSES: [v("active", "Активна частина на -ing", "Active -ing participle clause"), v("passive", "Пасивна частина з V3", "Passive past-participle clause")],
    REDUCED_RELATIVE_CLAUSES: [v("active", "Скорочення до -ing", "Active relative clause reduced to -ing"), v("passive", "Скорочення до V3", "Passive relative clause reduced to a past participle")],
    COMPLEX_PREPOSITIONS: [v("due_to", "Due to", "Due to"), v("thanks_to", "Thanks to", "Thanks to"), v("instead_of", "Instead of", "Instead of")],
    DESPITE_IN_SPITE_OF_ING: [v("despite", "Despite + іменник / -ing", "Despite + noun / -ing"), v("in_spite_of", "In spite of + іменник / -ing", "In spite of + noun / -ing")],
    WOULD_RATHER_PREFER: [v("rather", "Would rather + дієслово", "Would rather + bare infinitive"), v("prefer", "Would prefer to + дієслово", "Would prefer to + infinitive")],
    HAD_BETTER: [v("positive", "Had better + дієслово", "Had better + bare infinitive"), v("negative", "Had better not + дієслово", "Had better not + bare infinitive")],
    ADVANCED_MODALS_OF_DEDUCTION: [v("must_have", "Must have + V3", "Must have + past participle — past deduction"), v("might_have", "Might have + V3", "Might have + past participle — past possibility"), v("cant_have", "Can't have + V3", "Can't have + past participle — past impossibility")],
    COMPLEX_NOUN_PHRASES: [v("noun_modifier", "Іменник як означення", "Noun used as a premodifier"), v("postmodifier", "Уточнення після іменника", "Noun phrase with a prepositional postmodifier")],
    INDIRECT_SPEECH_QUESTION_FORMS: [v("wh", "Ввічливе wh-запитання", "Polite embedded wh-question, e.g. Could you tell me where…"), v("yes_no", "Ввічливе запитання з if / whether", "Polite embedded yes/no question, e.g. I was wondering if…")],
    PREP_DIRECTION: [v("to", "To — напрямок", "To — destination"), v("into", "Into — всередину", "Into — movement inside"), v("out_of", "Out of — назовні", "Out of — movement outside"), v("across", "Across — через поверхню", "Across — movement over a surface"), v("through", "Through — крізь", "Through — movement within and out")],
    CORRELATIVE_CONJUNCTIONS: [v("either_or", "Either … or …", "Either … or …"), v("neither_nor", "Neither … nor …", "Neither … nor …"), v("both_and", "Both … and …", "Both … and …")],
}).map(([rule, variants]) => [rule, Object.freeze(variants)])));

const EMPTY = Object.freeze([]);
export const getGrammarVariants = (rule) => GRAMMAR_VARIANTS[rule] || EMPTY;
export const getGrammarVariant = (rule, id) => getGrammarVariants(rule).find((variant) => variant.id === id);
export const grammarVariantLabel = (rule, id, locale = "uk-UA") => {
    const variant = getGrammarVariant(rule, id);
    return variant?.[String(locale).startsWith("uk") ? "uk" : "en"] || "";
};

export function grammarVariantEvidenceFits(rule, id, fragment) {
    if (!getGrammarVariant(rule, id) || typeof fragment !== "string" || !fragment.trim()) return false;
    const words = fragment.toLowerCase().match(/[a-z]+/g) || [];
    if (rule === "DEMONSTRATIVES") return words.includes(id);
    if (rule === "ARTICLES" && id === "indefinite") return words.includes("a") || words.includes("an");
    if (rule === "ARTICLES" && id === "definite") return words.includes("the");
    // The remaining parts need a contextual judgment in addition to the quoted evidence.
    return true;
}

export function normalizeGrammarVariants(items, rule) {
    const result = new Map();
    for (const item of Array.isArray(items) ? items.slice(0, 12) : []) {
        if (typeof item?.id !== "string" || !/^[a-z][a-z0-9_]{0,59}$/.test(item.id) || !["correct", "incorrect"].includes(item.outcome)
            || (rule && !getGrammarVariant(rule, item.id))) continue;
        const prior = result.get(item.id);
        result.set(item.id, {id: item.id, outcome: prior?.outcome === "incorrect" ? "incorrect" : item.outcome});
    }
    return [...result.values()].sort((a, b) => a.id.localeCompare(b.id));
}
