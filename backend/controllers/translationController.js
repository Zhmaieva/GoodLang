import { randomUUID } from "node:crypto";
import {
    evaluateTranslationPractice, generateTranslationSample, OPENAI_QUICK_CHECK_MODEL, OPENAI_RUNTIME_MODEL,
    randomRule,
} from "../core/core.js";
import { authMiddleware } from "../middleware/authMiddleware.js";
import {
    checkTranslationLimit,
    getTranslationCallCountSince,
    recordTranslationUsage
} from "../database/repositories/accountLogRepository.js";
import {GrammarRule, LEVEL_RULES} from "../core/rules.js";
import {getGrammarVariant, getGrammarVariants} from "../../shared/grammarVariants.mjs";
import {answerNextMarathonTaskByRuleId} from "../database/repositories/marathonsRepository.js";
import {getAccountById} from "../database/repositories/accountsRepository.js";
import {buildSentenceCacheKey, getCachedTranslationSample} from "../core/generatedSentenceCache.js";

const name = "translations";
const PROJECT_RULES = Object.freeze(Object.values(GrammarRule));
const PROJECT_RULE_SET = new Set(PROJECT_RULES);
const PRACTICE_LEVELS = new Set(["A1", "A2", "B1", "B2"]);
const PRACTICE_REASONS = new Set(["review", "consolidate", "new"]);

