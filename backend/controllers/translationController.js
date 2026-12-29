import {publicFreePracticeQuota} from '../core/freePracticeLimits.js';
import {createAssessmentTiming, measureAssessmentStage} from "../core/assessmentTiming.js";
import {backgroundTasks} from "../core/backgroundTasks.js";
import {getVerifiedInitialTranslationSample} from "../../shared/initialTranslationTask.mjs";
import {evaluateCampaignTranslation} from "../core/campaignAssessment.js";
import {getCampaignExercise, CAMPAIGN_EXERCISE_VERSION} from "../../shared/campaignExercises.mjs";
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
import {buildSentenceCacheKey, getCachedTranslationSample, recordTranslationReceipt} from "../core/generatedSentenceCache.js";

const name = "translations";
const PROJECT_RULES = Object.freeze(Object.values(GrammarRule));
const PROJECT_RULE_SET = new Set(PROJECT_RULES);
const PRACTICE_LEVELS = new Set(Object.keys(LEVEL_RULES));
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
        ...(Object.hasOwn(value, "initialVersion") && {initialVersion: value.initialVersion}),
        rule: focus === "grammar" ? rule : null,
        ...(focus === "grammar" && {variantId: value.variantId || getGrammarVariants(rule)[0]?.id}),
        target: focus === "word"
            ? { id: `${word}:${meaning}`, word, meaning, level: PRACTICE_LEVELS.has(target.level) ? target.level : "A1" } : null,
        ...(typeof value.receiptKey === "string" && /^[a-f0-9]{64}$/.test(value.receiptKey) && {receiptKey: value.receiptKey}),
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
                                    getModel,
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
    // Clients issue one generation request. Retry rejected samples here without
    // changing the requested rule, variant or word sense, or relaxing validation.
    let sample, selectedModel = model;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
        try {
            sample = await getCachedTranslationSample(generationOptions, async () => {
                selectedModel ||= await getModel?.() || OPENAI_RUNTIME_MODEL;
                return generateTranslationSample({...generationOptions, model: selectedModel});
            });
            break;
        } catch (error) {
            if (error.code !== "AI_PRACTICE_PAIR" || attempt === 3) throw error;
        }
    }

    const exercise = practice ? {
        id: randomUUID(), focus: practice.focus, rule: sample.rules[0] ?? null, target: sample.target ?? practice.target,
        sampleKey: buildSentenceCacheKey(generationOptions), generationLevel: level,
        ...(practice.focus === "grammar" && {variantId: sample.variantId || practice.variantId}),
        reason: practice.reason, examples: sample.en, context: sample.context,
        ...(sample.contextLocale && {contextLocale: sample.contextLocale}),
        level: practice.focus === "grammar" ? getRuleLevel(sample.rules[0]) ?? level : level,
        ...(sample.targetUses && {targetUses: sample.targetUses}),
    } : null;
    const receiptKey = exercise ? await recordTranslationReceipt({exercise, sample, source: sample.text, locale: userLocale}) : null;
    return {
        taskType: 0,
        rules: sample.rules,
        textToTranslate: sample.text,
        textToTranslateOriginal: sample.text,
        hint: sample.hint,
        ...(exercise && {exercise: {...exercise, ...(receiptKey && {receiptKey})}}),
        options: undefined,
    };
}

async function saveMarathonAssessment(accountId, rule) {
    const account = await getAccountById(accountId);
    if (account && account.status !== "free") await answerNextMarathonTaskByRuleId(accountId, rule);
}

