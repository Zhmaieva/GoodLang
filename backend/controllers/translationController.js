import { randomUUID } from "node:crypto";
import {
    clearText,
    evaluateAndCoach,
    evaluateGapAndCoach,
    evaluateTranslationPractice,
    generateGapSample,
    generateTranslationSample,
    OPENAI_EVALUATION_MODEL,
    OPENAI_QUICK_CHECK_MODEL,
    OPENAI_RUNTIME_MODEL,
    preEvaluate,
    quickEvaluateAnswer,
    randomRule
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
        recentSentences: strings(value.recentSentences, 5),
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

function parseOptionsInput(options) {
    if (Array.isArray(options)) {
        return options.map((o) => String(o ?? "").trim());
    }
    if (typeof options === "string") {
        return options.split(",").map((o) => String(o ?? "").trim());
    }
    return [];
}

function normalizeScores(scores, rules, isCorrect) {
    const normalized = Array.isArray(scores) ? scores.slice(0, rules.length) : [];
    while (normalized.length < rules.length) {
        normalized.push(isCorrect ? 1 : 0);
    }
    return normalized.map((score) => {
        const n = Number(score);
        if (!Number.isFinite(n)) return isCorrect ? 1 : 0;
        return Math.max(0, Math.min(1, n));
    });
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

    if (taskType === 1) {
        const sample = await generateGapSample({
            targetRules: rulesForSample,
            allRules: PROJECT_RULES,
            level,
            model,
            avoidSentence,
        });

        return {
            taskType: 1,
            rules: sample.rules,
            textToTranslate: sample.en,
            options: sample.options,
            textToTranslateOriginal: "",
            hint: "",
        };
    }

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
    let sample;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        try {
            sample = await generateTranslationSample(generationOptions);
            break;
        } catch (error) {
            if (error.code !== "AI_PRACTICE_PAIR" || attempt === maxAttempts) throw error;
        }
    }

    return {
        taskType: 0,
        rules: sample.rules,
        textToTranslate: sample.text,
        textToTranslateOriginal: sample.text,
        hint: sample.hint,
        ...(practice && {
            exercise: {
                id: randomUUID(), focus: practice.focus, rule: sample.rules[0] ?? null, target: sample.target ?? practice.target,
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

    handleQuickEvaluationRequest: async function (req, res, next) {
        try {
            const accountId = req.user.id;

            const {
                rules,
                translation,
                textToTranslate,
                options,
                task_type = "0",
            } = req.query;

            if ((translation?.length ?? 0) >= 200) {
                return res.status(400).send("Message too long.");
            }

            // The detailed evaluation owns quota consumption. Quick evaluation only
            // checks availability because both requests run for the same answer.
            const { allowed, waitTimeSeconds } = await checkTranslationLimit(accountId, true);
            if (!allowed) {
                return res.status(429).json({
                    message: `Free translation limit reached. Wait or upgrade to premium.`,
                    waitTimeSeconds,
                });
            }

            const taskType = Number(task_type) || 0;
            const result = await quickEvaluateAnswer({
                taskType,
                rules: normalizeRulesInput(rules),
                userEnglish: translation ?? "",
                textToTranslate: textToTranslate ?? "",
                options: parseOptionsInput(options),
            });

            return res.json({
                isAnswerCorrect: result.answer_is_correct,
                allowed: true,
                waitTimeSeconds: 0,
            });
        } catch (e) {
            console.log(e);
            next(e);
        }
    },

    /**
     * Основна логіка обробки перекладу / отримання нового прикладу.
     * Можна викликати з різних роутів з різними опціями (наприклад, skipCoach).
     */
    handleTranslationRequest: async function (req, res, next, { skipCoach = false } = {}) {
        try {
            const accountId = req.user.id;

            const {
                level,
                rules,
                translation,
                textToTranslate,
                textToTranslateOriginal,
                options,
                skip,
                seed,
                freeTraining,
                task_type = "0",
                use_same_task_type = "true",
                userLocale = 'uk-UA',
                avoidSentence = "",
                vocabularyWord = "",
                practice,
            } = req.method === "POST" ? req.body ?? {} : req.query;

            const taskType = Number(task_type) || 0;
            const useSameTaskType =
                String(use_same_task_type).toLowerCase() === "true" ||
                String(use_same_task_type) === "1";

            // --- нормалізація rules ---
            const rulesArr = normalizeRulesInput(rules);
            const currentSkip = parseSkip(skip);
            const practiceData = req.method === "POST" && taskType === 0 ? parsePractice(practice) : null;
            if (req.method === "POST" && (!practiceData || (practiceData.focus === "grammar"
                ? practiceData.rule !== rulesArr[0] : rulesArr.length > 0))) {
                return res.status(400).json({ message: "Invalid exercise targets." });
            }
            const runtimeModel = textToTranslate && practiceData ? null : await selectRuntimeModelForAccount(accountId);

            // --- якщо textToTranslate немає — віддаємо новий приклад ---
            if (!textToTranslate) {
                const task = await buildRuntimeTask({
                    taskType,
                    targetRules: rulesArr,
                    level: PRACTICE_LEVELS.has(level) ? level : getRuleLevel(rulesArr[0]) ?? "A1",
                    userLocale,
                    model: runtimeModel,
                    avoidSentence,
                    practice: practiceData,
                    vocabularyWord: practiceData?.target?.word ?? (vocabularyWord && String(vocabularyWord).toLowerCase() !== "null"
                        ? String(vocabularyWord).trim()
                        : null),
                });

                const { allowed, waitTimeSeconds } = skipCoach
                    ? { allowed: true, waitTimeSeconds: 0 }
                    : await checkTranslationLimit(accountId);

                return res.json({
                    taskType: task.taskType,
                    rules: task.rules,
                    textToTranslate: task.textToTranslate,
                    textToTranslateOriginal: task.textToTranslateOriginal,
                    exercise: task.exercise,
                    isAnswerCorrect: false,
                    correctAnswer: "",
                    tipIfWrong: "",
                    score: 0,
                    hint: task.hint,
                    options: task.taskType === 1 ? task.options : undefined,
                    skip: currentSkip + 1,
                    allowed,
                    waitTimeSeconds,
                });
            }

            if ((translation?.length ?? 0) >= 200) {
                return res.status(400).send("Message too long.");
            }

            if (!skipCoach) {
                // Only the completed primary evaluation consumes quota. The quick
                // validator and vocabulary evaluation use soft checks above.
                const { allowed, waitTimeSeconds } = await checkTranslationLimit(accountId, true);
                if (!allowed) {
                    return res.status(429).json({
                        message: `Free translation limit reached. Wait or upgrade to premium.`,
                        waitTimeSeconds,
                    });
                }
            }

            // -------------------------------
            // EVALUATION
            // -------------------------------
            let result;

            if (practiceData) {
                if (!practiceData.id || typeof translation !== "string" || !translation.trim()
                    || typeof textToTranslate !== "string" || textToTranslate.length > 300) {
                    return res.status(400).json({ message: "Invalid exercise targets." });
                }
                const assessment = await evaluateTranslationPractice({
                    exercise: practiceData, source: textToTranslate, userEnglish: translation ?? "", locale: userLocale,
                });
                if (!skipCoach && assessment.meaning !== "uncertain") {
                    const { allowed, waitTimeSeconds } = await checkTranslationLimit(accountId, false);
                    if (!allowed) return res.status(429).json({ waitTimeSeconds, message: "Free translation limit reached." });
                    await recordTranslationUsage(accountId, taskType);
                    try {
                        const account = await getAccountById(accountId);
                        if (account && account.status !== "free" && practiceData.focus === "grammar") {
                            await answerNextMarathonTaskByRuleId(accountId, practiceData.rule);
                        }
                    } catch (error) {
                        console.error("Could not update marathon progress after assessment:", error.message);
                    }
                }
                return res.json({ assessment, allowed: true, waitTimeSeconds: 0, skip: currentSkip + 1 });
            } else if (taskType === 1) {
                const optionList = parseOptionsInput(options);

                result = await evaluateGapAndCoach({
                    task: {
                        rules: rulesArr,
                        en: textToTranslate,
                        options: optionList,
                    },
                    userAnswer: translation ?? "",
                    targetLocale: userLocale || "uk-UA",
                    model: OPENAI_EVALUATION_MODEL,
                });
            } else {
                const accountShortInfo = await getAccountById(req.user.id);

                try {
                    // Translation path (keeps your current behavior)
                    result = preEvaluate({
                        rules: rulesArr,
                        userEnglish: translation ?? "",
                        textToTranslateOriginal: textToTranslateOriginal || textToTranslate || "",
                    });
                } catch {
                    result = {
                        answer_is_correct: false,
                    }
                }

                if (!result.answer_is_correct && !skipCoach) {
                    result = await evaluateAndCoach({
                        rules: rulesArr,
                        targetLocale: userLocale || "uk-UA",
                        userEnglish: translation ?? "",
                        textToTranslate: textToTranslate ?? "",
                        model: OPENAI_EVALUATION_MODEL,
                    });
                }

                // Track marathon task completion
                if (accountShortInfo?.status !== 'free')
                    await answerNextMarathonTaskByRuleId(req.user.id, rulesArr[0]);
            }

            // -------------------------------
            // PICK NEXT TASK
            // -------------------------------
            let newTextToTranslateOriginal = "";
            let newTextToTranslate = "";
            let newHint = "";
            let newRules = rulesArr;
            let newOptions = null; // only for gaps
            let newTaskType = taskType;
            const newSkip = currentSkip + 1;

            let scores = normalizeScores(result.scores, rulesArr, !!result.answer_is_correct);

            // decide next task type rule (only if we actually select a new task below)
            const decideNextTaskType = (targetRule) => {
                if (useSameTaskType) return taskType;

                // "always gaps after gaps"
                if (taskType === 1) return 1;

                const nextRuleLevel = getRuleLevel(targetRule);
                if (taskType === 0 && nextRuleLevel === "A1") return 1;

                return 0;
            };

            const violatedRules = uniqueValidRules(result.violated_rules);
            const scoredWeakRules = rulesArr.filter((_, i) => scores[i] < 1);
            const taskViolatedRules = violatedRules.filter((rule) => rulesArr.includes(rule));
            const fallbackRules = !level && !freeTraining ? rulesArr : [];
            const nextRuleCandidates = uniqueValidRules([
                ...taskViolatedRules,
                ...scoredWeakRules,
                ...fallbackRules,
            ]);

            for (const targetRule of nextRuleCandidates) {
                // determine which task type we should serve next
                newTaskType = decideNextTaskType(targetRule);

                try {
                    const nextTask = await buildRuntimeTask({
                        taskType: newTaskType,
                        targetRules: [targetRule],
                        level: getRuleLevel(targetRule) ?? level ?? "A1",
                        userLocale,
                        model: runtimeModel,
                        avoidSentence: textToTranslate ?? "",
                        vocabularyWord: vocabularyWord && String(vocabularyWord).toLowerCase() !== "null"
                            ? String(vocabularyWord).trim()
                            : null,
                    });

                    newTaskType = nextTask.taskType;
                    newRules = nextTask.rules;
                    newTextToTranslate = nextTask.textToTranslate;
                    newTextToTranslateOriginal = nextTask.textToTranslateOriginal;
                    newHint = nextTask.hint;
                    newOptions = nextTask.options ?? null;
                    break;
                } catch (e) {
                    console.log(`Failed to generate runtime task for ${targetRule}:`, e?.message || e);
                }
            }

            if (!skipCoach) {
                const { allowed, waitTimeSeconds } = await checkTranslationLimit(accountId, false);
                if (!allowed) {
                    return res.status(429).json({
                        message: `Free translation limit reached. Wait or upgrade to premium.`,
                        waitTimeSeconds,
                    });
                }
                await recordTranslationUsage(accountId, taskType);
            }

            // preserve your "correct_answer matches translation but model said wrong" fix
            if (
                !result.answer_is_correct &&
                clearText(result.correct_answer) === clearText(translation)
            ) {
                scores = rulesArr.map(() => 1);
                result.tip_if_wrong = null;
                result.correct_answer = null;
                result.natural_answer = null;
                result.answer_is_correct = true;
                result.violated_rules = [];
            }

            if (!result.answer_is_correct) {
                result.natural_answer = null;
            }

            const responseViolatedRules = uniqueValidRules(result.violated_rules);

            return res.json({
                taskType: newTaskType,
                rules: newRules,
                textToTranslate: newTextToTranslate,
                textToTranslateOriginal: newTextToTranslateOriginal,
                hint: newHint,
                options: newTaskType === 1 ? newOptions : undefined,
                isAnswerCorrect: result.answer_is_correct,
                correctAnswer: result.correct_answer,
                naturalAnswer: result.natural_answer ?? null,
                tipIfWrong: result.tip_if_wrong,
                scores: scores,
                violatedRules: responseViolatedRules,
                violatedRule: responseViolatedRules[0] ?? null,
                skip: newSkip,
                // The current primary evaluation has completed successfully.
                // The next evaluation request will perform the quota check.
                allowed: true,
                waitTimeSeconds: 0,
            });
        } catch (e) {
            if (e?.code === "AI_PRACTICE_PAIR") return res.status(422).json({ code: e.code, message: e.message });
            if (!skipCoach) console.log(e);
            next(e);
        }
    },
};