function parsePractice(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const { id, rule, target, reason, focus = "grammar" } = value;
    if (!["grammar", "word"].includes(focus)) return null;
    if (focus === "grammar" && !PROJECT_RULE_SET.has(rule)) return null;
    if (focus === "grammar" && value.variantId != null && !getGrammarVariant(rule, value.variantId)) return null;
    if (focus === "word" && (typeof target?.word !== "string"
        || !/^[a-z]+(?:[ '-][a-z]+)*$/i.test(target.word) || target.word.length > 60
        || typeof target.meaning !== "string" || !target.meaning.trim() || target.meaning.length > 160)) return null;

    const strings = (items, count) => Array.isArray(items)
        ? items.filter((item) => typeof item === "string" && item.length <= 300).slice(0, count)
        : [];
    const word = focus === "word" ? target.word.toLowerCase() : null;
    const meaning = focus === "word" ? target.meaning.trim() : null;
    return {
        id: typeof id === "string" ? id.slice(0, 80) : "",
        focus,
        rule: focus === "grammar" ? rule : null,
        ...(focus === "grammar" && {variantId: value.variantId || getGrammarVariants(rule)[0]?.id}),
        target: focus === "word"
            ? { id: `${word}:${meaning}`, word, meaning, level: PRACTICE_LEVELS.has(target.level) ? target.level : "A1" } : null,
        ...(typeof value.sampleKey === "string" && /^[a-f0-9]{64}$/.test(value.sampleKey) && {sampleKey: value.sampleKey}),
        ...(PRACTICE_LEVELS.has(value.generationLevel) && {generationLevel: value.generationLevel}),
        recentSentences: strings(value.recentSentences, 5),
        seenSentences: strings(value.seenSentences, 64),
        examples: strings(value.examples, 2),
        targetUses: (Array.isArray(value.targetUses) ? value.targetUses : []).slice(0, 2).map((use) => ({
            word: typeof use?.word === "string" ? use.word.toLowerCase().slice(0, 60) : "",
            fragment: typeof use?.fragment === "string" ? use.fragment.slice(0, 100) : "",
        })),
        context: typeof value.context === "string" ? value.context.slice(0, 160) : "",
        knownVocabulary: (Array.isArray(value.knownVocabulary) ? value.knownVocabulary : []).filter((item) =>
            typeof item?.recordId === "string" && item.recordId.length <= 240 && typeof item.word === "string"
            && item.word.length <= 60 && typeof item.meaning === "string" && item.meaning.length <= 160
            && typeof item.translation === "string" && item.translation.length <= 160).slice(0, 24),
        reason: PRACTICE_REASONS.has(reason) ? reason : "review",
    };
}

const RULE_TO_LEVEL = (() => {
    const map = Object.create(null);
    for (const [lvl, arr] of Object.entries(LEVEL_RULES)) {
        for (const r of arr) map[r] = lvl;
    }
    return Object.freeze(map);
})();

function getRuleLevel(ruleId) {
    return RULE_TO_LEVEL[String(ruleId)] ?? null;
}

function normalizeRulesInput(rules) {
    const raw = Array.isArray(rules)
        ? rules
        : typeof rules === "string" && rules.trim()
            ? rules.split(",")
            : [];

    const normalized = [];
    for (const item of raw) {
        const ruleId = String(item ?? "").trim();
        const resolved = GrammarRule[ruleId] ?? ruleId;
        if (!PROJECT_RULE_SET.has(resolved) || normalized.includes(resolved)) continue;
        normalized.push(resolved);
    }

    return normalized;
}

function parseSkip(skip) {
    const parsed = Number.parseInt(String(skip ?? "0"), 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

function uniqueValidRules(rules) {
    const out = [];
    for (const rule of Array.isArray(rules) ? rules : []) {
        const ruleId = String(rule ?? "").trim();
        if (!PROJECT_RULE_SET.has(ruleId) || out.includes(ruleId)) continue;
        out.push(ruleId);
    }
    return out;
}

async function selectRuntimeModelForAccount(accountId) {
    const now = Date.now();
    const [lastHourCalls, lastDayCalls] = await Promise.all([
        getTranslationCallCountSince(accountId, new Date(now - 60 * 60 * 1000)),
        getTranslationCallCountSince(accountId, new Date(now - 24 * 60 * 60 * 1000)),
    ]);

    const modelBucketForWindow = (count, miniLimit, mixedLimit) => {
        if (count < miniLimit) return "mini";
        if (count < mixedLimit) return "mixed";
        return "nano";
    };

    const hourlyBucket = modelBucketForWindow(lastHourCalls, 15, 30);
    const dailyBucket = modelBucketForWindow(lastDayCalls, 30, 60);

    if (hourlyBucket === "nano" || dailyBucket === "nano") {
        return OPENAI_QUICK_CHECK_MODEL;
    }

    if (hourlyBucket === "mixed" || dailyBucket === "mixed") {
        return Math.random() < 0.5 ? OPENAI_RUNTIME_MODEL : OPENAI_QUICK_CHECK_MODEL;
    }

    return OPENAI_RUNTIME_MODEL;
}

async function buildRuntimeTask({
                                    taskType,
                                    targetRules,
                                    level,
                                    userLocale,
                                    model,
                                    avoidSentence,
                                    vocabularyWord,
                                    practice,
                                }) {
    const requestedRules = uniqueValidRules(targetRules);
    const rulesForSample = practice?.focus === "word" ? []
        : requestedRules.length ? requestedRules : [randomRule(level ?? "A1")];

    const generationOptions = {
        targetRules: rulesForSample,
        level,
        targetLocale: userLocale,
        model,
        avoidSentence,
        vocabularyWord,
        practice,
    };
    // The personalized client retries without advancing the exercise focus.
    const maxAttempts = practice ? 1 : 3;
    const sample = await getCachedTranslationSample(generationOptions, async () => {
        for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
            try {
                return await generateTranslationSample(generationOptions);
            } catch (error) {
                if (error.code !== "AI_PRACTICE_PAIR" || attempt === maxAttempts) throw error;
            }
        }
    });

    return {
        taskType: 0,
        rules: sample.rules,
        textToTranslate: sample.text,
        textToTranslateOriginal: sample.text,
        hint: sample.hint,
        ...(practice && {
            exercise: {
                id: randomUUID(), focus: practice.focus, rule: sample.rules[0] ?? null, target: sample.target ?? practice.target,
                sampleKey: buildSentenceCacheKey(generationOptions), generationLevel: level,
                ...(practice.focus === "grammar" && {variantId: sample.variantId || practice.variantId}),
                reason: practice.reason, examples: sample.en, context: sample.context,
                level: practice.focus === "grammar" ? getRuleLevel(sample.rules[0]) ?? level : level,
                ...(sample.targetUses && {targetUses: sample.targetUses}),
            },
        }),
        options: undefined,
    };
}

export const translationsController = {
    mapRoutes: function (app) {
        app.get(`/${name}/`, authMiddleware, async (req, res, next) => {
            return this.handleTranslationRequest(req, res, next);
        });
        app.post(`/${name}/practice`, authMiddleware, async (req, res, next) => {
            return this.handleTranslationRequest(req, res, next);
        });
        app.get(`/${name}/quick`, authMiddleware, async (req, res, next) => {
            return this.handleQuickEvaluationRequest(req, res, next);
        });
    },

    handleQuickEvaluationRequest: async function (_req, res) {
        return res.status(410).json({code: "PRACTICE_UNAVAILABLE", message: "Reload the updated trainer."});
    },

    handleTranslationRequest: async function (req, res, next, {skipCoach = false, checkLimit = checkTranslationLimit} = {}) {
        try {
            // Obsolete clients must not trigger the former quick + coach + vocabulary pipeline.
            if (req.method !== "POST") return res.status(410).json({code: "PRACTICE_UNAVAILABLE", message: "Reload the updated trainer."});
            const accountId = req.user.id;
            const {level, rules, translation, textToTranslate, skip, task_type = 0, userLocale = "uk-UA",
                avoidSentence = "", vocabularyWord = "", practice} = req.body || {};
            if (Number(task_type) !== 0) return res.status(410).json({code: "PRACTICE_UNAVAILABLE", message: "Use translation practice."});
            const rulesArr = normalizeRulesInput(rules);
            const currentSkip = parseSkip(skip);
            const practiceData = parsePractice(practice);
            if (!practiceData || (practiceData.focus === "grammar" ? practiceData.rule !== rulesArr[0] : rulesArr.length > 0)) {
                return res.status(400).json({message: "Invalid exercise targets."});
            }
            if (textToTranslate && (!practiceData.id || typeof translation !== "string" || !translation.trim()
                || translation.length >= 200 || typeof textToTranslate !== "string" || textToTranslate.length > 300)) {
                return res.status(400).json({message: "Invalid exercise answer."});
            }
            const availability = skipCoach ? {allowed: true, waitTimeSeconds: 0} : await checkLimit(accountId, true);
            if (!availability.allowed) return res.status(429).json({...availability, message: "Free translation limit reached."});

            if (!textToTranslate) {
                const task = await buildRuntimeTask({taskType: 0, targetRules: rulesArr,
                    level: PRACTICE_LEVELS.has(level) ? level : getRuleLevel(rulesArr[0]) ?? "A1",
                    userLocale, model: await selectRuntimeModelForAccount(accountId), avoidSentence, practice: practiceData,
                    vocabularyWord: practiceData.target?.word || vocabularyWord || null});
                return res.json({...task, isAnswerCorrect: false, correctAnswer: "", tipIfWrong: "", score: 0,
                    skip: currentSkip + 1, allowed: true, waitTimeSeconds: 0});
            }
            const assessment = await evaluateTranslationPractice({exercise: practiceData, source: textToTranslate,
                userEnglish: translation, locale: userLocale});
            if (!skipCoach && assessment.meaning !== "uncertain") {
                const {allowed, waitTimeSeconds} = await checkLimit(accountId, false);
                if (!allowed) return res.status(429).json({waitTimeSeconds, message: "Free translation limit reached."});
                await recordTranslationUsage(accountId, 0);
                try {
                    const account = await getAccountById(accountId);
                    if (account && account.status !== "free" && practiceData.focus === "grammar") {
                        await answerNextMarathonTaskByRuleId(accountId, practiceData.rule);
                    }
                } catch (error) {console.error("Could not update marathon progress after assessment:", error.message);}
            }
            return res.json({assessment, allowed: true, waitTimeSeconds: 0, skip: currentSkip + 1});
        } catch (error) {
            if (error?.code === "AI_PRACTICE_PAIR") return res.status(422).json({code: error.code, message: error.message});
            next(error);
        }
    },
};