export const translationsController = {
    mapRoutes: function (app) {
        app.get(`/${name}/`, authMiddleware, async (req, res, next) => {
            return this.handleTranslationRequest(req, res, next);
        });
        app.post(`/${name}/campaign`, authMiddleware, (req, res, next) => this.handleCampaignRequest(req, res, next));
        app.post(`/${name}/practice`, authMiddleware, async (req, res, next) => {
            return this.handleTranslationRequest(req, res, next);
        });
        app.get(`/${name}/quick`, authMiddleware, async (req, res, next) => {
            return this.handleQuickEvaluationRequest(req, res, next);
        });
    },

    handleCampaignRequest: async function (req, res, next, {
        checkLimit = checkTranslationLimit, recordUsage = recordTranslationUsage, evaluate = evaluateCampaignTranslation,
        createTiming = createAssessmentTiming,
    } = {}) {
        const timing = createTiming();
        const send = (status, body) => {timing?.finish(res); return res.status(status).json(body);};
        try {
            const {id, answer, version} = req.body || {};
            if (!getCampaignExercise(id) || typeof answer !== "string" || !answer.trim() || answer.length >= 200) {
                return send(400, {code: "CAMPAIGN_INPUT", message: "Invalid campaign exercise answer."});
            }
            if (version !== CAMPAIGN_EXERCISE_VERSION) return send(409, {
                code: "CAMPAIGN_OUTDATED", message: "Reload this exercise to use the current version.",
            });
            const availability = await measureAssessmentStage(timing, "quota_check", () => checkLimit(req.user.id, true));
            if (!availability.allowed) return send(429, {...availability, message: "Free translation limit reached."});
            const assessment = await measureAssessmentStage(timing, "assessment", () => evaluate({id, answer, timing}));
            let quota = availability;
            if (assessment.meaning !== "uncertain") {
                const remaining = await measureAssessmentStage(timing, "quota_consume", () => checkLimit(req.user.id, false));
                if (!remaining.allowed) return send(429, {...remaining, message: "Free translation limit reached."});
                quota = remaining;
                if (!remaining.usageRecorded) await measureAssessmentStage(timing, "usage", () => recordUsage(req.user.id, 0));
            }
            return send(200, {assessment, allowed: true, ...publicFreePracticeQuota(quota)});
        } catch (error) {timing?.finish(res); next(error);}
    },

    handleQuickEvaluationRequest: async function (_req, res) {
        return res.status(410).json({code: "PRACTICE_UNAVAILABLE", message: "Reload the updated trainer."});
    },

    handleTranslationRequest: async function (req, res, next, {
        skipCoach = false, checkLimit = checkTranslationLimit, recordUsage = recordTranslationUsage,
        evaluate = evaluateTranslationPractice, saveProgress = saveMarathonAssessment, background = backgroundTasks,
        createTiming = createAssessmentTiming,
    } = {}) {
        const timing = req.body?.textToTranslate ? createTiming() : null;
        const send = (status, body) => {timing?.finish(res); return res.status(status).json(body);};
        try {
            // Obsolete clients must not trigger the former quick + coach + vocabulary pipeline.
            if (req.method !== "POST") return send(410, {code: "PRACTICE_UNAVAILABLE", message: "Reload the updated trainer."});
            const accountId = req.user.id;
            const {level, rules, translation, textToTranslate, skip, task_type = 0, userLocale = "uk-UA",
                avoidSentence = "", vocabularyWord = "", practice} = req.body || {};
            if (Number(task_type) !== 0) return send(410, {code: "PRACTICE_UNAVAILABLE", message: "Use translation practice."});
            const rulesArr = normalizeRulesInput(rules);
            const currentSkip = parseSkip(skip);
            const practiceData = parsePractice(practice);
            if (!practiceData || (practiceData.focus === "grammar" ? practiceData.rule !== rulesArr[0] : rulesArr.length > 0)) {
                return send(400, {message: "Invalid exercise targets."});
            }
            if (textToTranslate && (!practiceData.id || typeof translation !== "string" || !translation.trim()
                || translation.length >= 200 || typeof textToTranslate !== "string" || textToTranslate.length > 300)) {
                return send(400, {message: "Invalid exercise answer."});
            }
            if (Object.hasOwn(practiceData, "initialVersion") && (!textToTranslate
                || !getVerifiedInitialTranslationSample({exercise: practiceData, source: textToTranslate, locale: userLocale}))) {
                return send(409, {code: "PRACTICE_UNAVAILABLE", message: "Reload this exercise to use the current version."});
            }
            const availability = skipCoach ? {allowed: true, waitTimeSeconds: 0} : await measureAssessmentStage(timing, "quota_check", () => checkLimit(accountId, true));
            if (!availability.allowed) return send(429, {...availability, message: "Free translation limit reached."});

            if (!textToTranslate) {
                const task = await buildRuntimeTask({taskType: 0, targetRules: rulesArr,
                    level: PRACTICE_LEVELS.has(level) ? level : getRuleLevel(rulesArr[0]) ?? "A1",
                    userLocale, getModel: () => selectRuntimeModelForAccount(accountId), avoidSentence, practice: practiceData,
                    vocabularyWord: practiceData.target?.word || vocabularyWord || null});
                return send(200, {...task, isAnswerCorrect: false, correctAnswer: "", tipIfWrong: "", score: 0,
                    skip: currentSkip + 1, allowed: true, waitTimeSeconds: 0, ...publicFreePracticeQuota(availability)});
            }
            const assessment = await measureAssessmentStage(timing, "assessment", () => evaluate({exercise: practiceData, source: textToTranslate,
                userEnglish: translation, locale: userLocale, timing}));
            let quota = availability;
            if (!skipCoach && assessment.meaning !== "uncertain") {
                quota = await measureAssessmentStage(timing, "quota_consume", () => checkLimit(accountId, false));
                const {allowed, waitTimeSeconds} = quota;
                if (!allowed) return send(429, {...publicFreePracticeQuota(quota), waitTimeSeconds, message: "Free translation limit reached."});
                // Quota/usage accounting stays synchronous to preserve limit enforcement.
                if (!quota.usageRecorded) await measureAssessmentStage(timing, "usage", () => recordUsage(accountId, 0));
                if (practiceData.focus === "grammar") background.run("Save marathon assessment progress",
                    () => saveProgress(accountId, practiceData.rule), {key: `marathon:${accountId}`});
            }
            return send(200, {assessment, allowed: true, waitTimeSeconds: 0, skip: currentSkip + 1, ...publicFreePracticeQuota(quota)});
        } catch (error) {
            if (error?.code === "AI_PRACTICE_PAIR") return send(422, {code: error.code, message: error.message});
            timing?.finish(res);
            next(error);
        }
    },
};
