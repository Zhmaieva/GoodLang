import {normalizeSentenceFormatting} from "../../shared/sentenceFormatting.mjs";
import {OPENAI_EVALUATION_MODEL, OPENAI_EVALUATION_REASONING_EFFORT} from "./assessmentSettings.js";
import {measureAssessmentStage} from "./assessmentTiming.js";
import {backgroundTasks} from "./backgroundTasks.js";
// console.js (Node 18+, console app)
import "../config/env.js";
import {getOpenAIClient} from "./openaiClient.js";
import {recordTranslationRejection} from "./translationRejections.js";
import {GrammarRule, LEVEL_RULES, RULE_LABELS} from "./rules.js";
import {ALL_RULES_SAMPLES} from "./allRulesSamples.js";
import {isVocabularyArticle, isVocabularyExcluded} from "../../shared/vocabularyWords.mjs";
import {normalizeVocabularyLevel, vocabularyLevelMetadata, VOCABULARY_LEVEL_GUIDANCE} from "../../shared/vocabularyLevels.mjs";
import {selectPracticalGrammar} from "../../shared/grammarPriorities.mjs";
import {findVocabularyRecord, legacyVocabularyTargetCorrection} from "../../shared/vocabularyRecords.mjs";
import {VOCABULARY_USAGE_GUIDANCE, isCompatibleVocabularyUse, sameVocabularyUsageFamily, vocabularyUsageFamily, vocabularyDictionaryCandidates} from "../../shared/vocabularyUsage.mjs";
import {getGrammarVariant, getGrammarVariants, grammarVariantEvidenceFits} from "../../shared/grammarVariants.mjs";
import {vocabularyDictionary, dictionaryLocale} from "./vocabularyDictionary.js";
import {getApprovedTranslationSample, getVerifiedTranslationSample} from "./generatedSentenceCache.js";
import {localExampleAssessment, practiceAssessmentCache} from "./practiceAssessmentCache.js";
import {hasVocabularyLevelAssessment} from "../../shared/vocabularyLevels.mjs";
import {normalizeApprovedExampleEvidence, expandDictionarySense} from "./approvedExampleEvidence.js";

export const OPENAI_RUNTIME_MODEL = process.env.OPENAI_RUNTIME_MODEL || "gpt-5.4-mini";
export const OPENAI_QUICK_CHECK_MODEL = process.env.OPENAI_QUICK_CHECK_MODEL || "gpt-5.4-nano";
export {OPENAI_EVALUATION_MODEL} from "./assessmentSettings.js";

const languagesMap = {
    "Ukrainian": "ua",
    "English": "en",
}

const ALL_PROJECT_RULES = Object.freeze(Object.values(GrammarRule));
const PROJECT_RULE_SET = new Set(ALL_PROJECT_RULES);

function normalizeRuleList(rules = [], fallbackRules = []) {
    const normalized = [];
    for (const rule of [...(Array.isArray(rules) ? rules : []), ...(Array.isArray(fallbackRules) ? fallbackRules : [])]) {
        const ruleId = String(rule ?? "").trim();
        if (!ruleId || !PROJECT_RULE_SET.has(ruleId) || normalized.includes(ruleId)) continue;
        normalized.push(ruleId);
    }
    return normalized;
}

function formatRulesForPrompt(rules = ALL_PROJECT_RULES, fallbackRules = ALL_PROJECT_RULES, includeVariants = false) {
    return normalizeRuleList(rules, fallbackRules)
        .map((rule) => `${rule}: ${RULE_LABELS[rule] ?? rule}${includeVariants
            ? ` [parts: ${getGrammarVariants(rule).map(({id}) => id).join(", ")}]` : ""}`)
        .join("\n");
}

function parseJsonObject(text) {
    try {
        const parsed = JSON.parse(text);
        return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch {
        return {};
    }
}

function neutralizeTutorTip(text = "", targetLocale = "uk-UA") {
    const safeText = String(text ?? "").trim();
    const safeLocale = String(targetLocale ?? "").toLowerCase();

    if (!safeText || !safeLocale.startsWith("uk")) return safeText;

    return safeText
        .replace(/Добре побудував(?:ла)? ([^.]+)\./gi, "Конструкцію $1 побудовано добре.")
        .replace(/Ти добре побудував(?:ла)?/gi, "Добре побудовано")
        .replace(/Ти побудував(?:ла)?/gi, "Побудовано")
        .replace(/Ти використав(?:ла)?/gi, "Використано")
        .replace(/Ти написав(?:ла)?/gi, "Написано")
        .replace(/Ти зробив(?:ла)?/gi, "Зроблено")
        .replace(/Ти виправив(?:ла)?/gi, "Виправлено")
        .replace(/Просто виправ/gi, "Варто лише виправити")
        .replace(/Виправ дрібні помилки/gi, "Варто виправити дрібні помилки")
        .replace(/(?:^|\s*)Усе речення має звучати так\.?$/gi, "")
        .replace(/(?:^|\s*)Все речення має звучати так\.?$/gi, "")
        .replace(/(?:^|\s*)Повне речення має звучати так\.?$/gi, "")
        .replace(/(?:^|\s*)Правильне речення має звучати так\.?$/gi, "")
        .replace(/(?:^|\s*)Усе речення повинно звучати так\.?$/gi, "")
        .replace(/(?:^|\s*)Все речення повинно звучати так\.?$/gi, "")
        .replace(/\s+/g, " ")
        .trim();
}

function normalizeGeneratedRules(modelRules = [], targetRules = [], allRules = ALL_PROJECT_RULES) {
    const allowed = new Set(normalizeRuleList(allRules, ALL_PROJECT_RULES));
    const out = [];
    const add = (rule) => {
        const ruleId = String(rule ?? "").trim();
        if (!ruleId || !allowed.has(ruleId) || out.includes(ruleId)) return;
        out.push(ruleId);
    };

    for (const rule of targetRules) add(rule);
    for (const rule of Array.isArray(modelRules) ? modelRules : []) add(rule);

    return out;
}

function normalizeOptions(options = [], correct = "") {
    const cleaned = [];
    for (const opt of Array.isArray(options) ? options : []) {
        const value = String(opt ?? "").trim();
        if (cleaned.includes(value)) continue;
        cleaned.push(value);
    }

    const correctValue = String(correct ?? "").trim();
    if (correctValue && !cleaned.includes(correctValue)) cleaned.unshift(correctValue);

    return cleaned.slice(0, 5);
}

function buildJsonResponseRequest({
    input,
    temperature = 0.2,
    model = OPENAI_RUNTIME_MODEL,
    reasoningEffort = "low",
}) {
    const useReasoningConfig = String(model).startsWith("gpt-5");
    return {
        model,
        ...(useReasoningConfig
            ? { reasoning: { effort: reasoningEffort } }
            : { temperature }),
        text: { format: { type: "json_object" } },
        input,
    };
}

function getGenerationLanguageProfile(level) {
    const normalizedLevel = String(level ?? "").trim().toUpperCase();

    if (["B2", "C1", "C2", "ADVANCED"].includes(normalizedLevel)) {
        return `ADVANCED_FLUENT:
- Use fluent, contemporary adult English with a predominantly B2-C1 lexical range and occasional natural C2 vocabulary.
- Require at least one meaningful lexical challenge: a precise verb, nuanced adjective, abstract noun, strong collocation, phrasal verb, or idiomatic expression.
- Prefer realistic professional, social, cultural, academic, or public-life situations over generic textbook scenarios.
- Make the expected English translations sound genuinely native and idiomatic rather than like literal word-for-word translations.
- When the source meaning supports it, include at least one idiomatic or strongly collocational translation among the accepted answers.
- Keep every answer natural and broadly useful; avoid obscure, archaic, literary, or needlessly ornate vocabulary.`;
    }

    if (["A2", "B1", "INTERMEDIATE"].includes(normalizedLevel)) {
        return `INTERMEDIATE_REAL_WORLD:
- Use practical A2-B2 vocabulary from realistic adult life, work, travel, relationships, services, news, and everyday problem-solving.
- Make the lexical demand noticeably richer than beginner material, normally including a useful B1-B2 word, phrasal verb, or common collocation.
- Prefer specific, natural verbs and nouns over repetitive textbook words such as do, make, go, good, bad, thing, and nice when a common real-world alternative fits.
- Expected translations should sound like normal contemporary English and may use common idiomatic phrasing, but must remain accessible to an intermediate learner.
- Avoid both childlike examples and rare advanced vocabulary.`;
    }

    return `BEGINNER_FOUNDATION:
- Use common, concrete, high-frequency A1-A2 vocabulary and straightforward everyday situations.
- Keep the lexical load simple enough that the requested grammar remains the main challenge.
- Prefer direct, natural English and avoid unnecessary idioms or rare words.`;
}

function getSentenceLengthGuidance(level) {
    const normalizedLevel = String(level ?? "").trim().toUpperCase();

    if (["B2", "C1", "C2", "ADVANCED"].includes(normalizedLevel)) {
        return `- Keep the sentence compact: usually 10-18 words, and never more than 24 words.
- Use one main idea and normally one independent clause. Use a second clause only when PRIMARY_RULE requires it.
- Include at most one meaningful lexical challenge; do not turn the sentence into a vocabulary exercise.
- Prefer a short, clear sentence over a sophisticated or multi-part sentence.`;
    }

    if (["A2", "B1", "INTERMEDIATE"].includes(normalizedLevel)) {
        return `- Keep the sentence short: usually 8-15 words, and never more than 20 words.
- Use one clear main idea and normally one clause. Add a second clause only when PRIMARY_RULE requires it.
- Use simple sentence structure; vocabulary level may be appropriate, but syntax must stay easy to process.`;
    }

    return `- Keep the sentence very short: usually 5-12 words, and never more than 16 words.
- Use one clear idea and one simple clause whenever the grammar rule allows it.
- Do not add extra details, clauses, contrast, or explanation just to make the sentence interesting.`;
}

const INTERMEDIATE_DIVERSITY_CONTEXTS = Object.freeze([
    "a disrupted journey or last-minute change of plans",
    "a realistic workplace handover, deadline, or misunderstanding",
    "a housing, repair, neighbour, or local-service problem",
    "an online purchase, subscription, refund, or customer-service exchange",
    "a social commitment where expectations unexpectedly change",
    "a practical financial choice involving a trade-off",
    "a community event, course, appointment, or public service",
    "a technology problem affecting ordinary daily life",
]);

const ADVANCED_DIVERSITY_CONTEXTS = Object.freeze([
    "a delicate workplace negotiation with competing priorities",
    "an ethical or reputational dilemma in research, media, or technology",
    "a public-policy decision with an unintended consequence",
    "a nuanced disagreement about evidence, responsibility, or fairness",
    "a cultural assumption that causes a subtle misunderstanding",
    "a strategic decision made with incomplete information",
    "a professional setback that forces an unexpected compromise",
    "a privacy, sustainability, or institutional-trust issue",
]);

const BEGINNER_DIVERSITY_CONTEXTS = Object.freeze([
    "an everyday errand with a small unexpected problem",
    "a simple plan involving friends or family",
    "a journey, meal, purchase, appointment, or household task",
    "a clear change between an original plan and what happened",
]);

const DIVERSITY_STRUCTURES = Object.freeze([
    "Build the meaning around a contrast or concession, not a flat statement.",
    "Use a cause-and-consequence relationship with a concrete outcome.",
    "Include an expectation followed by a believable reversal.",
    "Frame the event through reported information or another person's perspective.",
    "Use a decision, obstacle, and practical consequence in one compact sentence.",
    "Make timing or sequence essential to understanding the situation.",
]);

const DIVERSITY_PERSPECTIVES = Object.freeze([
    "Use an individual speaker without a generic personal name.",
    "Use a team, organisation, household, or community as the subject.",
    "Use a specific role such as a tenant, editor, colleague, passenger, or researcher.",
    "Use an impersonal or passive perspective when the target grammar allows it.",
]);

let generationDiversitySequence = Math.floor(Math.random() * 10000);

function getGenerationDiversityBrief(level) {
    const normalizedLevel = String(level ?? "").trim().toUpperCase();
    const contexts = ["B2", "C1", "C2", "ADVANCED"].includes(normalizedLevel)
        ? ADVANCED_DIVERSITY_CONTEXTS
        : ["A2", "B1", "INTERMEDIATE"].includes(normalizedLevel)
            ? INTERMEDIATE_DIVERSITY_CONTEXTS
            : BEGINNER_DIVERSITY_CONTEXTS;
    const sequence = generationDiversitySequence++;

    return {
        id: sequence,
        text: [
            `Scenario direction: ${contexts[sequence % contexts.length]}.`,
            DIVERSITY_STRUCTURES[(sequence * 5 + 1) % DIVERSITY_STRUCTURES.length],
            DIVERSITY_PERSPECTIVES[(sequence * 7 + 2) % DIVERSITY_PERSPECTIVES.length],
        ].join("\n"),
    };
}

// Hash function to convert any string/number into a good 32-bit seed
function xmur3(str) {
    for (var i = 0, h = 1779033703 ^ str.length; i < str.length; i++)
        h = Math.imul(h ^ str.charCodeAt(i), 3432918353),
            h = (h << 13) | (h >>> 19);
    return function() {
        h = Math.imul(h ^ (h >>> 16), 2246822507);
        h = Math.imul(h ^ (h >>> 13), 3266489909);
        return (h ^= h >>> 16) >>> 0;
    };
}

// Stronger seeded RNG (sfc32)
function sfc32(a, b, c, d) {
    return function() {
        a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
        var t = (a + b) | 0;
        a = b ^ (b >>> 9);
        b = (c + (c << 3)) | 0;
        c = (c << 21) | (c >>> 11);
        d = (d + 1) | 0;
        t = (t + d) | 0;
        c = (c + t) | 0;
        return (t >>> 0) / 4294967296;
    };
}

// Shuffle using string or number seed
export function shuffleBySeed(array, seedInput) {
    try {
        const seedStr = String(seedInput);
        const seedFn = xmur3(seedStr);
        const rand = sfc32(seedFn(), seedFn(), seedFn(), seedFn());
        const arr = [...array];

        for (let i = arr.length - 1; i > 0; i--) {
            const j = Math.floor(rand() * (i + 1));
            [arr[i], arr[j]] = [arr[j], arr[i]];
        }
        return arr;
    } catch (e) {
        throw e;
    }
}

export function randomRule(level, random = Math.random) {
    const values = LEVEL_RULES[level] || LEVEL_RULES.A1;
    return selectPracticalGrammar(values.map((rule) => ({rule})), {random})?.rule;
}

export const clearText = (text) => text?.toLowerCase()
    .split('.').join('')
    .split('’').join('\'')
    .split(',').join('')

    .split('wouldn\'t').join('would not')
    .split('wouldnt').join('would not')

    .split(' won\'t ').join(' will not ')
    .split(' wont ').join(' will not ')

    .split('couldn\'t').join('could not')
    .split('couldnt').join('could not')

    .split(' arent ').join(' are not ')
    .split('aren\'t').join('are not')

    .split(' isnt ').join(' is not ')
    .split('isn\'t').join('is not')

    .split(' werent ').join(' were not ')
    .split('weren\'t').join('were not')

    .split('wasnt').join('was not')
    .split('wasn\'t').join('was not')

    .split(' doesnt ').join(' does not ')
    .split('doesn\'t').join('does not')

    .split('didnt').join('did not')
    .split('didn\'t').join('did not')

    .split(' hasnt ').join(' has not ')
    .split('hasn\'t').join('has not')

    .split(' havent ').join(' have not ')
    .split('haven\'t').join('have not')

    .split(' cant ').join(' can not ')
    .split('can\'t').join('can not');

export function preEvaluate({
                                      rules = [],
                                      userEnglish = "",                // learner's translation attempt (English)
                                      textToTranslateOriginal = ""
                                  }) {
    const targetRule = rules[0];
    const languageCode = languagesMap["Ukrainian"];
    const targetSample = ALL_RULES_SAMPLES[targetRule].find(x => x[languageCode] === textToTranslateOriginal || Array.isArray(x[languageCode]) && x[languageCode].find(xx => xx === textToTranslateOriginal));
    const validTranslation = Array.isArray(targetSample[languagesMap["English"]])
        ? targetSample[languagesMap["English"]].find((expectedTranslation) => {
            return clearText(expectedTranslation) === clearText(userEnglish);
        })
        : clearText(targetSample[languagesMap["English"]]) === clearText(userEnglish);

    const result = !!validTranslation;

    return {
        answer_is_correct: result,
        scores: rules.map(() => (result ? 1 : 0)),
        hint: targetSample.hint || '',
        sampleTranslation: Array.isArray(targetSample[languagesMap["English"]])
            ? targetSample[languagesMap["English"]][0] : targetSample[languagesMap["English"]]
    };
}

function containsVocabularyFragment(text, fragment) {
    const source = String(text).toLowerCase().replace(/[’‘]/g, "'");
    const value = String(fragment ?? "").trim().toLowerCase().replace(/[’‘]/g, "'");
    if (!value) return false;
    for (let index = source.indexOf(value); index >= 0; index = source.indexOf(value, index + 1)) {
        if (!/[\p{L}\p{N}'-]/u.test(source[index - 1] || "") && !/[\p{L}\p{N}'-]/u.test(source[index + value.length] || "")) return true;
    }
    return false;
}

async function checkTranslationSample(input) {
    const outcome = await checkTranslationSampleWithAI(input);
    if (outcome.verdict === "ok") {
        if (outcome.evidence.exampleEvidence) await vocabularyDictionary.observe(outcome.evidence.exampleEvidence.flatMap((item) => item.usedWords), input.locale);
        return outcome.evidence;
    }
    await recordTranslationRejection({locale: input.locale, text: input.text, context: input.context, en: input.en, focus: input.focus,
        ...(input.focus === "word" ? {target: input.target} : {rule: input.rule}), verdict: outcome.verdict, reason: outcome.reason});
    return false;
}

async function checkTranslationSampleWithAI({ locale, text, context, en, focus, rule, variant, target, requestedTarget }) {
    const dictionary = (await vocabularyDictionary.forWords(vocabularyDictionaryCandidates(en.join(" ")))).filter((entry) => entry.meaning);
    const response = await getOpenAIClient().responses.create(buildJsonResponseRequest({
        model: OPENAI_RUNTIME_MODEL,
        reasoningEffort: "medium",
        input: [
            {
                role: "system",
                content: [{
                    type: "input_text",
                    text: `Review a translation exercise. First judge the source on its own, with only the learner's context.
It must sound like ordinary native speech as written. Reject wording that needs repair to sound natural,
even if grammatical and understandable: calques, forced phrasing, or material ambiguity. Do not reject
merely for a stylistic preference. Then check that every English example is natural and conveys the same
meaning, without adding, removing, or changing an idea. Both languages may use different constructions.
The learner sees context in locale, never in English. If context is present, return "context" as the same
brief situation naturally written in locale; translate it if needed without adding clues or changing meaning.
${focus === "word" ? `${VOCABULARY_USAGE_GUIDANCE}
Check that every English example naturally uses the target headword or its grammatical inflection within
that related meaning family. Do not require the definition's exact scene or object. A different word containing the same root
does not count: "overslept" is a form of "oversleep", not "sleep". Do not accept a synonym as use of the target.
When requestedTarget is supplied, the corrected target must preserve its intended meaning; do not replace
the meaning with an unrelated ordinary sense of the old word. There is no target grammar.
Reject a person's given name or surname as a vocabulary target; ordinary common-word senses remain valid.
Also return targetUses, one item per English example in the same order: {word,fragment}. word is the actual
dictionary headword used, and fragment quotes its exact surface form in that example. For a single-word
headword quote only its inflected word, not the whole answer. Reject if it is not the target headword.`
    : `Check the English examples use the target grammar${variant ? " and its specified target part" : ""}; no particular vocabulary is required.`}
Return JSON with a short "reason" followed by "verdict" set to "ok" or "reject"${focus === "word" ? ', and "targetUses" as [{"word":string,"fragment":string}]' : ""}.
For approved examples also return exampleEvidence, one entry per English example in the same order:
{grammarChecks:[{rule,variantId,outcome:"correct",fragment}],usedWords:[{word,meaning,fragment,translation?,level?}]}.
Quote actual English fragments. Include confidently demonstrated grammar parts and real dictionary headwords;
exclude names, articles, absent words and guesses. Do not infer unused parts of a rule.
For senses already in dictionary, copy the English meaning; generate translation and level only when their
known flags are false. A fully known sense can instead use {dictionarySense: number, fragment} without
repeating its word, definition, translation or level. For new senses give a short English meaning,
native translation and lexical CEFR level.
${VOCABULARY_LEVEL_GUIDANCE}
Grammar rule/part IDs:
${formatRulesForPrompt(ALL_PROJECT_RULES, ALL_PROJECT_RULES, true)}`,
                }],
            },
            {
                role: "user",
                content: [{ type: "input_text", text: JSON.stringify({ locale, text, context, en,
                    dictionary: dictionary.map((entry, sense) => ({sense, word: entry.word, meaning: entry.meaning,
                        translationKnown: Boolean(vocabularyDictionary.translation(entry, locale)), levelKnown: hasVocabularyLevelAssessment(entry)})),
                    ...(focus === "word" ? { target, ...(requestedTarget && {requestedTarget}) }
                        : { rule: RULE_LABELS[rule] ?? rule, ...(variant && {variant: {id: variant.id, instruction: variant.instruction}}) }),
                }) }],
            },
        ],
    }));
    const { verdict, reason, targetUses, exampleEvidence, context: localizedContext } = parseJsonObject(response.output_text);
    const contextValid = !context || (typeof localizedContext === "string" && localizedContext.trim()
        && localizedContext.trim().length <= 160);
    const verifiedTarget = focus !== "word" || (Array.isArray(targetUses) && targetUses.length === en.length
        && targetUses.every((use, index) => String(use?.word ?? "").trim().toLowerCase() === target.word.toLowerCase()
            && typeof use.fragment === "string" && containsVocabularyFragment(en[index], use.fragment)
            && isCompatibleVocabularyUse(target, use.fragment)
            && (target.word.includes(" ") || /^[a-z]+(?:['’‘-][a-z]+)*$/i.test(use.fragment.trim()))));
    if (verdict === "ok" && verifiedTarget && contextValid) {
        const evidence = normalizeApprovedExampleEvidence(Array.isArray(exampleEvidence) ? exampleEvidence.map((item) => ({...item,
            usedWords: (Array.isArray(item?.usedWords) ? item.usedWords : []).map((word) => expandDictionarySense(word, dictionary, locale))})) : undefined, en);
        return {verdict: "ok", evidence: {...(context && {context: localizedContext.trim()}), targetUses: focus === "word" ? targetUses : undefined, ...(evidence && {exampleEvidence: evidence})}};
    }
    return {verdict: verdict === "reject" ? "reject" : "invalid",
        reason: verdict === "ok" && !verifiedTarget ? "The examples do not provide verified uses of the target headword."
            : typeof reason === "string" && reason.trim() ? reason.trim() : "Quality check returned no reason."};
}

export async function generateTranslationSample({
    targetRules = [],
    level = null,
    targetLocale = "uk-UA",
    model = OPENAI_RUNTIME_MODEL,
    avoidSentence = "",
    vocabularyWord = null,
    practice = null,
}) {
    const focus = practice?.focus === "word" ? "word" : "grammar";
    const primaryRule = focus === "grammar" ? normalizeRuleList(targetRules)[0] : null;
    const variant = focus === "grammar" ? getGrammarVariant(primaryRule, practice?.variantId) : null;
    const requestedTarget = focus === "word"
        ? { word: practice.target?.word || vocabularyWord, meaning: practice.target?.meaning } : null;
    const sourceLocale = !targetLocale || String(targetLocale).toLowerCase() === "null"
        ? "uk-UA"
        : String(targetLocale).trim();
    const repairedTarget = focus === "word" ? repairLegacyPracticeTarget(practice.target, sourceLocale) : null;
    const target = repairedTarget ? {word: repairedTarget.word, meaning: repairedTarget.meaning} : requestedTarget;
    if (focus === "grammar" && !primaryRule) throw new Error("targetRules required");
    if (focus === "word" && !target?.word) throw new Error("target word required");
    if (focus === "word" && isVocabularyExcluded(target)) {
        throw Object.assign(new Error("This target is not suitable for vocabulary practice."), {code: "AI_PRACTICE_PAIR"});
    }

    const systemPrompt = `
Create one translation exercise with one target.
${focus === "word"
    ? `${VOCABULARY_USAGE_GUIDANCE}
Practice TARGET_WORD within the related meaning family identified by TARGET_MEANING.
Choose a fresh, short situation with different people, actions or objects instead of replaying the old example.
Prefer the most ordinary use where the target is natural; for lie meaning rest, a person resting in bed is suitable.
For physical lie, prefer resting or lying down over static object locations that normally use be.
First check TARGET_WORD and TARGET_MEANING agree. If an old record pairs the wrong word with the intended
meaning, return a corrected target headword for that same intended meaning, and use it in the answer.
Personal names are not vocabulary targets; return {"incompatible":true} for a person's name.
For example, TARGET_WORD "sleep" with meaning "oversleep; sleep longer than intended" must be corrected to
"oversleep", whose past form is "overslept". Never invent a sense of "sleep" meaning "oversleep".
Choose a situation that naturally uses the target itself. For oversleep, practice waking up late, such as
"I overslept." Do not force it into "I overslept an alarm"; not hearing an alarm calls for "sleep through".
If the target is already coherent, keep its word and meaning unchanged. If the intended word is ambiguous,
return {"incompatible":true}. Use simple surrounding grammar; do not impose a grammar target.`
    : "The English answer must demonstrate TARGET_GRAMMAR. Choose ordinary vocabulary freely; there is no target word. The learner separately sees the grammar instruction."}
Think of an everyday situation for that target. Express it as a short, natural sentence in SOURCE_LANGUAGE,
then give an English translation satisfying the target. Standalone sentences have no leading dialogue dash;
keep dialogue markers only for multiple speaker turns. Each version must sound
natural independently; they may use different constructions. Do not transfer English word order or phrasing
into the source, or add ability, emphasis, reasons, or other meaning just to fit the target.
Use vocabulary appropriate for LEVEL. One everyday idea is enough; keep it as short as its meaning allows,
with no minimum length. Add another clause only when the target needs it. If a situation forces awkward
wording, choose another situation; return {"incompatible":true} if no natural exercise is possible.
For light variety, occasionally switch between familiar topics such as work, relationships, travel, hobbies,
or culture, when the target fits naturally. Topic variety is optional: naturalness, brevity, and the target
take priority. Skip a topic rather than add length or forced phrasing just to include it.
PREVIOUS_SENTENCE and RECENT_SENTENCES are exclusions, not formatting examples. Do not closely repeat them. If needed, add one short situation as
"context" entirely in SOURCE_LANGUAGE (the learner's native language), never English, to clarify meaning. Keep instructions, grammar labels, and untranslated
English out of the source. The source need not rule out other valid English translations.
Return JSON only: {"text":string,"en":string[],"context"?:string${focus === "grammar" ? ',"hint":string' : ',"target":{"word":string,"meaning":string,"translation":string,"level":string}'}}.
"text" is the source. "en" contains one natural translation meeting the single target; add a second only
if equally natural and equivalent in meaning.
${focus === "word" ? '"target" contains the validated dictionary headword, its precise English meaning, a short translation of that meaning in SOURCE_LANGUAGE, and its CEFR level. A corrected word must preserve the requested intended meaning, not silently change it.\n' + VOCABULARY_LEVEL_GUIDANCE : ""}
${focus === "grammar"
    ? '"hint" is a short grammar hint in SOURCE_LANGUAGE. Explain the relevant rule or construction for this sentence; a compact English formula is allowed. Do not give the full English translation or vocabulary clues. The hint is shown only when the learner requests it.'
    : "Do not provide a hint for a vocabulary exercise."}
`;

    const userPrompt = `
${focus === "word" ? `TARGET_WORD: ${JSON.stringify(target.word)}
TARGET_MEANING: ${JSON.stringify(target.meaning)}` : `TARGET_GRAMMAR: ${primaryRule} — ${RULE_LABELS[primaryRule] ?? primaryRule}`}
${variant ? `TARGET_PART: ${variant.id} — ${variant.instruction}\nDemonstrate this part in one short, natural translation; other parts are optional.` : ""}
SOURCE_LANGUAGE: ${sourceLocale}
LEVEL: ${level || "(not specified)"}
PREVIOUS_SENTENCE: ${avoidSentence ? JSON.stringify(normalizeSentenceFormatting(String(avoidSentence))) : "(none)"}
${practice ? `RECENT_SENTENCES: ${JSON.stringify(practice.recentSentences.map(normalizeSentenceFormatting))}` : ""}
`;

    const resp = await getOpenAIClient().responses.create(buildJsonResponseRequest({
        model,
        temperature: 0.45,
        input: [
            { role: "system", content: [{ type: "input_text", text: systemPrompt }] },
            { role: "user", content: [{ type: "input_text", text: userPrompt }] },
        ],
    }));

    const parsed = parseJsonObject(resp.output_text);
    if (parsed.incompatible === true) {
        throw Object.assign(new Error("No natural exercise was found for this target."), { code: "AI_PRACTICE_PAIR" });
    }
    const text = normalizeSentenceFormatting(String(parsed.text ?? "").trim());
    const enRaw = Array.isArray(parsed.en) ? parsed.en : [parsed.en];
    const en = enRaw.map((x) => normalizeSentenceFormatting(String(x ?? "").trim())).filter(Boolean).slice(0, 2);

    if (!text || !en.length) {
        throw new Error("MODEL_RETURNED_INVALID_TRANSLATION_SAMPLE");
    }

    let resolvedTarget = target;
    let correctedTarget = repairedTarget;
    if (focus === "word" && parsed.target) {
        const word = String(parsed.target.word ?? "").trim().toLowerCase();
        const meaning = String(parsed.target.meaning ?? "").trim();
        if (!/^[a-z]+(?:[ '-][a-z]+)*$/.test(word) || word.length > 60 || isVocabularyExcluded(parsed.target)
            || !meaning || meaning.length > 160 || legacyVocabularyTargetCorrection({word, meaning})
            || (repairedTarget && word !== repairedTarget.word)) {
            throw Object.assign(new Error("The exercise has no valid dictionary target."), {code: "AI_PRACTICE_PAIR"});
        }
        if (word !== target.word.toLowerCase() || repairedTarget) {
            resolvedTarget = {word, meaning};
            correctedTarget = {...practice.target, ...resolvedTarget, id: `${word}:${meaning}`,
                translation: String(parsed.target.translation ?? repairedTarget?.translation ?? "").trim().slice(0, 160),
                ...vocabularyLevelMetadata(parsed.target.level)};
        }
    }

    if (practice) {
        const normalizeSentence = (value) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
        if (practice.recentSentences.some((sentence) => normalizeSentence(sentence) === normalizeSentence(text))) {
            throw Object.assign(new Error("The exercise repeats a recent sentence."), { code: "AI_PRACTICE_PAIR" });
        }
    }

    let context = practice ? String(parsed.context ?? "").trim().slice(0, 160) : "";
    const approved = !correctedTarget && await getApprovedTranslationSample({targetRules, level, targetLocale: sourceLocale, practice}, {text, context, en});
    const verifiedUses = approved || await checkTranslationSample({ locale: sourceLocale, text, context, en, focus, rule: primaryRule, variant,
        target: resolvedTarget, ...(correctedTarget && {requestedTarget}) });
    if (!verifiedUses) {
        throw Object.assign(new Error("The exercise did not pass the translation quality check."), { code: "AI_PRACTICE_PAIR" });
    }
    if (context) context = verifiedUses.context;
    const hint = focus === "grammar" && typeof parsed.hint === "string" ? parsed.hint.trim().slice(0, 600) : "";
    return { rules: primaryRule ? [primaryRule] : [], text, en, hint, ...(practice && {context, ...(context && {contextLocale: sourceLocale})}),
        ...(variant && {variantId: variant.id}),
        ...(focus === "word" && {targetUses: verifiedUses.targetUses}),
        ...(verifiedUses.exampleEvidence && {exampleEvidence: verifiedUses.exampleEvidence}),
        ...(correctedTarget && {target: correctedTarget}) };
}

const PRACTICE_OUTCOMES = new Set(["correct", "incorrect", "untested", "uncertain"]);

function repairLegacyPracticeTarget(target, locale) {
    const corrected = legacyVocabularyTargetCorrection(target);
    if (!corrected) return null;
    const {translations, ...identity} = corrected;
    return {...target, ...identity, translation: translations[locale] || translations[String(locale).split("-")[0]] || "",
        ...vocabularyLevelMetadata(undefined)};
}

export async function evaluateTranslationPractice({exercise, userEnglish, source, locale = "uk-UA", timing}, {
    dictionary = vocabularyDictionary, verifySample = getVerifiedTranslationSample,
    assessmentCache = practiceAssessmentCache, assess = evaluateTranslationPracticeWithAI, background = backgroundTasks,
} = {}) {
    locale = dictionaryLocale(locale);
    const verified = await measureAssessmentStage(timing, "sample_cache", () => verifySample({exercise, source, locale}));
    const semanticExercise = {...exercise, knownVocabulary: [], ...(verified && {examples: verified.en, targetUses: verified.targetUses}),
        ...(verified?.cacheKey && {sampleKey: verified.cacheKey})};
    const input = {exercise: semanticExercise, userEnglish, source, locale, model: OPENAI_EVALUATION_MODEL, timing};
    let computed = false;
    const compute = () => {
        computed = true;
        timing?.details({path: "ai", model: OPENAI_EVALUATION_MODEL, effort: OPENAI_EVALUATION_REASONING_EFFORT});
        return assess(input);
    };
    let result = verified && localExampleAssessment(exercise, userEnglish, verified);
    if (result) timing?.details({path: "approved_example"});
    else {
        result = verified ? await assessmentCache.evaluate(input, compute) : await compute();
        if (!computed) timing?.details({path: "cached_assessment"});
    }
    result = enrichPracticeDictionary(result, exercise, locale, dictionary, background);
    const knownWords = (exercise.knownVocabulary || []).map((item) => ({...item, senseId: item.recordId, definition: item.meaning}));
    return {...result, usedWords: (result.usedWords || []).map((item) => {
        const dictionaryEntry = dictionary.lookupCached(item.word, item.meaning);
        const known = findVocabularyRecord(knownWords, {word: item.word, definition: item.meaning})
            || knownWords.find((entry) => entry.word === item.word && dictionaryEntry?.aliases?.includes(entry.meaning));
        return {...item, ...(known && {recordId: known.recordId})};
    })};
}

function enrichPracticeDictionary(assessment, exercise, locale, dictionary, background) {
    const target = assessment.target || exercise.target;
    const targetMetadata = exercise.focus === "word" && target ? {word: target.word, meaning: target.meaning,
        translation: assessment.wordTranslation,
        ...vocabularyLevelMetadata(Object.hasOwn(assessment, "wordLevel") ? assessment.wordLevel : undefined)} : null;
    if (assessment.meaning !== "uncertain") {
        const observations = structuredClone([...(assessment.usedWords || []), ...(assessment.otherWords || []),
            ...(targetMetadata ? [targetMetadata] : [])]);
        background.run("Save assessment vocabulary", () => dictionary.observe(observations, locale));
    }
    // AI/cached assessment already contains the feedback and lexical metadata.
    // Reuse warm server metadata without making the response wait for storage.
    const enrich = item => {
        const known = dictionary.lookupCached(item.word, item.meaning);
        return {...item, ...(dictionary.translation(known, locale) && {translation: dictionary.translation(known, locale)}),
            ...(hasVocabularyLevelAssessment(known) && vocabularyLevelMetadata(known.level))};
    };
    const enrichedTarget = targetMetadata && enrich(targetMetadata);
    return {...assessment, usedWords: (assessment.usedWords || []).map(enrich),
        otherWords: (assessment.otherWords || []).map(enrich),
        ...(enrichedTarget?.translation && {wordTranslation: enrichedTarget.translation}),
        ...(hasVocabularyLevelAssessment(enrichedTarget) && {wordLevel: enrichedTarget.level})};
}

async function evaluateTranslationPracticeWithAI({ exercise, userEnglish, source, locale = "uk-UA", timing }) {
    const repairedTarget = exercise.focus === "word" ? repairLegacyPracticeTarget(exercise.target, locale) : null;
    if (repairedTarget) exercise = {...exercise, target: repairedTarget};
    const focus = exercise.focus === "word" ? "word" : "grammar";
    const activeKey = focus === "word" ? "word" : "grammar";
    const variant = focus === "grammar" ? getGrammarVariant(exercise.rule, exercise.variantId) : null;
    const dictionary = (await measureAssessmentStage(timing, "dictionary", () => vocabularyDictionary.forWords([
        ...(focus === "word" ? [exercise.target.word] : []), ...vocabularyDictionaryCandidates(userEnglish),
    ]))).filter((entry) => entry.meaning);
    const input = {
        focus,
        source,
        context: exercise.context,
        answer: userEnglish,
        ...(focus === "word"
            ? { target: { word: exercise.target.word, meaning: exercise.target.meaning } }
            : { rule: RULE_LABELS[exercise.rule] ?? exercise.rule, ruleId: exercise.rule,
                ...(variant && {variant: {id: variant.id, instruction: variant.instruction}}) }),
        examples: exercise.examples,
        dictionary: dictionary.map((entry, sense) => ({sense, word: entry.word, meaning: entry.meaning,
            translationKnown: Boolean(vocabularyDictionary.translation(entry, locale)), levelKnown: hasVocabularyLevelAssessment(entry)})),
        locale,
    };
    const resp = await measureAssessmentStage(timing, "ai", () => getOpenAIClient().responses.create(buildJsonResponseRequest({
        model: OPENAI_EVALUATION_MODEL,
        reasoningEffort: OPENAI_EVALUATION_REASONING_EFFORT,
        input: [{
            role: "system",
            content: [{
                type: "input_text",
                text: `Assess meaning and the single target identified by focus. Use correct, incorrect, untested, or uncertain.
${focus === "word" ? "Assess the target word within its related meaning family; return grammar as untested. There is no required grammar construction."
    : "Assess the target grammar; return word as untested. There is no required vocabulary word."}
In both modes also assess meaning, incidental vocabulary errors, and incidental grammar errors independently
of the target. The single required target does not limit which actual errors should be recorded.
${VOCABULARY_LEVEL_GUIDANCE}
${VOCABULARY_USAGE_GUIDANCE}
The dictionary input lists already known senses. For a matching sense, copy its exact meaning.
Omit native translations when translationKnown is true and omit levels when levelKnown is true;
the server fills those fields from its dictionary. Do not regenerate known dictionary metadata.
For fully known senses in usedWords/otherWords, return dictionarySense (the supplied numeric sense ID)
instead of repeating word, meaning, translation or level; retain evidence fragments and error kind.
For new senses, return wordLevel for the active target and level on usedWords/otherWords, plus a short
native wordTranslation or translation. Keep native translations separate from English definitions.
Exclude people's given names and surnames from usedWords and otherWords. Return isPersonalName on each
vocabulary item; a personal name is never a vocabulary mistake or target. Judge the sense, not capitalization
or spelling alone: "marina" meaning a harbour for yachts is a real common noun and remains valid vocabulary.
Accept accurate natural alternatives, including British and American variants. A valid alternative construction
or synonym preserves correct meaning but leaves the unused target untested. Examples are suggestions, not
the only valid answers. Distinguish an actual failed attempt ("I have lose") from an accurate alternative
("I lost" when the source permits Past Simple). A tense or inflection error alone does not make word choice wrong.
Identify the actual dictionary headword before judging word use. Accept its irregular inflections:
"overslept" uses "oversleep". A different compound is not an inflection of its root: "overslept" does not use "sleep".
Judge the active word's collocations and complements, not just its spelling or presence. For example,
"I overslept an alarm" attempts oversleep but misuses it: mark word incorrect with wordEvidence
{kind:"attempt_error",fragment:"overslept an alarm"}, never untested merely because sleep is absent.
For "Я проспав будильник", a correction is "I slept through my alarm." In contrast, "I overslept" or
"I overslept because I didn't hear my alarm" uses oversleep correctly when the source supports that meaning.
Spelling errors alone do not make meaning or grammar incorrect. However, a confidently identified
misspelling of the active vocabulary target makes word incorrect, even if its intended meaning is clear.
Quote the misspelled fragment as wordEvidence with kind "attempt_error"; for example "othervise" when
TARGET_WORD is "otherwise". Do not treat spelling mistakes as correct target-word usage.
Use uncertain when the source or answer
is ambiguous; do not blame the learner for the exercise. Changed time references, meaning, or broken grammar
that prevents an acceptable translation are not correct meaning.
An incorrect target requires a quoted malformed or misused fragment from the answer,
with evidence {kind:"attempt_error",fragment:string}; otherwise use {kind:"alternative"|"none",fragment:string}.
Leave feedback empty for error-free answers, including valid alternatives with an untested target.
Otherwise briefly explain actual errors or uncertainty in the requested locale.
Report up to three confidently identified errors in other grammar rules as otherGrammar:
[{rule: a rule ID from the list below, outcome:"incorrect", fragment: exact incorrect wording from the answer,
correction: that fragment with the grammar fixed}]. Report errors only, not correct or unused incidental rules.
Use the most specific matching rule once per distinct error; do not penalize the same mistake under several
overlapping rules. Never repeat the active grammar rule here; assess it in grammar instead.
Missing articles are grammar errors, not vocabulary omissions or word-choice errors. For example, source
"Візьми книжку, яка лежить на столі" and answer "Take the book that's on table." demonstrate RELATIVE_CLAUSES
correctly but omit the required definite article. Return grammar:"correct" for that target, and
otherGrammar:[{rule:"ARTICLES",outcome:"incorrect",fragment:"on table",correction:"on the table"}].
Meaning can remain correct when the message is preserved despite this incidental grammar error.
Likewise, in a vocabulary exercise, do not fail a correctly used target word because of an unrelated grammar
error; report that rule in otherGrammar while returning grammar as untested.
Also report up to three confidently demonstrated, contextually appropriate grammar constructions as
usedGrammar:[{rule: a rule ID, outcome:"correct", fragment: exact evidence from the learner's answer}].
This applies in both vocabulary and grammar exercises. Prefer substantive constructions such as tense/aspect,
clauses and modality; do not enumerate every pronoun, article or ordinary word order as a mastered rule.
For "Has Marina answered already?", include PRESENT_PERFECT with fragment "Has Marina answered".
Include an underlying tense when clearly demonstrated even if another feature, such as already/yet, is the
active target. Exclude the active grammar rule, rules reported as errors, absent or ambiguous constructions,
and correct-looking forms inappropriate for the source/context. A construction used only in an example,
suggested correction or naturalAnswer is not evidence. Do not report Present Perfect for "Marina answered".
Do not report stylistic preferences, valid alternatives, spelling-only mistakes, or uncertain diagnoses as
grammar errors. Include a short explanation of confirmed incidental errors in feedback.
Available grammar rule IDs:
${formatRulesForPrompt(ALL_PROJECT_RULES, ALL_PROJECT_RULES, true)}
Also return grammarChecks: [{rule,variantId,outcome:"correct"|"incorrect",fragment,correction?}].
variantId must be a part ID listed for that rule above. Assess the active target part, if supplied, and
parts confidently demonstrated by incidental grammar. Quote exact evidence from the learner's answer.
For an error, quote the malformed wording and give its correction. An omitted article may be evidenced by
the surrounding phrase. For a correct zero article, quote the bare noun phrase in its sentence context.
Include every clearly demonstrated part, even when several belong to one rule. If one part is used both
correctly and incorrectly, report it as incorrect once. Never infer all parts from a single correct use.
For example, "These books are mine" demonstrates DEMONSTRATIVES/these, not this, that or those.
"Has Marina answered?" demonstrates PRESENT_PERFECT/question, not affirmative or negative.
A part absent from the answer, a valid alternative to it, a hint, or a proposed correction is not mastery
evidence. When the active part is unused, grammar is untested even if other parts of its rule are correct.
Give correctAnswer when meaning or the active target is incorrect, including a word-use error whose meaning
is understandable. An optional naturalAnswer may improve an already correct
translation, but must not merely substitute the target. Report up to two confidently identified incidental
vocabulary errors in otherWords, including spelling mistakes even when the sentence is understandable:
real English lemmas/phrases and intended senses, kind "spelling" or "word_fit".
For spelling, word must be the corrected real dictionary headword, never the misspelling. For example,
"othervise" becomes {word:"otherwise",meaning:"if not; in a different situation",kind:"spelling"}.
For word_fit, word must likewise be the corrected headword for the intended meaning, not the misused word.
If "sleep" was used where "oversleep" was intended, report word:"oversleep" with its coherent meaning,
never word:"sleep" with meaning:"oversleep". Include fragment quoting the learner's actual mistaken wording.
Also check whether concrete source content (an action, object, or property) was lost through an omission or
a vague substitute such as "do it", "do something", "thing", or "stuff". If the source clearly specifies that
content and the answer does not convey it, report kind "omission" in otherWords. Use one common real English
headword or phrase for the missing meaning, not the vague substitute; include the exact sourceFragment
whose meaning was lost. Quote the answer's vague wording in fragment, or use an empty fragment for a complete
omission. For example, for "Если бы я раньше записался, сейчас бы уже был у врача." and "If I had done it sooner,
I would be at the doctor's now", report {word:"book an appointment",meaning:"arrange a time to see a doctor",
kind:"omission",sourceFragment:"записался",fragment:"done it"}. The mixed conditional is still correct.
For a confirmed omission, meaning is incorrect; give a complete correctAnswer and explain the missing meaning.
Keep grammar correct if its construction is correct despite the lexical gap.
Do not flag an accurate synonym, a complete descriptive paraphrase, or a pronoun/"do it" with a clear
antecedent in the supplied source/context. For example, "I arranged to see the doctor" conveys an appointment;
"I needed to book an appointment. I did it yesterday" can use "did it" when the source/context establishes
that appointment. A stylistic preference in naturalAnswer is not a vocabulary error. Missing content must
be a lexical gap, not just a tense, inflection, or other grammar error.
If the intended real word is ambiguous, omit it rather than guess. Choose one correction per missing meaning,
reusing a dictionary headword in that sense when suitable; do not report several synonyms as separate errors.
Do not infer an error merely because an example's word is absent: require a demonstrable loss of source meaning.
Do not repeat the active word target in otherWords.
Also list correctly used real headwords actually present in the answer as usedWords:
{word,meaning,translation,level,fragment,isPersonalName}. Give a short English definition in meaning, a short translation
in the requested locale and its CEFR level only when these fields are missing from the dictionary;
quote the actual answer fragment (including inflected forms).
The fragment must be that word or its inflection, never a synonym.
Include the active word when used correctly. Omit articles, absent words, guesses, and lexical mistakes.
Use the matching dictionary sense when available. Keep unrelated meanings separate. Never return user record IDs.
Return JSON with meaning, grammar, word, wordLevel, wordTranslation, feedback, correctAnswer, naturalAnswer, grammarEvidence, wordEvidence, otherGrammar, usedGrammar, grammarChecks,
otherWords as [{word, meaning, translation, level, kind, fragment, sourceFragment?, isPersonalName}], and usedWords.`,
            }],
        }, {
            role: "user",
            content: [{ type: "input_text", text: JSON.stringify(input) }],
        }],
    })));
    timing?.details({reasoningTokens: resp.usage?.output_tokens_details?.reasoning_tokens, outputTokens: resp.usage?.output_tokens});
    const parsed = parseJsonObject(resp.output_text);
    for (const field of ["usedWords", "otherWords"]) if (Array.isArray(parsed[field])) {
        parsed[field] = parsed[field].map((item) => expandDictionarySense(item, dictionary, locale));
    }
    const outcome = (value) => PRACTICE_OUTCOMES.has(value) ? value : "uncertain";
    const reportedMeaning = outcome(parsed.meaning);
    const nativeTranslation = (value) => typeof value === "string" && value.trim() && value.length <= 160 ? value.trim() : "";
    const otherWords = (Array.isArray(parsed.otherWords) ? parsed.otherWords : []).filter((item) =>
        typeof item?.word === "string" && item.word.length <= 60 && /^[a-z]+(?:[ '-][a-z]+)*$/i.test(item.word)
        && !isVocabularyExcluded(item)
        && item.word.toLowerCase() !== exercise.target?.word?.toLowerCase()
        && typeof item.meaning === "string" && item.meaning.trim() && item.meaning.length <= 160
        && ["spelling", "word_fit", "omission"].includes(item.kind)
        // Missing words need source evidence; replacements must also quote the actual answer.
        && (item.kind !== "omission" || (typeof item.sourceFragment === "string"
            && containsVocabularyFragment(source, item.sourceFragment)
            && (item.fragment == null || (typeof item.fragment === "string"
                && (!item.fragment.trim() || containsVocabularyFragment(userEnglish, item.fragment))))))
    ).slice(0, 2).map(({ word, meaning, translation, level, kind, fragment, sourceFragment }) => ({ word: word.toLowerCase(), meaning: meaning.trim(), kind,
        ...(nativeTranslation(translation) ? {translation: nativeTranslation(translation)} : {}),
        ...(level === null || normalizeVocabularyLevel(level) ? vocabularyLevelMetadata(level) : {}),
        ...(typeof fragment === "string" && containsVocabularyFragment(userEnglish, fragment) ? {fragment: fragment.trim()} : {}),
        ...(kind === "omission" ? {sourceFragment: sourceFragment.trim()} : {}),
    }));
    const meaning = reportedMeaning === "untested" ? "uncertain"
        : reportedMeaning === "correct" && otherWords.some(({kind}) => kind === "omission") ? "incorrect" : reportedMeaning;
    const normalizedAnswer = (text) => String(text ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    const verifiedExample = focus === "word" && meaning === "correct"
        && exercise.examples?.some((example, index) => normalizedAnswer(example) === normalizedAnswer(userEnglish)
            && exercise.targetUses?.[index]?.word?.toLowerCase() === exercise.target.word.toLowerCase()
            && containsVocabularyFragment(example, exercise.targetUses[index].fragment)
            && isCompatibleVocabularyUse(exercise.target, exercise.targetUses[index].fragment));
    const targetOutcome = (key) => {
        if (key !== activeKey) return "untested";
        if (key === "word" && isVocabularyExcluded(exercise.target)) return "untested";
        if (meaning === "uncertain") return "uncertain";
        if (key === "word" && verifiedExample) return "correct";
        const value = outcome(parsed[key]);
        if (key === "word" && parsed.wordEvidence?.kind === "alternative") return "untested";
        if (key === "word" && value === "untested" && parsed.wordEvidence?.kind === "attempt_error"
            && typeof parsed.wordEvidence.fragment === "string" && parsed.wordEvidence.fragment.trim()
            && containsVocabularyFragment(userEnglish, parsed.wordEvidence.fragment)) return "incorrect";
        if (value !== "incorrect" || (meaning !== "correct" && key !== "word")) return value;
        const { kind, fragment } = parsed[`${key}Evidence`] ?? {};
        return kind === "attempt_error" && typeof fragment === "string"
            && fragment.trim() && userEnglish.toLowerCase().includes(fragment.trim().toLowerCase())
            ? "incorrect" : "untested";
    };
    let grammar = targetOutcome("grammar");
    const word = targetOutcome("word");
    const checks = new Map();
    for (const check of Array.isArray(parsed.grammarChecks) ? parsed.grammarChecks : []) {
        if (!PROJECT_RULE_SET.has(check?.rule) || !getGrammarVariant(check.rule, check.variantId)
            || !["correct", "incorrect"].includes(check.outcome)
            || typeof check.fragment !== "string" || check.fragment.length > 300
            || !containsVocabularyFragment(userEnglish, check.fragment)) continue;
        const correction = typeof check.correction === "string" ? check.correction.trim() : "";
        if (check.outcome === "incorrect" && (!correction || correction.length > 300
            || correction.toLowerCase() === check.fragment.trim().toLowerCase())) continue;
        if (!grammarVariantEvidenceFits(check.rule, check.variantId, check.fragment)
            && (check.outcome !== "incorrect" || !grammarVariantEvidenceFits(check.rule, check.variantId, correction))) continue;
        const key = `${check.rule}:${check.variantId}`;
        if (checks.get(key)?.outcome === "incorrect") continue;
        checks.set(key, {rule: check.rule, variantId: check.variantId, outcome: check.outcome,
            fragment: check.fragment.trim(), ...(check.outcome === "incorrect" && {correction})});
        if (checks.size === 12) break;
    }
    const grammarChecks = meaning === "uncertain" ? [] : [...checks.values()];
    if (variant && meaning !== "uncertain") {
        grammar = checks.get(`${exercise.rule}:${variant.id}`)?.outcome || "untested";
    }
    const otherGrammar = [];
    for (const item of Array.isArray(parsed.otherGrammar) ? parsed.otherGrammar : []) {
        if (!PROJECT_RULE_SET.has(item?.rule) || item.outcome !== "incorrect"
            || (focus === "grammar" && item.rule === exercise.rule)
            || otherGrammar.some(({rule}) => rule === item.rule)
            || typeof item.fragment !== "string" || item.fragment.length > 300
            || !containsVocabularyFragment(userEnglish, item.fragment)
            || typeof item.correction !== "string" || !item.correction.trim() || item.correction.length > 300) continue;
        const normalizeQuote = (text) => text.trim().toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ");
        if (normalizeQuote(item.fragment) === normalizeQuote(item.correction)) continue;
        otherGrammar.push({rule: item.rule, outcome: "incorrect", fragment: item.fragment.trim(), correction: item.correction.trim()});
        if (otherGrammar.length === 3) break;
    }
    const inconsistentFeedback = parsed[activeKey] === "incorrect"
        && (activeKey === "grammar" ? grammar : word) === "untested";
    const usedGrammar = [];
    for (const item of Array.isArray(parsed.usedGrammar) ? parsed.usedGrammar : []) {
        if (!PROJECT_RULE_SET.has(item?.rule) || item.outcome !== "correct"
            || (focus === "grammar" && item.rule === exercise.rule)
            || (Array.isArray(parsed.otherGrammar) && parsed.otherGrammar.some((error) => error?.rule === item.rule && error.outcome === "incorrect"))
            || usedGrammar.some(({rule}) => rule === item.rule)
            || typeof item.fragment !== "string" || item.fragment.length > 300
            || !containsVocabularyFragment(userEnglish, item.fragment)) continue;
        usedGrammar.push({rule: item.rule, outcome: "correct", fragment: item.fragment.trim()});
        if (usedGrammar.length === 3) break;
    }
    for (const check of grammarChecks) {
        if (focus === "grammar" && check.rule === exercise.rule) continue;
        if (check.outcome === "incorrect" && !otherGrammar.some(({rule}) => rule === check.rule)) {
            otherGrammar.push({rule: check.rule, outcome: "incorrect", fragment: check.fragment, correction: check.correction});
        } else if (check.outcome === "correct" && !otherGrammar.some(({rule}) => rule === check.rule)
            && !grammarChecks.some((entry) => entry.rule === check.rule && entry.outcome === "incorrect")
            && !usedGrammar.some(({rule}) => rule === check.rule)) {
            usedGrammar.push({rule: check.rule, outcome: "correct", fragment: check.fragment});
        }
    }
    const usedWords = [];
    const knownWords = (Array.isArray(exercise.knownVocabulary) ? exercise.knownVocabulary : []).map((item) => ({
        ...item, senseId: item.recordId, definition: item.meaning,
    }));
    for (const item of Array.isArray(parsed.usedWords) ? parsed.usedWords : []) {
        const reportedWord = String(item?.word ?? "").trim().toLowerCase();
        const fragment = String(item?.fragment ?? "").trim();
        const definition = String(item?.meaning ?? "").trim();
        const translation = String(item?.translation ?? "").trim();
        const lieUse = {word: "lie", definition};
        const relatedLie = reportedWord === "lie down" && (vocabularyUsageFamily(lieUse) === "lie:position"
            || (focus === "word" && sameVocabularyUsageFamily(exercise.target, lieUse))
            || knownWords.some((entry) => sameVocabularyUsageFamily(entry, lieUse)));
        const word = relatedLie ? "lie" : reportedWord;
        const index = userEnglish.toLowerCase().indexOf(fragment.toLowerCase());
        if (!/^[a-z]+(?:[ '-][a-z]+)*$/.test(word) || word.length > 60 || isVocabularyExcluded(item)
            || !fragment || index < 0 || /[a-z]/i.test(userEnglish[index - 1] || "")
            || /[a-z]/i.test(userEnglish[index + fragment.length] || "")
            || !definition || definition.length > 160 || translation.length > 160
            || !isCompatibleVocabularyUse({word, definition}, fragment, {allowContext: true})
            || otherWords.some((error) => error.word === word || (error.fragment
                && (error.fragment.toLowerCase() === fragment.toLowerCase()
                    || (error.kind === "omission" && containsVocabularyFragment(error.fragment, fragment)))))
            || usedWords.some((entry) => entry.word === word)) continue;
        const known = findVocabularyRecord(knownWords, {word, senseId: item.recordId, definition});
        usedWords.push({word, meaning: definition, translation, ...(known && {recordId: known.recordId}),
            ...vocabularyLevelMetadata(item.level)});
        if (usedWords.length === 24) break;
    }
    return {
        meaning,
        grammar,
        word,
        ...(repairedTarget && {target: repairedTarget}),
        ...(focus === "word" && (parsed.wordLevel === null || normalizeVocabularyLevel(parsed.wordLevel))
            ? {wordLevel: normalizeVocabularyLevel(parsed.wordLevel)} : {}),
        ...(focus === "word" && nativeTranslation(parsed.wordTranslation)
            ? {wordTranslation: nativeTranslation(parsed.wordTranslation)} : {}),
        otherGrammar: meaning === "uncertain" ? [] : otherGrammar,
        usedGrammar: meaning === "uncertain" ? [] : usedGrammar,
        grammarChecks,
        usedWords: meaning === "uncertain" ? [] : usedWords,
        otherWords: meaning === "uncertain" ? [] : otherWords,
        feedback: inconsistentFeedback || (verifiedExample && parsed.word !== "correct") ? "" : neutralizeTutorTip(parsed.feedback, locale),
        correctAnswer: meaning === "incorrect" || (activeKey === "grammar" ? grammar : word) === "incorrect"
            ? String(parsed.correctAnswer || exercise.examples?.[0] || "").trim() : "",
        naturalAnswer: meaning === "correct" && (activeKey === "grammar" ? grammar : word) === "correct"
            ? String(parsed.naturalAnswer ?? "").trim() : "",
    };
}

export async function generateGapSample({
                                            targetRules = [],
                                            allRules = ALL_PROJECT_RULES,
                                            level = null,
                                            model = OPENAI_RUNTIME_MODEL,
                                            avoidSentence = "",
                                        }) {
    const requestedRules = normalizeRuleList(targetRules);
    if (!requestedRules.length) throw new Error("targetRules required");

    const allowedRules = normalizeRuleList(allRules, ALL_PROJECT_RULES);
    const primaryRule = requestedRules[0];
    const languageProfile = getGenerationLanguageProfile(level);
    const diversityBrief = getGenerationDiversityBrief(level);

    const systemPrompt = `
You generate ESL multiple-choice gap-fill grammar practice samples.
Return JSON only.

Schema:
{
  "rules": string[],
  "en": string,
  "options": string[],
  "correct": string
}

Rules:
- Create one natural English sentence with exactly one "{GAP}" placeholder.
- The correct option must require PRIMARY_RULE.
- If REQUESTED_RULES contains more than one rule, include as many requested rules as naturally possible without making the sentence awkward.
- "rules" must contain only IDs from PROJECT_RULES, with PRIMARY_RULE first.
- "rules" should include every PROJECT_RULE needed to judge the sentence.
- "options" must contain 3 to 5 short choices, including "correct". Use "" as an option only when a zero article / no word answer is appropriate.
- Follow LANGUAGE_PROFILE closely. It controls the vocabulary range and maturity of the sentence context; CEFR_LEVEL still controls overall learner accessibility.
- Follow SENTENCE_LENGTH_GUIDANCE strictly. Keep the surrounding sentence short and easy to parse, even when the vocabulary is above beginner level.
- For intermediate and advanced profiles, use at most one useful lexical challenge; do not make the sentence longer to demonstrate vocabulary.
- At advanced level, prefer one compact collocation or phrasal verb while keeping exactly one unambiguous correct option.
- Follow DIVERSITY_BRIEF as a light creative constraint without mentioning it. Vary the situation or subject, but do not combine multiple suggested structures in one sentence.
- Avoid generic placeholder names and overused scenarios unless DIVERSITY_BRIEF specifically requires them.
- If PREVIOUS_SENTENCE_TO_AVOID is provided, create a clearly different follow-up sentence:
  - Do not reuse the same subject/person/entity.
  - Do not reuse the same object/topic/entity.
  - Do not reuse the same main verb/action, including close inflections of it.
  - Keep the grammar rule, but change the situation completely.
- Do not invent rule IDs. Do not include explanations outside JSON.
`;

    const userPrompt = `
PRIMARY_RULE: ${primaryRule}
REQUESTED_RULES: ${JSON.stringify(requestedRules)}
CEFR_LEVEL: ${level || "(not specified)"}
LANGUAGE_PROFILE:
${languageProfile}
SENTENCE_LENGTH_GUIDANCE:
${getSentenceLengthGuidance(level)}
DIVERSITY_BRIEF_${diversityBrief.id}:
${diversityBrief.text}
PREVIOUS_SENTENCE_TO_AVOID: ${avoidSentence ? JSON.stringify(String(avoidSentence)) : "(none)"}

PROJECT_RULES:
${formatRulesForPrompt(allowedRules)}
`;

    const resp = await getOpenAIClient().responses.create(buildJsonResponseRequest({
        model,
        temperature: 0.45,
        input: [
            { role: "system", content: [{ type: "input_text", text: systemPrompt }] },
            { role: "user", content: [{ type: "input_text", text: userPrompt }] },
        ],
    }));

    const parsed = parseJsonObject(resp.output_text);
    const rules = normalizeGeneratedRules(parsed.rules, requestedRules, allowedRules);
    const en = String(parsed.en ?? "").trim();
    const correct = String(parsed.correct ?? "").trim();
    const options = normalizeOptions(parsed.options, correct);

    if (!en || (en.match(/\{GAP\}/g) || []).length !== 1 || !correct || !options.includes(correct) || !rules.includes(primaryRule)) {
        throw new Error("MODEL_RETURNED_INVALID_GAP_SAMPLE");
    }

    return { rules, en, options, correct };
}


export async function evaluateAndCoach({
                                           rules = [],
                                           targetLocale = 'uk-UA',       // the learner’s L1 for prompts
                                           userEnglish = "",                // learner's translation attempt (English)
                                           textToTranslate = "",
                                           hint = "",
                                           model = OPENAI_EVALUATION_MODEL,
                                       }) {

    const scoreRules = normalizeRuleList(rules);

    const systemPrompt = `
You are a friendly but precise ESL grammar tutor. You never invalidate informal speech.
Return JSON only.
Schema:
{
  "answer_is_correct": boolean,
  "correct_answer": string,
  "natural_answer": string | null,
  "tip_if_wrong": string,
  "scores": number[],
  "violated_rules": string[]
}
  `;

    const userPrompt = `
TARGET_LANGUAGE: ${targetLocale}
RULES_TO_SCORE_IN_ORDER: ${JSON.stringify(scoreRules)}
PROJECT_GRAMMAR_RULES:
${formatRulesForPrompt(ALL_PROJECT_RULES, [])}
TEXT_TO_TRANSLATE: ${textToTranslate}
HINT: ${hint}

TASKS:
The learner is explicitly instructed to use the first rule in RULES_TO_SCORE_IN_ORDER.
The answer must actually demonstrate that target construction, not merely avoid grammatical errors.
If an accurate translation uses a different construction, mark the exercise incomplete (answer_is_correct=false),
explain that the meaning is correct but the requested construction is needed, and provide a correct_answer
using that construction. Do not call an otherwise grammatical translation ungrammatical.
Accept natural synonyms; there is no requirement to guess a hidden vocabulary word.

1) Evaluate if LEARNER_ENGLISH is correct according to English rules and, if when HINT is present, first and foremost according to HINT and also referring to RULES_TO_SCORE_IN_ORDER[0] as the target rule, and if it communicates the meaning of TEXT_TO_TRANSLATE. Mark it incorrect for a grammar violation, materially changed meaning, or an unintelligible answer. Do not mark it incorrect only for a minor spelling or vocabulary issue that does not obscure the meaning or the requested grammar. Never evaluate correctness of TEXT_TO_TRANSLATE itself.
2) Focus this evaluation on grammar, the requested rule, and whether the meaning is understandable. Do not analyze, enumerate, or explain spelling, vocabulary, or word-choice mistakes; the separate vocabulary evaluator handles those details. If a lexical mistake does not prevent understanding or obscure the requested grammar, do not make it the focus of the result.
3) If wrong, give a helpful human tip in TARGET_LANGUAGE. Keep the tip focused on grammar and the requested rule. Use gender-neutral, impersonal wording. For Ukrainian, avoid gendered past-tense verbs and direct forms such as "побудував", "побудувала", "виправив", "виправила", "зробив", "зробила"; prefer impersonal forms like "побудовано", "варто виправити", "потрібно використати". Do not say that the whole sentence should sound a certain way, because the correct answer is shown separately.
4) Also, give correct translation from TARGET_LANGUAGE to English.
5) If LEARNER_ENGLISH is grammatically correct and communicates the meaning well, but a native speaker would probably choose a more natural or idiomatic phrasing, return that phrasing in natural_answer. Do not use natural_answer for actual grammar corrections; those belong in correct_answer when answer_is_correct is false. Return null if LEARNER_ENGLISH is incorrect, already natural, or if the natural version would be almost identical. Do not use natural_answer to discuss vocabulary mistakes.
6) Check LEARNER_ENGLISH against PROJECT_GRAMMAR_RULES and return every violated grammar rule ID in violated_rules. Use only IDs from PROJECT_GRAMMAR_RULES. This list is the canonical project-wide rule list, not only the rules attached to this sentence.
7) For each rule in RULES_TO_SCORE_IN_ORDER, score only that rule: use 0 when it is violated or the explicitly requested construction is missing, and 1 when it is satisfied. Do not reduce a rule score for spelling, vocabulary, or word-choice issues unless they make the grammar rule impossible to evaluate.

LEARNER_ENGLISH: ${userEnglish || "(none)"}
`;

    const resp = await getOpenAIClient().responses.create(buildJsonResponseRequest({
        model,
        temperature: 0.2,
        reasoningEffort: "medium",
        input: [
            { role: "system", content: [{ type: "input_text", text: systemPrompt }] },
            { role: "user",   content: [{ type: "input_text", text: userPrompt }] },
        ],
    }));


    // The Responses API returns structured items; easiest is to read the top-level output_text
    const txt = resp.output_text; // SDK helper that concatenates text parts
    const parsed = JSON.parse(txt);
    parsed.tip_if_wrong = neutralizeTutorTip(parsed.tip_if_wrong, targetLocale);
    parsed.violated_rules = normalizeRuleList(parsed.violated_rules, []);
    parsed.natural_answer = parsed.answer_is_correct && parsed.natural_answer
        ? String(parsed.natural_answer).trim()
        : null;

    if (parsed.natural_answer && clearText(parsed.natural_answer) === clearText(userEnglish)) {
        parsed.natural_answer = null;
    }

    return parsed;
}

export async function quickEvaluateAnswer({
                                              taskType = 0,
                                              rules = [],
                                              userEnglish = "",
                                              textToTranslate = "",
                                              options = [],
                                          }) {
    const scoreRules = normalizeRuleList(rules);

    const systemPrompt = `
You are a strict but fair ESL answer checker.
Return JSON only.
Schema:
{
  "answer_is_correct": boolean
}
`;

    const userPrompt = Number(taskType) === 1
        ? `
TASK_TYPE: GAP_CHOICE
RULES: ${JSON.stringify(scoreRules)}
SENTENCE_TEMPLATE: ${textToTranslate}
OPTIONS: ${JSON.stringify(options)}
LEARNER_CHOICE: ${userEnglish || "(none)"}

Return true only if LEARNER_CHOICE is the correct option for the sentence.
`
        : `
TASK_TYPE: TRANSLATION_TO_ENGLISH
RULES: ${JSON.stringify(scoreRules)}
TARGET_GRAMMAR: ${RULE_LABELS[scoreRules[0]] ?? scoreRules[0] ?? "(none)"}
SOURCE_TEXT: ${textToTranslate}
LEARNER_ENGLISH: ${userEnglish || "(none)"}

Return true only if LEARNER_ENGLISH is an accurate English translation of SOURCE_TEXT and actually uses TARGET_GRAMMAR, which the learner is explicitly instructed to use. An accurate translation using another construction is false. Accept natural synonyms; no hidden vocabulary word is required.
`;

    const resp = await getOpenAIClient().responses.create(buildJsonResponseRequest({
        model: OPENAI_QUICK_CHECK_MODEL,
        temperature: 0,
        input: [
            { role: "system", content: [{ type: "input_text", text: systemPrompt }] },
            { role: "user", content: [{ type: "input_text", text: userPrompt }] },
        ],
    }));

    const parsed = parseJsonObject(resp.output_text);

    return {
        answer_is_correct: !!parsed.answer_is_correct,
    };
}

export async function evaluateGapAndCoach({
                                              task,
                                              userAnswer = "",
                                              targetLocale = "uk-UA",
                                              model = OPENAI_EVALUATION_MODEL,
                                          }) {
    const { rules = [], en = [], options = [], correct } = task;
    const scoreRules = normalizeRuleList(rules);

    targetLocale = targetLocale === 'null' ? null : targetLocale;

    targetLocale = !targetLocale ? 'uk-UA' : targetLocale;

    const sentence = Array.isArray(en) ? (en[0] ?? "") : String(en ?? "");
    const normalizedUser = clearText(String(userAnswer ?? "").trim());
    const normalizedCorrect = clearText(String(correct ?? "").trim());

    const isCorrect = normalizedUser === normalizedCorrect;

    const filledCorrectSentence = String(sentence).replaceAll(
        "{GAP}",
        String(correct ?? "")
    );

    if (isCorrect) {
        return {
            sample_in_target_language: filledCorrectSentence,
            answer_is_correct: true,
            correct_answer: String(correct ?? ""),
            tip_if_wrong: "",
            scores: rules.map(() => 1)
        };
    }

    if (correct == null || String(correct).trim() === "") {
        const systemPrompt = `
You are a friendly but precise ESL grammar tutor.
Return JSON only.
Schema:
{
  "answer_is_correct": boolean,
  "correct_answer": string,
  "tip_if_wrong": string,
  "scores": number[],
  "violated_rules": string[]
}
`;

        const userPrompt = `
TARGET_LANGUAGE: ${targetLocale}
RULES_TO_SCORE_IN_ORDER: ${JSON.stringify(scoreRules)}
PROJECT_GRAMMAR_RULES:
${formatRulesForPrompt(ALL_PROJECT_RULES, [])}

TASK_TYPE: GAP_CHOICE
SENTENCE_TEMPLATE: ${sentence}
OPTIONS: ${JSON.stringify(options)}
LEARNER_CHOICE: ${userAnswer || "(none)"}

INSTRUCTIONS:
1) Pick the correct option for SENTENCE_TEMPLATE from OPTIONS when OPTIONS are provided.
2) Evaluate whether LEARNER_CHOICE is correct.
3) correct_answer must be the full sentence with {GAP} replaced by the correct option.
4) If wrong, give a short helpful tip in TARGET_LANGUAGE. Use gender-neutral, impersonal wording. For Ukrainian, avoid gendered past-tense verbs and direct forms such as "побудував", "побудувала", "виправив", "виправила", "зробив", "зробила"; prefer impersonal forms like "побудовано", "варто виправити", "потрібно використати". Do not say that the whole sentence should sound a certain way, because the correct answer is shown separately.
5) Check the learner answer against PROJECT_GRAMMAR_RULES and return every violated rule ID in violated_rules. Use only IDs from PROJECT_GRAMMAR_RULES. This list is the canonical project-wide rule list, not only the rules attached to this sentence.
6) Return one score for each rule in RULES_TO_SCORE_IN_ORDER, in order: 1 when the rule is satisfied, 0 when it is violated.
`;

        const resp = await getOpenAIClient().responses.create(buildJsonResponseRequest({
            model,
            temperature: 0.2,
            reasoningEffort: "medium",
            input: [
                { role: "system", content: [{ type: "input_text", text: systemPrompt }] },
                { role: "user", content: [{ type: "input_text", text: userPrompt }] }
            ]
        }));

        const parsed = parseJsonObject(resp.output_text);
        const scores = Array.isArray(parsed.scores) ? parsed.scores.slice(0, scoreRules.length) : scoreRules.map(() => parsed.answer_is_correct ? 1 : 0);

        while (scores.length < scoreRules.length) {
            scores.push(parsed.answer_is_correct ? 1 : 0);
        }

        return {
            answer_is_correct: !!parsed.answer_is_correct,
            correct_answer: String(parsed.correct_answer ?? ""),
            tip_if_wrong: neutralizeTutorTip(parsed.tip_if_wrong, targetLocale),
            scores,
            violated_rules: normalizeRuleList(parsed.violated_rules, [])
        };
    }

    const systemPrompt = `
You are a friendly but precise ESL grammar tutor.
Return JSON only.
Schema:
{
  "tip_if_wrong": string
}
`;

    const userPrompt = `
TARGET_LANGUAGE: ${targetLocale}
GRAMMAR_RULES: [${rules.join(", ")}]

TASK_TYPE: GAP_CHOICE
SENTENCE_TEMPLATE: ${sentence}
OPTIONS: ${JSON.stringify(options)}
CORRECT_OPTION: ${correct}

LEARNER_CHOICE: ${userAnswer || "(none)"}

INSTRUCTIONS:
1) Give a short, helpful tip in TARGET_LANGUAGE explaining why LEARNER_CHOICE is wrong and why CORRECT_OPTION fits. Use gender-neutral, impersonal wording. For Ukrainian, avoid gendered past-tense verbs and direct forms such as "побудував", "побудувала", "виправив", "виправила", "зробив", "зробила"; prefer impersonal forms like "побудовано", "варто виправити", "потрібно використати". Do not say that the whole sentence should sound a certain way, because the correct answer is shown separately.
2) Never mention the grammar rule names (GRAMMAR_RULES) as they are.
3) Keep it practical and short (1-3 sentences).
4) Do NOT include any other keys besides tip_if_wrong.
5) Also if you use English words, explaining the mistake, specify TARGET_LANGUAGE translations next to them
`;

    const resp = await getOpenAIClient().responses.create(buildJsonResponseRequest({
        model,
        temperature: 0.2,
        reasoningEffort: "medium",
        input: [
            { role: "system", content: [{ type: "input_text", text: systemPrompt }] },
            { role: "user", content: [{ type: "input_text", text: userPrompt }] }
        ]
    }));

    const txt = resp.output_text;
    let parsed;
    try {
        parsed = JSON.parse(txt);
    } catch (e) {
        parsed = {};
    }

    return {
        // deterministic composition (not LLM)
        answer_is_correct: false,
        correct_answer: filledCorrectSentence,
        scores: rules.map(() => 0),
        violated_rules: scoreRules,

        // LLM-only explanation
        tip_if_wrong: neutralizeTutorTip(parsed.tip_if_wrong, targetLocale)
    };
}


export async function translateIfNeeded({
                                            value = "",
                                            locale = null,
                                        }) {
    locale = locale === 'null' ? null : locale;

    const safeValue = String(value ?? "");

    // skip translation if no locale
    if (!locale) {
        return safeValue;
    }

    // skip if Ukrainian
    if (locale.toLowerCase().startsWith("uk")) {
        return safeValue;
    }

    const systemPrompt = `
You are a precise translator.
Return JSON only.

Schema:
{
  "translation": string
}
`;

    const userPrompt = `
Translate the following text from Ukrainian to locale "${locale}".

Rules:
1. Translate only part of the TEXT that is in Ukrainian. Never translate English part and preserve it as is
2. Preserve meaning exactly.
3. Keep tone natural.
4. Do not add explanations.
5. Return only JSON.

TEXT:
${safeValue}
`;

    const resp = await getOpenAIClient().responses.create(buildJsonResponseRequest({
        temperature: 0.2,
        input: [
            { role: "system", content: [{ type: "input_text", text: systemPrompt }] },
            { role: "user", content: [{ type: "input_text", text: userPrompt }] },
        ],
    }));

    const txt = resp.output_text;

    try {
        const parsed = JSON.parse(txt);
        return String(parsed.translation ?? safeValue);
    } catch {
        return safeValue;
    }
}

function getLanguageNameFromLocale(locale = "uk-UA") {
    const safeLocale = String(locale ?? "").toLowerCase();

    if (safeLocale.startsWith("uk")) return "Ukrainian";
    if (safeLocale.startsWith("ru")) return "Russian";
    if (safeLocale.startsWith("en")) return "English";
    if (safeLocale.startsWith("pl")) return "Polish";
    if (safeLocale.startsWith("de")) return "German";
    if (safeLocale.startsWith("fr")) return "French";
    if (safeLocale.startsWith("es")) return "Spanish";
    if (safeLocale.startsWith("it")) return "Italian";
    if (safeLocale.startsWith("pt")) return "Portuguese";
    if (safeLocale.startsWith("nl")) return "Dutch";
    if (safeLocale.startsWith("sv")) return "Swedish";
    if (safeLocale.startsWith("no")) return "Norwegian";
    if (safeLocale.startsWith("cs")) return "Czech";
    if (safeLocale.startsWith("sk")) return "Slovak";
    if (safeLocale.startsWith("hu")) return "Hungarian";
    if (safeLocale.startsWith("ro")) return "Romanian";
    if (safeLocale.startsWith("bg")) return "Bulgarian";
    if (safeLocale.startsWith("el")) return "Greek";
    if (safeLocale.startsWith("tr")) return "Turkish";
    if (safeLocale.startsWith("zh")) return "Simplified Chinese";
    if (safeLocale.startsWith("ja")) return "Japanese";
    if (safeLocale.startsWith("ko")) return "Korean";
    if (safeLocale.startsWith("th")) return "Thai";
    if (safeLocale.startsWith("vi")) return "Vietnamese";
    if (safeLocale.startsWith("da")) return "Danish";
    if (safeLocale.startsWith("id")) return "Indonesian";
    if (safeLocale.startsWith("ms")) return "Malay";
    if (safeLocale.startsWith("he")) return "Hebrew";
    if (safeLocale.startsWith("ar")) return "Arabic";

    return "English";
}

export const SUPPORTED_VOCABULARY_LOCALES = Object.freeze([
    "uk-UA", "ru-RU", "pl-PL", "de-DE", "fr-FR", "es-ES", "it-IT", "pt-PT", "nl-NL",
    "sv-SE", "no-NO", "da-DK", "fi-FI", "cs-CZ", "sk-SK", "hu-HU", "ro-RO", "bg-BG",
    "el-GR", "tr-TR", "zh-CN", "ja-JP", "ko-KR", "th-TH", "vi-VN", "id-ID", "ms-MY",
    "he-IL", "ar-SA",
]);

export async function translateVocabularyWords({words = [], locale = "uk-UA"} = {}) {
    locale = dictionaryLocale(locale);
    const unique = [...new Set((Array.isArray(words) ? words : []).map((word) => String(word ?? "").trim().toLowerCase())
        .filter((word) => word && !isVocabularyArticle(word)))];
    const result = await vocabularyDictionary.resolve(unique.map((word) => ({senseId: word, word, meaning: ""})), {
        locale, load: async (items) => translateVocabularyWordsWithAI({words: items.map(({word}) => word), locale}),
    });
    return Object.fromEntries(Object.entries(result).map(([word, item]) => [word, item.translation]));
}

async function translateVocabularyWordsWithAI({
                                                   words = [],
                                                   locale = "uk-UA",
                                               } = {}) {
    const uniqueWords = [...new Set(
        (Array.isArray(words) ? words : [])
            .map((word) => String(word ?? "").trim().toLowerCase())
            .filter((word) => word && !isVocabularyArticle(word))
    )];

    if (!uniqueWords.length) return {};

    const targetLanguage = getLanguageNameFromLocale(locale);
    const systemPrompt = `
You translate English vocabulary items for a language-learning app.
Return JSON only.

Schema:
{
  "translations": [
    { "word": string, "translation": string }
  ]
}
`;

    const userPrompt = `
Translate each English word into ${targetLanguage}.

Rules:
1. Use a short dictionary-style translation.
2. Keep one or two common meanings only.
3. Do not add examples or explanations.
4. Preserve the input word exactly in the "word" field.

WORDS:
${JSON.stringify(uniqueWords)}
`;

    const resp = await getOpenAIClient().responses.create(buildJsonResponseRequest({
        model: OPENAI_QUICK_CHECK_MODEL,
        temperature: 0,
        input: [
            { role: "system", content: [{ type: "input_text", text: systemPrompt }] },
            { role: "user", content: [{ type: "input_text", text: userPrompt }] },
        ],
    }));

    const parsed = parseJsonObject(resp.output_text);
    const translations = {};

    for (const item of Array.isArray(parsed.translations) ? parsed.translations : []) {
        const word = String(item?.word ?? "").trim().toLowerCase();
        const translation = String(item?.translation ?? "").trim();
        if (uniqueWords.includes(word) && translation) translations[word] = translation;
    }

    return translations;
}

export async function translateVocabularySenses({senses = [], locale = "uk-UA", includeLevels = false} = {}) {
    locale = dictionaryLocale(locale);
    const items = (Array.isArray(senses) ? senses : []).filter((item) => typeof item?.senseId === "string"
        && item.senseId.length <= 240 && typeof item.word === "string" && typeof item.meaning === "string"
        && item.meaning.length <= 160 && !isVocabularyArticle(item.word)).slice(0, 24);
    const result = await vocabularyDictionary.resolve(items, {locale, includeLevels,
        load: (batch) => translateVocabularySensesWithAI({senses: batch, locale, includeLevels})});
    return Object.fromEntries(Object.entries(result).map(([id, value]) => [id,
        includeLevels || value.recordId ? value : value.translation]));
}

async function translateVocabularySensesWithAI({senses = [], locale = "uk-UA", includeLevels = false} = {}) {
    const items = (Array.isArray(senses) ? senses : []).filter((item) => typeof item?.senseId === "string"
        && item.senseId.length <= 240 && typeof item.word === "string" && item.word.length <= 60 && /^[a-z]+(?:[ '-][a-z]+)*$/i.test(item.word)
        && !isVocabularyArticle(item.word) && typeof item.meaning === "string" && item.meaning.length <= 160).slice(0, 24)
        .map((item) => ({senseId: item.senseId, word: item.word, meaning: item.meaning,
            ...(typeof item.translation === "string" && item.translation.trim() && {translation: item.translation.trim()}),
            ...(hasVocabularyLevelAssessment(item) && vocabularyLevelMetadata(item.level)),
            existing: (Array.isArray(item.existing) ? item.existing : []).filter((entry) =>
                typeof entry?.recordId === "string" && entry.recordId.length <= 240
                && typeof entry.meaning === "string" && entry.meaning.length <= 160
                && typeof entry.translation === "string" && entry.translation.length <= 160).slice(0, 12),
        }));
    if (!items.length) return {};
    const response = await getOpenAIClient().responses.create(buildJsonResponseRequest({
        model: OPENAI_QUICK_CHECK_MODEL,
        input: [{role: "system", content: [{type: "input_text", text:
            `Translate each English headword into ${getLanguageNameFromLocale(locale)} in its specified sense.
Use one short dictionary equivalent, not an English definition. Preserve senseId exactly.
When translation or an assessed lexical level is supplied, reuse it; generate only missing fields.
If an existing entry has the same sense, return its recordId; never merge different senses.
${includeLevels ? VOCABULARY_LEVEL_GUIDANCE : ""}
Return JSON: {"translations":[{"senseId":string,"translation":string,"recordId"?:string${includeLevels ? ',"level":"A1"|"A2"|"B1"|"B2"|"C1"|"C2"|null' : ""}}]}.`} ]},
        {role: "user", content: [{type: "input_text", text: JSON.stringify(items)}]}],
    }));
    const result = {};
    const parsed = parseJsonObject(response.output_text);
    for (const item of Array.isArray(parsed.translations) ? parsed.translations : []) {
        const input = items.find((entry) => entry.senseId === item.senseId);
        const translated = input?.translation || item.translation;
        if (input && typeof translated === "string" && translated.trim() && translated.length <= 160) {
            const known = input.existing?.find((entry) => entry.recordId === item.recordId);
            const value = {translation: translated.trim(), ...(known && {recordId: known.recordId})};
            result[item.senseId] = includeLevels
                ? {...value, word: input.word, ...vocabularyLevelMetadata(hasVocabularyLevelAssessment(input) ? input.level : item.level)}
                : known ? value : value.translation;
        }
    }
    return result;
}

export async function translateVocabularyWordsForLocales({
    words = [],
    locales = SUPPORTED_VOCABULARY_LOCALES,
} = {}) {
    const uniqueWords = [...new Set((Array.isArray(words) ? words : [])
        .map((word) => String(word ?? "").trim().toLowerCase()).filter((word) => word && !isVocabularyArticle(word)))];
    const requestedLocales = [...new Set((Array.isArray(locales) ? locales : SUPPORTED_VOCABULARY_LOCALES)
        .filter((locale) => SUPPORTED_VOCABULARY_LOCALES.includes(locale)))];
    if (!uniqueWords.length || !requestedLocales.length) return {};

    const languageList = requestedLocales
        .map((locale) => `${locale}: ${getLanguageNameFromLocale(locale)}`)
        .join(", ");
    const resp = await getOpenAIClient().responses.create(buildJsonResponseRequest({
        model: OPENAI_QUICK_CHECK_MODEL,
        temperature: 0,
        input: [
            {
                role: "system",
                content: [{ type: "input_text", text: `Translate English vocabulary words into every requested locale. Return JSON only as {"translations":[{"word":string,"translations":{"locale":string}}]}. Use short dictionary-style translations. Locales: ${languageList}` }],
            },
            {
                role: "user",
                content: [{ type: "input_text", text: `WORDS:\n${JSON.stringify(uniqueWords)}` }],
            },
        ],
    }));
    const parsed = parseJsonObject(resp.output_text);
    const result = {};
    for (const item of Array.isArray(parsed.translations) ? parsed.translations : []) {
        const word = String(item?.word ?? "").trim().toLowerCase();
        if (!word || !uniqueWords.includes(word)) continue;
        const values = {};
        for (const locale of requestedLocales) {
            const value = String(item?.translations?.[locale] ?? "").trim();
            if (value) values[locale] = value;
        }
        if (Object.keys(values).length) result[word] = values;
    }
    return result;
}

function extractVocabularyEvaluationWords(text = "") {
    const words = String(text).match(/[A-Za-z][A-Za-z'-]*/g) ?? [];
    return [...new Set(words.map((word) => word.toLowerCase()).filter((word) => !isVocabularyArticle(word)))];
}

export async function evaluateVocabularyUsage({
    targetSentence = "",
    userAnswer = "",
    targetLocale = "uk-UA",
    model = OPENAI_RUNTIME_MODEL,
} = {}) {
    const words = [...new Set([
        ...extractVocabularyEvaluationWords(targetSentence),
        ...extractVocabularyEvaluationWords(userAnswer),
    ])];
    if (!words.length) return { words: [], feedback: "", translations: {} };

    const getTargetTranslations = async (evaluatedWords) => {
        try {
            const translated = await translateVocabularyWords({
                words: evaluatedWords.map((item) => item.word),
                locale: targetLocale,
            });
            return Object.fromEntries(Object.entries(translated).map(([word, translation]) => [word, {
                [targetLocale]: translation,
            }]));
        } catch (error) {
            console.error("Failed to translate vocabulary target locale:", error);
            return {};
        }
    };

    const targetLanguage = getLanguageNameFromLocale(targetLocale);
    const systemPrompt = `
You evaluate English vocabulary usage in a learner's English translation.
Return JSON only. Do not evaluate verb tense: a wrong verb tense is still correct here.
Omit the English articles a, an, and the from vocabulary results.
Omit people's given names and surnames. Return isPersonalName on each item; never classify a personal name
as a vocabulary mistake. Common-word senses sharing a name's spelling, such as marina meaning a yacht harbour,
remain ordinary vocabulary.
Return only established, real English vocabulary headwords or a high-confidence correction to an
established, real English word. Never return an invented spelling, nonce word, keyboard mash,
transliteration, or other nonsense token as a vocabulary word.
If a learner token is not a real English word and context does not identify exactly one credible real
English correction with high confidence, omit that token completely. Do not guess the nearest-looking
word, do not add it to feedback, and do not return a vocabulary record for it.
Each returned object must include the neutral dictionary base form of the English word, correct
(boolean), mistakeType (null, "spelling", or "word_fit"), and lexicalStatus ("real" or
"clear_correction"). Use lexicalStatus="real" only for an established English word. Use
lexicalStatus="clear_correction" only when a misspelling or misuse has one unambiguous established
English counterpart supported by the sentence context.
The "word" field must always be a basic vocabulary headword, never the surface form from the sentence:
- Remove possessive forms: "teacher's" becomes "teacher".
- Return nouns in singular form: "phones" becomes "phone".
- Return verbs in their bare present-simple dictionary form: "calls", "called", and "calling" become "call"; "went" becomes "go".
- Return other parts of speech in their neutral dictionary form.
Judge whether the learner used the surface word correctly before reducing it to its base form. A required
tense, number, or possessive inflection is not a vocabulary mistake.
${VOCABULARY_LEVEL_GUIDANCE}
Do not omit a supplied real English word because it is correct. Correct real words must also be
returned with correct=true, mistakeType=null, and lexicalStatus="real". The requirement to return
correct words never applies to nonsense or unresolved tokens; those must be omitted.
For a spelling mistake, first identify the corrected intended word and then return its neutral base form
in the "word" field (for example, the learner's "cal" may be returned as "call" when the sentence
clearly supports that correction). If multiple corrections are plausible, omit the token.
For a wrong word choice, also return the corrected headword for the intended meaning, not the misused
word paired with a definition it does not have. For example, using "sleep" to mean "oversleep" must yield
word="oversleep", correct=false, mistakeType="word_fit", lexicalStatus="clear_correction".
Also add important English vocabulary words that the target sentence intends the learner to use
but that are missing from the learner answer. Do not mark a word incorrect merely because it was omitted.
This applies even when the target sentence is localized and contains no English tokens.
Mark a word incorrect only when there is direct evidence of a spelling mistake or an incorrect
translation/word choice in the learner answer. When uncertain, use correct=true and mistakeType=null.
Do not mention grammar or verb tense. Add only real words used or clearly intended by the target sentence.
Before returning each item, verify that its "word" is an attested English dictionary headword. When
that verification is uncertain, omit the item.
Schema: {"words":[{"word":string,"correct":boolean,"isPersonalName":boolean,"mistakeType":null|"spelling"|"word_fit","lexicalStatus":"real"|"clear_correction","level":"A1"|"A2"|"B1"|"B2"|"C1"|"C2"}]}
`;
    const userPrompt = `
TARGET SENTENCE:
${String(targetSentence)}

LEARNER ANSWER:
${String(userAnswer)}

VOCABULARY WORDS TO CHECK:
${JSON.stringify(words)}
`;
    const resp = await getOpenAIClient().responses.create(buildJsonResponseRequest({
        model,
        temperature: 0,
        input: [
            { role: "system", content: [{ type: "input_text", text: systemPrompt }] },
            { role: "user", content: [{ type: "input_text", text: userPrompt }] },
        ],
    }));
    const parsed = parseJsonObject(resp.output_text);
    const evaluated = [];
    for (const item of Array.isArray(parsed.words) ? parsed.words : []) {
        const word = String(item?.word ?? "").trim().toLowerCase();
        if (!/^[a-z][a-z'-]*$/.test(word) || isVocabularyExcluded(item) || evaluated.some((entry) => entry.word === word)) continue;
        const lexicalStatus = ["real", "clear_correction"].includes(item?.lexicalStatus)
            ? item.lexicalStatus
            : null;
        if (!lexicalStatus) continue;
        const explicitMistakeType = ["spelling", "word_fit"].includes(item?.mistakeType)
            ? item.mistakeType
            : null;
        const isExplicitMistake = item?.correct === false && explicitMistakeType !== null;
        const mistakeType = isExplicitMistake ? explicitMistakeType : null;
        evaluated.push({
            word,
            correct: !isExplicitMistake,
            mistakeType,
            lexicalStatus,
            isRealEnglishWord: true,
            ...vocabularyLevelMetadata(item?.level),
        });
    }
    const mistakes = evaluated.filter((item) => item.correct !== true);
    if (!mistakes.length) {
        return {
            words: evaluated,
            feedback: "",
            translations: await getTargetTranslations(evaluated),
        };
    }

    const feedbackResponse = await getOpenAIClient().responses.create(buildJsonResponseRequest({
        model,
        temperature: 0,
        input: [
            {
                role: "system",
                content: [{
                    type: "input_text",
                    text: `Explain only the spelling and word-fit mistakes in one short paragraph in ${targetLanguage}. Do not mention grammar or verb tense. Return JSON: {"feedback":string}`,
                }],
            },
            {
                role: "user",
                content: [{
                    type: "input_text",
                    text: `${userPrompt}\nEVALUATED WORDS:\n${JSON.stringify(mistakes)}`,
                }],
            },
        ],
    }));
    const feedback = parseJsonObject(feedbackResponse.output_text);
    return {
        words: evaluated,
        feedback: String(feedback.feedback ?? "").trim(),
        translations: await getTargetTranslations(evaluated),
    };
}
