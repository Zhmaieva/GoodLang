import {evaluationOwner, getTrainingEvaluation, startTrainingEvaluation} from "../../services/trainingEvaluation.js";
import {flushSync} from "react-dom";
import useFreeCheckCountdown from "../../hooks/useFreeCheckCountdown.js";
import TaskCard from "./TaskCard.jsx";
import LoginModal from "../subscription/LoginModal.jsx";
import {createInitialTranslationTask} from "../../../../../shared/initialTranslationTask.mjs";
import ResultCard from "./ResultCard.jsx";
import TranslationPracticeResult from "./TranslationPracticeResult.jsx";
import React, {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from "react";
import {addAnswer, getAllAnswersCount, getAllStatistics, getOverallAccuracy, getSeed, saveSeed} from "../../services/dataService.js";
import {
    callAccountInfoApi,
    callAccountVerifyApi,
    callTranslateAPI,
} from "../../services/api.js";
import {
    getSavedTaskMode,
    getSavedTaskModeSync,
    getTrainingLevel,
    saveTaskMode
} from "../../services/trainingDirector.js";
import {LEVEL_RULES} from "../../utils/rules.js";
import {reloadApp} from "../../services/reloadApp.js";
import {emit, off, on} from "../../services/events.js";
import {logInfo} from "../../services/logger.js";
import {ensureAnalytics, trackMetaCustomEvent, trackPageView} from "../../services/gaService.js";
import {ACTION_TYPES} from "../../utils/constants.js";
import CookieConsentModal from "../modals/CookieConsentModal.jsx";
import {acceptCookies, getCookieConsent, rejectCookies} from "../../services/settingsService.js";
import MarathonInfoModal from "../modals/MarathonInfoModal.jsx";
import {marathonService} from "../../services/marathonService.js";
import LimitModal from "../subscription/LimitModal.jsx";
import {localizationService} from "../../localization/localizationService.js";
import TermsOfUseModal from "../subscription/TermsOfUseModal.jsx";
import {
    buildTrainingTaskCacheKey,
    clearCachedTrainingTask,
    getCachedTrainingTask,
    isTrainingTask,
    prefetchTrainingTask,
    setCachedTrainingTask
} from "../../services/trainingTaskCache.js";
import {getResumableTrainingFeedback, getResumableTrainingTask} from "../../services/trainingTaskResume.js";
import {createTrainingTaskPrefetch} from "../../services/trainingTaskPrefetch.js";
import PHRASAL_VERBS from "../../../../../shared/phrasalVerbs.json" with {type: "json"};
import {
    getLocalVocabularyWords,
    buildVocabularyContext,
} from "../../services/vocabularyService.js";
import {
    requestTranslationExercise,
    canUseTranslationExercise,
    recordTranslationHelp,
    recordTranslationOutcome,
    recordTranslationShown,
    readTranslationPractice,
    getCalibrationSettings,
} from "../../services/translationPractice.js";
import SkeletalAnimation from "../animation/SkeletalAnimation.jsx";
import FrogEvaluationAnimation from "../animation/FrogEvaluationAnimation.jsx";
import {withMinimumEvaluationDuration} from '../../../../resources/animations/minimumEvaluationDuration.mjs';
import {
    createShakespeareTrainerAnimation,
    TRAINER_ANIMATION_EVENTS,
    TRAINER_ANIMATION_PENDING_KEY,
} from "../../animations/shakespeareAnimation.js";
import { createBusTrainerAnimation } from "../../animations/busAnimation.js";
import MobileExerciseError from "../mobile/MobileExerciseError.jsx";
import { mobileCopy as mobileText } from "../mobile/mobileCopy.js";

export default function Trainer({
                                    theme,
                                    onLoadingChange = _ => {},
                                    freeTraining = false,
                                    nextLevel = null,
                                    nextRule = null,
                                onAnswerEvaluated = _ => {},
                                notFocused = false,
                                }) {
    const [isMobileAnimation, setIsMobileAnimation] = useState(
        () => typeof window !== "undefined" && window.innerWidth < 915
    );
    const [animationViewportWidth, setAnimationViewportWidth] = useState(
        () => typeof window !== "undefined" ? window.innerWidth : 1440
    );
    const shouldAutoFocusTrainerInput = !notFocused && !isMobileAnimation;
    const shakespeareAnimation = useMemo(
        () => createShakespeareTrainerAnimation(isMobileAnimation),
        [isMobileAnimation]
    );
    const busAnimation = useMemo(
        () => createBusTrainerAnimation(isMobileAnimation, animationViewportWidth),
        [animationViewportWidth, isMobileAnimation]
    );
    const trainerAnimations = useMemo(
        () => [busAnimation, shakespeareAnimation],
        [busAnimation, shakespeareAnimation]
    );
    const activeTrainerAnimationRef = useRef(null);

    const startAnimation = useCallback((animationDefinition) => {
        activeTrainerAnimationRef.current?.animation.reset();
        activeTrainerAnimationRef.current = animationDefinition;
        animationDefinition.animation.reset();
        void animationDefinition.animation.render();
    }, []);
    const startBusAnimation = useCallback(
        () => startAnimation(busAnimation),
        [busAnimation, startAnimation]
    );

    useEffect(() => {
        const updateAnimationBreakpoint = () => {
            setIsMobileAnimation(window.innerWidth < 915);
            setAnimationViewportWidth(window.innerWidth);
        };

        window.addEventListener("resize", updateAnimationBreakpoint);
        return () => window.removeEventListener("resize", updateAnimationBreakpoint);
    }, []);

    const LEVEL_TO_DIFFICULTY = useMemo(
        () => ({ beginner: ["A1"], intermediate: ["A2", "B1"], advanced: ["B2", "C1"] }),
        []
    );

    const gridStyle = {
        display: "flex",
        flexDirection: "column",
        gap: 24,
    };

    const randomDifficulty = (level) => {
        const pool = LEVEL_TO_DIFFICULTY[level] || ["A1"];

        try {
            const { level: directorLevel } = getTrainingLevel();

            // map training director → CEFR
            const directorMap = {
                beginner: ["A1"],
                intermediate: ["A2", "B1"],
                advanced: ["B2", "C1"],
            };

            const directorPool = directorMap[directorLevel] || [];

            // intersection with allowed pool
            const intersection = pool.filter(l => directorPool.includes(l));

            if (intersection.length > 0) {
                return intersection[Math.floor(Math.random() * intersection.length)];
            }
        } catch {
            // ignore and fallback to random
        }

        return pool[Math.floor(Math.random() * pool.length)];
    };

    // -----------------------------
    // Task type + gap state
    // -----------------------------
    const [taskType, setTaskType] = useState("translate"); // "translate" | "gap"
    const [gapSentence, setGapSentence] = useState("");
    const [gapOptions, setGapOptions] = useState([]);
    const [gapSelected, setGapSelected] = useState(null);

    // -----------------------------
    // Mode selector (UI)
    // -----------------------------
    // "translations" | "gaps" | "combined"
    const [taskMode, setTaskMode] = useState(getSavedTaskModeSync());
    const [taskModeLocked, setTaskModeLocked] = useState(false);
    const [taskModeLockReason, setTaskModeLockReason] = useState("");

    // In combined: which type to request next (0 translation, 1 gaps)
    const [nextRequestedTaskType, setNextRequestedTaskType] = useState(0);

    // -----------------------------
    // ✅ Calibration forcing
    // -----------------------------
    const isCalibrationNow = () => {
        if (nextLevel !== "managed") return false;
        try {
            const { isCalibration } = getTrainingLevel();
            return !!isCalibration;
        } catch {
            return false;
        }
    };

    function matchesTrainerFocus(task) {
        if (!task) return false;
        if (nextRule) return task.exercise?.focus === "grammar" && task.exercise.rule === nextRule;
        return !getTrainingLevel().isCalibration || task.exercise?.focus === "grammar";
    }

    // -----------------------------
    // Core state
    // -----------------------------
    const [level, setLevel] = useState(null);
    const [difficulty, setDifficulty] = useState(() => null);

    const [textToTranslate, setTextToTranslate] = useState("");
    const [textToTranslateOriginal, setTextToTranslateOriginal] = useState("");
    const [rules, setRules] = useState([]);
    const [exercise, setExercise] = useState(null);
    const [assessment, setAssessment] = useState(null);
    const assistanceRef = useRef(null);

    const [answer, setAnswer] = useState("");
    const [loading, setLoading] = useState(true);
    const [mode, setMode] = useState("check"); // "check" | "next"
    const [isError, setIsError] = useState(false);
    const [loadError, setLoadError] = useState("");
    const [practiceQueueEmpty, setPracticeQueueEmpty] = useState(false);
    const [locked, setLocked] = useState(false);

    const [taskText, setTaskText] = useState("Loading task…");
    const [hint, setHintValue] = useState("");
    const [taskHint, setTaskHint] = useState(null);

    const [account, setAccount] = useState(null);
    const [quotaLoginOpen, setQuotaLoginOpen] = useState(false);
    function updateQuota(response) {
        if (!Object.hasOwn(response || {}, 'freeChecksRemaining')) return;
        const quota = Object.fromEntries(['freeChecksLimit','freeChecksRemaining','freeCheckAvailableAt'].map(key => [key,response[key]]));
        setAccount(previous => ({...previous,...quota}));
        const deadline = Number(response.freeCheckAvailableAt) || null;
        setFreeCheckAvailableAt(deadline);
        setLocked(response.freeChecksRemaining === 0 && deadline > Date.now());
    }
    const [correctAnswer, setCorrectAnswer] = useState("");
    const [naturalAnswer, setNaturalAnswer] = useState("");
    const [vocabularyFeedback, setVocabularyFeedback] = useState("");
    const [isEvaluating, setIsEvaluating] = useState(false);
    const [isDetailedFeedbackLoading, setIsDetailedFeedbackLoading] = useState(false);
    const [quickVerdict, setQuickVerdict] = useState(null);
    const [isQuickFeedbackPending, setIsQuickFeedbackPending] = useState(false);
    const textareaRef = useRef(null);
    const evaluationRunRef = useRef(0);
    const currentTaskCacheKeyRef = useRef(null);
    const activeEvaluationRef = useRef(null);
    const mountedRef = useRef(true);
    const upcomingTask = useRef(null);
    if (!upcomingTask.current) upcomingTask.current = createTrainingTaskPrefetch();

    useLayoutEffect(() => {
        mountedRef.current = true;
        const prefetch = upcomingTask.current;
        return () => {
            mountedRef.current = false;
            // Submitted checks continue across route changes; the next view rejoins them.
            if (currentTaskCacheKeyRef.current) prefetch.suspend();
            else prefetch.clear();
        };
    }, []);

    const [limitModalOpen, setLimitModalOpen] = useState(false);
    const [waitTimeSeconds, setWaitSeconds] = useState(0);
    const [freeCheckAvailableAt, setFreeCheckAvailableAt] = useState(null);
    const freeCheckSecondsLeft = useFreeCheckCountdown(freeCheckAvailableAt);
    const isQuotaLocked = locked && (!freeCheckAvailableAt || freeCheckSecondsLeft > 0);
    useEffect(() => {
        if (freeCheckAvailableAt > 0 && freeCheckSecondsLeft === 0 && freeCheckAvailableAt <= Date.now()) void loadAccount();
    }, [freeCheckAvailableAt, freeCheckSecondsLeft]);
    function setWaitTimeSeconds(seconds) {
        const duration = Math.max(0, Number(seconds) || 0);
        setWaitSeconds(duration);
        setFreeCheckAvailableAt(duration > 0 ? Date.now() + duration * 1000 : null);
    }

    const [cookieOpen, setCookieOpen] = useState(false);
    const [termsOpen, setTermsOpen] = useState(false);

    // weak rules
    const [weakRules, setWeakRules] = useState([]);
    const [violatedRule, setViolatedRule] = useState("");

    const setHint = (value) => {
        setHintValue(value);

    }


    // -----------------------------
    // Preloading state (supports gaps too)
    // -----------------------------
    const [nextTextToTranslate, setNextTextToTranslate] = useState("");
    const [nextTextToTranslateOriginal, setNextTextToTranslateOriginal] = useState("");
    const [nextRules, setNextRules] = useState([]);
    const [nextHint, setNextHint] = useState(null);
    const [nextTaskType, setNextTaskType] = useState(0); // 0 translation, 1 gaps
    const [nextOptions, setNextOptions] = useState([]);  // gaps only

    // -----------------------------
    // Simple caches so "Next" can invalidate both
    // -----------------------------
    const [cachedTranslateTask, setCachedTranslateTask] = useState(null);
    const [cachedGapTask, setCachedGapTask] = useState(null);

    const loadAccount = async () => {
        const data = await callAccountInfoApi();
        setAccount(data);
        updateQuota(data);
        await callAccountVerifyApi(ACTION_TYPES.PAGE_OPEN_TRAINER);
    };

    useEffect(() => {
        trainerAnimations.forEach(({ animation }) => animation.reset());
        on(TRAINER_ANIMATION_EVENTS.START, startBusAnimation);

        try {
            if (sessionStorage.getItem(TRAINER_ANIMATION_PENDING_KEY) === "true") {
                sessionStorage.removeItem(TRAINER_ANIMATION_PENDING_KEY);
                startBusAnimation();
            }
        } catch {
            // The normal trainer flow does not depend on session storage.
        }

        return () => {
            off(TRAINER_ANIMATION_EVENTS.START, startBusAnimation);
            trainerAnimations.forEach(({ animation }) => animation.reset());
            activeTrainerAnimationRef.current = null;
        };
    }, [startBusAnimation, trainerAnimations]);

    useEffect(() => {
        loadAccount().then();
        refreshTaskMode().then();
    }, []);

    const refreshTaskMode = async () => {
        const saved = await getSavedTaskMode();
        if (freeTraining && await marathonService.isMarathonView(true)) {
            setTaskMode("translations")
            return;
        }
        if (saved) setTaskMode(saved);
    }

    function setControlsDisabled(disabled) {
        onLoadingChange(disabled);
        setLoading(disabled);
    }

    function resetToLoadingPlaceholders() {
        evaluationRunRef.current += 1;
        setTaskText("Loading task…");
        setHint("");
        setCorrectAnswer("");
        setNaturalAnswer("");
        setWeakRules([]);
        setViolatedRule("");
        setQuickVerdict(null);
        setIsQuickFeedbackPending(false);
        setIsDetailedFeedbackLoading(false);
    }

    // -----------------------------
    // Helpers for task type + server params
    // -----------------------------
    // Choose-option tasks are not part of the client trainer, including onboarding evaluation.
    const gapsAvailable = false;

    function getUseSameTaskType() {
        if (!gapsAvailable) return "true";

        // as you specified:
        // - translations/gaps => true
        // - combined => false
        return taskMode === "combined" ? "false" : "true";
    }

    function getRequestedTaskType() {
        // ✅ calibration: always request translation by default
        if (isCalibrationNow()) return 0;

        // lock: if not A1, force translations
        if (!gapsAvailable) return 0;

        if (taskMode === "translations") return 0;
        if (taskMode === "gaps") return 1;

        // ✅ combined: NEVER request gaps. Only use gaps if server returned them as preload.
        return 0;
    }

    function buildTaskCacheKey({
                                   levelKey = nextLevel,
                                   ruleId = nextRule,
                                   taskTypeOverride = null,
                               } = {}) {
        const taskTypeForKey = Number(taskTypeOverride ?? getRequestedTaskType()) || 0;
        const locale = localizationService.getLocale();

        if (ruleId) {
            return buildTrainingTaskCacheKey({
                scope: "rule",
                ruleId,
                taskType: taskTypeForKey,
                taskMode,
                locale,
            });
        }

        return buildTrainingTaskCacheKey({
            scope: "level",
            level: levelKey || "managed",
            taskType: taskTypeForKey,
            taskMode,
            locale,
        });
    }

    function taskFromData(data) {
        if (!isTrainingTask(data)) return null;
        if (!gapsAvailable && Number(data.taskType ?? 0) === 1) return null;

        return {
            taskType: Number(data.taskType ?? 0),
            textToTranslate: data.textToTranslate || "",
            textToTranslateOriginal: data.textToTranslateOriginal || "",
            rules: data.rules || [],
            exercise: data.exercise || null,
            hint: data.hint || null,
            options: Array.isArray(data.options) ? data.options : [],
            skip: data.skip,
            allowed: data.allowed,
            waitTimeSeconds: data.waitTimeSeconds,
            ...(typeof data.draftAnswer === "string" && {draftAnswer: data.draftAnswer}),
            ...(data.feedbackState && {feedbackState: data.feedbackState}),
        };
    }

    function translationFailureMessage(error, fallback) {
        if (error?.code === "PRACTICE_UNAVAILABLE") {
            return import.meta.env.DEV
                ? mobileText("Перезапустіть локальний сервер GoodLang і спробуйте ще раз.", "Restart the local GoodLang server and try again.")
                : mobileText("Оновлений тренажер тимчасово недоступний.", "The updated trainer is temporarily unavailable.");
        }
        return fallback;
    }

    function applyTask(data) {
        if (!mountedRef.current) return;
        setCachedTrainingTask(buildTaskCacheKey(), {...data, displayed: true});
        setExercise(data.exercise || null);
        setAssessment(null);
        assistanceRef.current = data.exercise && data.allowed !== false
            ? recordTranslationShown({ ...data.exercise, sentence: data.textToTranslate }) : null;
        const serverTaskType = Number(data.taskType ?? 0);
        if (serverTaskType === 1) applyGapTask(data);
        else applyTranslationTask(data);
        if (data.feedbackState) {
            setAssessment(data.feedbackState.mode === "next" ? data.feedbackState.assessment : null);
            setMode(data.feedbackState.mode);
        } else if (assistanceRef.current === "revealed") displayTranslationExample(data.exercise);
        Promise.resolve().then(() => {
            if (mountedRef.current) prefetchUpcomingTask(data, {
                afterEvaluation: data.feedbackState?.mode === "next" && !!data.feedbackState.assessment && !data.feedbackState.assessment.revealed,
            });
        }).catch((error) => console.error("Next exercise preparation failed", error));
    }

    function cacheCurrentTask(data, cacheKey) {
        const task = taskFromData(data);
        if (!task || !cacheKey) return null;

        setCachedTrainingTask(cacheKey, task);
        currentTaskCacheKeyRef.current = cacheKey;
        return task;
    }

    function clearCurrentTaskCache() {
        clearCachedTrainingTask(currentTaskCacheKeyRef.current);
        currentTaskCacheKeyRef.current = null;
    }

    function rememberFeedback(result, viewMode = "next", task = exercise, draft = answer) {
        const key = currentTaskCacheKeyRef.current || buildTaskCacheKey();
        const current = getCachedTrainingTask(key);
        if (!current || current.exercise?.id !== task?.id) return;
        setCachedTrainingTask(key, {...current,
            exercise: result.target ? {...current.exercise, target: result.target} : current.exercise,
            draftAnswer: draft, feedbackState: {mode: viewMode, assessment: result}});
        currentTaskCacheKeyRef.current = key;
    }

    function updateAnswer(value) {
        setAnswer(value);
        const key = currentTaskCacheKeyRef.current;
        const current = getCachedTrainingTask(key);
        if (current && current.textToTranslate === textToTranslate && mode === "check") {
            setCachedTrainingTask(key, {...current, draftAnswer: value});
        }
    }


    function resetCurrentTaskOnly() {
        evaluationRunRef.current += 1;
        setTaskType("translate");
        setTextToTranslate("");
        setTextToTranslateOriginal("");
        setGapSentence("");
        setGapOptions([]);
        setGapSelected(null);
        setRules([]);
        setAnswer("");
        setCorrectAnswer("");
        setNaturalAnswer("");
        setWeakRules([]);
        setViolatedRule("");
        setQuickVerdict(null);
        setIsQuickFeedbackPending(false);
        setIsDetailedFeedbackLoading(false);
        setTaskHint(null);
        setMode("check");
    }

    // -----------------------------
    // Render gap with blank / selected option
    // -----------------------------
    const renderedTaskText = useMemo(() => {
        if (taskType !== "gap") return taskText;

        const gap = gapSelected || gapSelected === ""
            ? `<span style="color:#1c1c1a;font-weight:800;">${gapSelected}</span>`
            : `<span style="
            display:inline-block;
            min-width:80px;
            border-bottom:2px solid ${theme.text};
            border-color:#1c1c1a;
            transform: translateY(2px);
         "></span>`;

        return (gapSentence[0] || "").replace("{GAP}", gap);
    }, [taskType, taskText, gapSentence, gapSelected, theme.text]);

    // -----------------------------
    // Reset/invalidate both tasks (used on Next sentence, and on hard mode switches)
    // -----------------------------
    function invalidateBothTasks({preserveUpcoming = false} = {}) {
        evaluationRunRef.current += 1;
        if (preserveUpcoming) upcomingTask.current.suspend();
        else upcomingTask.current.clear();
        // current task UI
        setTaskType("translate");
        setTextToTranslate("");
        setTextToTranslateOriginal("");
        setGapSentence("");
        setGapOptions([]);
        setGapSelected(null);
        setRules([]);
        setAnswer("");
        setCorrectAnswer("");
        setNaturalAnswer("");
        setWeakRules([]);
        setViolatedRule("");
        setQuickVerdict(null);
        setIsQuickFeedbackPending(false);
        setIsDetailedFeedbackLoading(false);
        setTaskHint(null);
        setMode("check");

        // preload
        setNextTextToTranslate("");
        setNextTextToTranslateOriginal("");
        setNextRules([]);
        setNextHint(null);
        setNextTaskType(0);
        setNextOptions([]);

        // caches
        setCachedTranslateTask(null);
        setCachedGapTask(null);
    }

    // Apply task objects (used internally)
    function applyTranslationTask(data) {
        setTaskType("translate");
        setTextToTranslate(data.textToTranslate || "");
        setTextToTranslateOriginal(data.textToTranslateOriginal || "");
        setTaskText(data.textToTranslate || "—");
        setTaskHint(data.hint || null);
        setHint("");
        setRules(data.rules || []);
        setAnswer(typeof data.draftAnswer === "string" ? data.draftAnswer : "");
        setGapSelected(null);
        setCorrectAnswer("");
        setNaturalAnswer("");
        setWeakRules([]);
        setViolatedRule("");
        setQuickVerdict(null);
        setIsQuickFeedbackPending(false);
        setIsDetailedFeedbackLoading(false);
        setMode("check");

        setCachedTranslateTask({
            text: data.textToTranslate || "",
            rules: data.rules || [],
            hint: data.hint || null,
        });
    }

    function applyGapTask(data) {
        setTaskType("gap");
        setGapSentence(data.textToTranslate || "");
        setGapOptions(Array.isArray(data.options) ? data.options : []);
        setGapSelected(null);
        setTaskText(data.textToTranslate || "—");
        setTaskHint(null);
        setHint("");
        setRules(data.rules || []);
        setAnswer("");
        setCorrectAnswer("");
        setNaturalAnswer("");
        setWeakRules([]);
        setQuickVerdict(null);
        setIsQuickFeedbackPending(false);
        setIsDetailedFeedbackLoading(false);
        setMode("check");

        setCachedGapTask({
            en: data.textToTranslate || "",
            rules: data.rules || [],
            options: Array.isArray(data.options) ? data.options : [],
        });
    }

    // -----------------------------
    // Fetch next task from server
    // -----------------------------
    async function getPracticeSettings({nextLevel, nextRule, selectedDifficulty, taskType, avoidSentence = "", afterExercise}) {
        const marathonRule = freeTraining && await marathonService.isMarathonView(true)
            ? marathonService.getNextMarathonRule() : null;
        const fixedRule = marathonRule || nextRule;
        const ruleLevel = Object.keys(LEVEL_RULES).find((level) => LEVEL_RULES[level].includes(fixedRule));
        const level = ruleLevel || (nextLevel === "managed" ? getTrainingLevel().level : selectedDifficulty) || "A1";
        const locale = localizationService.getLocale();
        const grammarEvaluation = getTrainingLevel().isCalibration;
        return {
            fixedRule, ruleOnly: Boolean(nextRule), grammarStats: getAllStatistics(),
            knownWords: taskType === 0 && !grammarEvaluation ? getLocalVocabularyWords(locale) : [],
            phrasalVerbs: taskType === 0 && !grammarEvaluation ? PHRASAL_VERBS : [], level, locale, previous: avoidSentence,
            ...(grammarEvaluation && !fixedRule && nextLevel === "managed" && getCalibrationSettings()),
            // Before the answer is known, prepare another target instead of repeating the current one.
            excluded: afterExercise && (afterExercise.focus === "word" || !fixedRule) ? [afterExercise] : [],
        };
    }

    async function fetchNextSentence({
                                         nextLevel,
                                         nextRule,
                                         selectedDifficulty,
                                         seed,
                                         skip,
                                         overrideTaskType = null,
                                         suppressLimitState = false,
                                         avoidSentence = "",
                                         afterExercise = null,
                                     }) {
        const taskType = Number(overrideTaskType ?? getRequestedTaskType());
        const settings = await getPracticeSettings({nextLevel, nextRule, selectedDifficulty, taskType, avoidSentence, afterExercise});
        const {level, locale} = settings;
        const result = await requestTranslationExercise(settings, (practice) => callTranslateAPI({
            rules: practice.rule ? [practice.rule] : [], level, seed, skip, task_type: taskType,
            use_same_task_type: getUseSameTaskType(), userLocale: locale, avoidSentence,
            ...(taskType === 0 && { practice }),
        }));

        if (!result.allowed && !suppressLimitState) {
            setLocked(true);
            setWaitTimeSeconds(result.waitTimeSeconds);
        }
        return result;
    }

    function prefetchUpcomingTask(data, {afterEvaluation = false} = {}) {
        if (!data.exercise?.id || data.allowed === false || Number(data.taskType ?? 0) !== 0
            || getRequestedTaskType() !== 0) {
            upcomingTask.current.clear();
            return;
        }
        if (isCalibrationNow() && !nextRule && !marathonService.isInMarathon() && !afterEvaluation) return;
        const selectedDifficulty = nextLevel === "managed" ? getTrainingLevel().level
            : nextRule ? data.exercise.level : randomDifficulty(nextLevel || level);
        const cacheKey = buildTaskCacheKey({taskTypeOverride: 0});
        void upcomingTask.current.start({cacheKey, afterId: data.exercise.id, difficulty: selectedDifficulty, load: async () => {
            const {seed, skip} = getSeed();
            return taskFromData(await fetchNextSentence({
                nextLevel, nextRule, selectedDifficulty, seed, skip, overrideTaskType: 0,
                suppressLimitState: true, avoidSentence: data.textToTranslate,
                afterExercise: afterEvaluation ? null : data.exercise,
            }));
        }});
    }

    // -----------------------------
    // Load task (uses preload if available)
    // -----------------------------
    async function loadNewTask(selectedDifficulty = difficulty, {overrideTaskType = null, avoidSentence = ""} = {}) {
        if (!selectedDifficulty && !nextRule) return;
        const run = evaluationRunRef.current;
        const isCurrent = () => mountedRef.current && run === evaluationRunRef.current;

        try {
            setControlsDisabled(true);
            setPracticeQueueEmpty(false);
            setIsError(false);
            setLoadError("");
            setAnswer("");
            setGapSelected(null);
            setWeakRules([]);

            const hasAnyPreload = !!(nextTextToTranslate && nextRules && nextRules.length > 0);
            const hasPreload = hasAnyPreload
                && (gapsAvailable || Number(nextTaskType ?? 0) !== 1);

            if (hasAnyPreload && !hasPreload) {
                setNextTextToTranslate("");
                setNextTextToTranslateOriginal("");
                setNextRules([]);
                setNextHint(null);
                setNextTaskType(0);
                setNextOptions([]);
            }
            const cacheKey = buildTaskCacheKey({
                levelKey: nextLevel,
                ruleId: nextRule,
                taskTypeOverride: overrideTaskType,
            });
            const isUsableTask = async (task) => {
                const gap = Number(task?.taskType ?? 0) === 1;
                if (!matchesTrainerFocus(task) || task.feedbackState || task.allowed === false || (!gapsAvailable && gap)) return false;
                const settings = await getPracticeSettings({nextLevel, nextRule, selectedDifficulty, taskType: gap ? 1 : 0});
                const target = task.exercise ?? (gap ? {focus: "grammar", rule: task.rules?.[0]} : null);
                if (isCalibrationNow() && !nextRule && !settings.fixedRule && !settings.rulePool.includes(target?.rule)) return false;
                return canUseTranslationExercise(target, undefined, {...settings, resume: true, displayed: task.displayed});
            };
            const candidate = await upcomingTask.current.consume(cacheKey);
            if (!isCurrent()) return;
            const prepared = matchesTrainerFocus(candidate) && (!isCalibrationNow() || nextRule
                || marathonService.isInMarathon() || getCalibrationSettings().rulePool.includes(candidate.exercise?.rule)) ? candidate : null;
            if (prepared) {
                setCachedTrainingTask(cacheKey, prepared);
                const {seed, skip} = getSeed();
                saveSeed({seed, skip: prepared.skip ?? skip + 1});
            }
            const cachedTaskCandidate = prepared ?? getCachedTrainingTask(cacheKey);
            const cachedTask = prepared ?? (await isUsableTask(cachedTaskCandidate) ? cachedTaskCandidate : null);
            if (!isCurrent()) return;

            if (cachedTaskCandidate && !cachedTask) {
                clearCachedTrainingTask(cacheKey);
            }

            if (cachedTask) {
                applyTask(cachedTask);
                currentTaskCacheKeyRef.current = cacheKey;
                setNextTextToTranslate("");
                setNextTextToTranslateOriginal("");
                setNextRules([]);
                setNextHint(null);
                setNextTaskType(0);
                setNextOptions([]);
            } else if (!hasPreload) {
                const {seed, skip} = getSeed();
                saveSeed({seed, skip});

                let requestError;
                const task = await prefetchTrainingTask(cacheKey, async () => {
                    try {
                        return taskFromData(await fetchNextSentence({
                            nextLevel,
                            nextRule,
                            selectedDifficulty,
                            seed,
                            skip,
                            overrideTaskType,
                            avoidSentence,
                        }));
                    } catch (error) {
                        requestError = error;
                        throw error;
                    }
                });

                if (!isCurrent()) return;
                if (!task) throw requestError ?? new Error("Failed to load training task.");

                setCachedTrainingTask(cacheKey, task);
                currentTaskCacheKeyRef.current = cacheKey;
                applyTask(task);

                saveSeed({seed, skip: task.skip ?? (skip + 1)});
                if (task.allowed === false) {
                    setLocked(true);
                    setWaitTimeSeconds(task.waitTimeSeconds);
                }
            } else {
                // Apply preloaded task
                const preloadedTask = {
                    taskType: Number(nextTaskType ?? 0),
                    textToTranslate: nextTextToTranslate,
                    textToTranslateOriginal: nextTextToTranslateOriginal,
                    rules: nextRules,
                    hint: nextHint,
                    options: nextOptions,
                };

                cacheCurrentTask(preloadedTask, cacheKey);
                applyTask(preloadedTask);

                // consume preload
                setNextTextToTranslate("");
                setNextTextToTranslateOriginal("");
                setNextRules([]);
                setNextHint(null);
                setNextTaskType(0);
                setNextOptions([]);
            }
        } catch (e) {
            if (!isCurrent()) return;
            if (e?.code === "PRACTICE_QUEUE_EMPTY") {
                setPracticeQueueEmpty(true);
                return;
            }
            console.error(e);
            setLoadError(translationFailureMessage(e, e?.code?.startsWith("AI_")
                ? mobileText("Генерація речень тимчасово недоступна.", "Sentence generation is temporarily unavailable.")
                : mobileText("Не вдалося завантажити завдання.", "Could not load the exercise.")));
            setIsError(true);

            try {
                callAccountVerifyApi(ACTION_TYPES.ERROR_TRANSLATOR).then();
            } catch {}

        } finally {
            if (isCurrent()) setControlsDisabled(false);
        }
    }

    // -----------------------------
    // Evaluate current task
    // -----------------------------
    function evaluateCurrentTask() {
        if (isQuotaLocked || isEvaluating) return Promise.resolve();
        return startTrainingEvaluation(currentTaskCacheKeyRef.current, exercise?.id, runCurrentEvaluation);
    }

    function resumeEvaluation(cacheKey, task) {
        const check = getTrainingEvaluation(cacheKey, task.exercise?.id);
        if (!check) return;
        setIsEvaluating(check.pending);
        const owner = evaluationOwner();
        check.promise.then(outcome => {
            if (!mountedRef.current || currentTaskCacheKeyRef.current !== cacheKey || evaluationOwner() !== owner) return;
            if (outcome?.task) applyTask(outcome.task);
            if (outcome?.quota) updateQuota(outcome.quota);
            if (outcome?.limit) showTranslationLimit(outcome.limit.waitTimeSeconds);
            if (outcome?.error) setLoadError(outcome.error);
            setIsEvaluating(false);
            setIsDetailedFeedbackLoading(false);
        });
    }

    async function runCurrentEvaluation() {
        const requestOwner = evaluationOwner();
        const requestLocale = localizationService.getLocale();
        if (isQuotaLocked) return;
        const userAns =
            taskType === "gap" ? String(gapSelected ?? "").trim() : answer.trim();

        if (taskType === "gap" && !gapSelected && gapSelected !== "") {
            setHint("Select an option before checking.");
            return;
        }
        if (taskType !== "gap" && !userAns) {
            setHint("Enter your translation before checking.");
            return;
        }

        let evaluationAbortController = null;
        let limitResponse = null;

        try {
            setLoadError("");
            setIsEvaluating(true);
            setIsDetailedFeedbackLoading(true);
            setQuickVerdict(null);
            setIsQuickFeedbackPending(false);
            setHint("");
            setWeakRules([]);
            setViolatedRule("");
            setCorrectAnswer("");
            setNaturalAnswer("");
            setVocabularyFeedback("");

            const {seed, skip} = getSeed();
            logInfo("evaluating answer...");

            const currentTaskTypeParam = taskType === "gap" ? "1" : "0";
            const evaluationRun = evaluationRunRef.current + 1;
            evaluationRunRef.current = evaluationRun;
            const evaluationParams = {
                freeTraining,
                textToTranslate: taskType === "gap" ? (gapSentence || "") : (textToTranslate || ""),
                textToTranslateOriginal: taskType === "gap" ? (gapSentence || "") : (textToTranslateOriginal || ""),
                translation: userAns,
                rules,
                ...(taskType === "gap" ? { options: gapOptions } : {}),
                seed,
                skip,
                task_type: currentTaskTypeParam,
                use_same_task_type: getUseSameTaskType(),
                userLocale: localizationService.getLocale(),
                ...(exercise && { practice: {...exercise, knownVocabulary: buildVocabularyContext(
                    userAns, textToTranslate, exercise.target?.word, localizationService.getLocale(),
                )} }),
            };

            evaluationAbortController = new AbortController();
            activeEvaluationRef.current = evaluationAbortController;
            const { signal } = evaluationAbortController;
            const stopOnLimit = (response) => {
                if (!response?.isLimitReached && response?.status !== 429) {
                    return response;
                }

                limitResponse = response;
                evaluationAbortController.abort();
                const error = new Error("TRANSLATION_LIMIT_REACHED");
                error.code = "TRANSLATION_LIMIT_REACHED";
                error.limitResponse = response;
                throw error;
            };
            if (exercise) {
                // Regular practice prepares while the learner types. Calibration waits for grading.
                const calibrating = isCalibrationNow() && !nextRule && !marathonService.isInMarathon();
                if (!calibrating) prefetchUpcomingTask({exercise, textToTranslate, taskType: 0});
                const data = await withMinimumEvaluationDuration(() => callTranslateAPI(evaluationParams, { signal })).then(stopOnLimit);
                if (evaluationRunRef.current !== evaluationRun || evaluationOwner() !== requestOwner
                    || localizationService.getLocale() !== requestLocale) return;
                if (!data.allowed || !data.assessment) throw new Error("Missing translation assessment.");
                updateQuota(data);
                const result = data.assessment;
                if (exercise.focus === "word" && result.target) setExercise({...exercise, target: result.target});
                const wordHint = assistanceRef.current === "wordHint" || assistanceRef.current === "revealed";
                const grammarHint = assistanceRef.current === "grammarHint" || assistanceRef.current === "revealed";
                const evaluatedAt = Date.now();
                const prevAttemptsLeft = (exercise.focus === "grammar" && ["correct", "incorrect"].includes(result.grammar))
                    || result.otherGrammar?.length || result.usedGrammar?.length
                    ? getOverallAccuracy()?.attemptsLeft : undefined;
                const recorded = recordTranslationOutcome({ ...exercise, sentence: textToTranslate }, result, {
                    assisted: assistanceRef.current === "revealed", wordHint, grammarHint, now: evaluatedAt, locale: localizationService.getLocale(),
                });
                const primaryGrammarResult = recorded.grammarResults?.[exercise.rule];
                const primaryOutcome = primaryGrammarResult?.outcome || result.grammar;
                const primaryGrammarScored = recorded.grammar && ["correct", "incorrect"].includes(primaryOutcome);
                if (primaryGrammarScored) {
                    addAnswer([Number(primaryOutcome === "correct")], [exercise.rule], exercise.level, {
                        variants: primaryGrammarResult?.variants,
                        practiceId: exercise.id, sentence: textToTranslate, assisted: grammarHint, now: evaluatedAt,
                    });
                }
                for (const rule of recorded.otherGrammar ?? []) {
                    const level = Object.entries(LEVEL_RULES).find(([, rules]) => rules.includes(rule))?.[0];
                    addAnswer([0], [rule], level, {practiceId: exercise.id, sentence: textToTranslate, variants: recorded.grammarResults?.[rule]?.variants,
                        assisted: grammarHint || wordHint, now: evaluatedAt});
                }
                for (const rule of recorded.usedGrammar ?? []) {
                    const level = Object.entries(LEVEL_RULES).find(([, rules]) => rules.includes(rule))?.[0];
                    addAnswer([1], [rule], level, {practiceId: exercise.id, sentence: textToTranslate, variants: recorded.grammarResults?.[rule]?.variants,
                        assisted: grammarHint || wordHint, now: evaluatedAt});
                }
                if (primaryGrammarScored || recorded.otherGrammar?.length || recorded.usedGrammar?.length) {
                    if (prevAttemptsLeft === 1 && getOverallAccuracy()?.attemptsLeft === 0) trackMetaCustomEvent("CompleteEvaluation");
                    emit("weeklyProgressUpdate");
                }
                if (recorded.word || recorded.vocabulary || result.otherWords?.length) emit("vocabularyUpdated");
                if (freeTraining) emit("marathonProgressUpdateHardRefresh");
                const feedbackResult = {...result, queuedPhrasalVerb: recorded.queuedPhrasalVerb === true};
                rememberFeedback(feedbackResult, "next", exercise, userAns);
                setAssessment(feedbackResult);
                setIsDetailedFeedbackLoading(false);
                setMode("next");
                saveSeed({ seed, skip: data.skip ?? skip + 1 });
                if (calibrating && mountedRef.current) {
                    upcomingTask.current.clear();
                    prefetchUpcomingTask({exercise, textToTranslate, taskType: 0}, {afterEvaluation: true});
                }
                if (mountedRef.current) onAnswerEvaluated();
                return {task: getCachedTrainingTask(currentTaskCacheKeyRef.current), quota: data};
            }

            throw Object.assign(new Error("This exercise needs the updated trainer."), {code: "PRACTICE_UNAVAILABLE"});
        } catch (e) {
            evaluationAbortController?.abort();
            if (e?.name === "AbortError" && !limitResponse) return;
            if (limitResponse || e?.code === "TRANSLATION_LIMIT_REACHED") {
                showTranslationLimit(
                    limitResponse?.waitTimeSeconds ?? e?.limitResponse?.waitTimeSeconds ?? 0,
                );
                return {limit: limitResponse || e?.limitResponse || {waitTimeSeconds: 0}};
            }

            setIsQuickFeedbackPending(false);
            setIsDetailedFeedbackLoading(false);
            setNaturalAnswer("");
            console.error(e);
            setLoadError(translationFailureMessage(e, mobileText(
                "Не вдалося перевірити відповідь. Спробуйте ще раз.",
                "We couldn’t check your answer. Please try again.",
            )));
            if (exercise) {
                setMode("check");
                return {error: translationFailureMessage(e, mobileText(
                    "Не вдалося перевірити відповідь. Спробуйте ще раз.",
                    "We couldn’t check your answer. Please try again.",
                ))};
            }
            setIsError(true);

            try {
                callAccountVerifyApi(ACTION_TYPES.ERROR_TRANSLATOR).then();
            } catch {}
        } finally {
            if (activeEvaluationRef.current === evaluationAbortController) activeEvaluationRef.current = null;
            setIsEvaluating(false);
        }
    }

    function handleKeyDown(e) {
        if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
            e.preventDefault();
            onMainButtonClick().then(_ => {});
        }
        if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            onMainButtonClick().then(_ => {});
        }
    }

    // -----------------------------
    // Main button (Check / Next)
    // -----------------------------
    async function onMainButtonClick() {
        if (textareaRef.current === document.activeElement) {
            textareaRef.current.blur();
        }

        if (isQuotaLocked) return;

        if (!getCookieConsent()) {
            setCookieOpen(true);
            await callAccountVerifyApi(ACTION_TYPES.MODAL_SHOWN_COOKIES);
            return;
        }

        if (mode === "check") {
            await evaluateCurrentTask();
            return;
        }

        await advanceTranslation();
    }

    async function advanceTranslation() {
        if (isQuotaLocked) {showTranslationLimit(Math.max(0, Math.ceil((freeCheckAvailableAt-Date.now())/1000))); return;}
        activeTrainerAnimationRef.current?.animation.emit(TRAINER_ANIMATION_EVENTS.NEXT_SENTENCE);
        const previousSentence = textToTranslate;
        if (exercise) clearCurrentTaskCache();
        resetCurrentTaskOnly();
        resetToLoadingPlaceholders();
        setExercise(null);
        setAssessment(null);
        setLoadError("");

        const override = isCalibrationNow() ? 0 : getRequestedTaskType();
        const diff = upcomingTask.current.plannedDifficulty(buildTaskCacheKey({taskTypeOverride: override})) || randomDifficulty(level);
        setDifficulty(diff);

        await loadNewTask(diff, { overrideTaskType: override, avoidSentence: previousSentence });
    }

    function showTranslationExample() {
        if (isQuotaLocked) return;
        if (!exercise?.examples?.length) return;
        assistanceRef.current = "revealed";
        recordTranslationHelp(exercise.id, "revealed");
        recordTranslationOutcome({ ...exercise, sentence: textToTranslate }, { grammar: "seen", word: "seen" }, {
            assisted: true, locale: localizationService.getLocale(),
        });
        if (exercise.focus === "word") emit("vocabularyUpdated");
        displayTranslationExample(exercise);
    }

    function displayTranslationExample(task) {
        const result = {revealed: true, correctAnswer: task.examples[0]};
        rememberFeedback(result, "next", task);
        setAssessment(result);
        setMode("next");
    }

    function closeLimitModal() {
        setLimitModalOpen(false);
        setIsEvaluating(false);
        setIsDetailedFeedbackLoading(false);
        setIsQuickFeedbackPending(false);
    }

    function showTranslationLimit(seconds = 0) {
        setIsQuickFeedbackPending(false);
        setIsDetailedFeedbackLoading(false);
        setNaturalAnswer("");
        setHint("");
        setLoadError("");
        setWaitTimeSeconds(seconds || 0);
        setLimitModalOpen(true);
        setLocked(true);
        setMode("check");
    }

    function retryCurrentTask() {
        if (assessment) rememberFeedback(assessment, "check", exercise, "");
        flushSync(() => {
            setAnswer("");
            setAssessment(null);
            setLoadError("");
            evaluationRunRef.current += 1;
            setMode("check");
            setCorrectAnswer("");
            setNaturalAnswer("");
            setWeakRules([]);
            setQuickVerdict(null);
            setIsQuickFeedbackPending(false);
            setHint("");
            setIsDetailedFeedbackLoading(false);
            setIsEvaluating(false);

        });
        // Focus during the tap event so mobile browsers can open the keyboard.
        if (taskType !== "gap") textareaRef.current?.focus({preventScroll: true});
    }

    // -----------------------------
    // Mode switch handling (your latest rule)
    // -----------------------------
    async function onTaskModeSelected(newMode) {
        if (taskModeLocked) return;

        if (newMode === taskMode) return;

        saveTaskMode(newMode);

        // Combined: DOES NOT reset anything (only affects upcoming tasks)
        if (newMode === "combined") {
            setTaskMode("combined");
            // start upcoming tasks with translation
            if (gapsAvailable) setNextRequestedTaskType(0);
            return;
        }

        // If user selected opposite mode (translations/gaps): reset + load fresh task of that mode
        setTaskMode(newMode);

        // Force same type for subsequent tasks in this mode
        if (newMode === "translations") setNextRequestedTaskType(0);
        if (newMode === "gaps") setNextRequestedTaskType(1);

        // hard reset everything to avoid mixing tasks
        invalidateBothTasks();
        resetToLoadingPlaceholders();

        // Load a fresh task of selected mode
        const forced = newMode === "gaps" ? 1 : 0;
        await loadNewTask(difficulty, {overrideTaskType: forced});
    }

    const loadedLevelRef = useRef(null);

    useLayoutEffect(() => {
        // Restore a displayed, unanswered task before paint when this route remounts.
        const cacheKey = buildTaskCacheKey();
        if (loadedLevelRef.current === cacheKey) return;

        loadedLevelRef.current = cacheKey;
        const candidate = getResumableTrainingFeedback(cacheKey) || getResumableTrainingTask(cacheKey);
        const resumedTask = matchesTrainerFocus(candidate) ? candidate : null;
        if (candidate && !resumedTask) clearCachedTrainingTask(cacheKey);

        invalidateBothTasks({preserveUpcoming: true});
        setLevel(nextLevel);
        if (resumedTask) {
            setDifficulty(randomDifficulty(nextLevel));
            currentTaskCacheKeyRef.current = cacheKey;
            applyTask(resumedTask);
            resumeEvaluation(cacheKey, resumedTask);
            setControlsDisabled(false);
            return;
        }
        // The very first calibration task is available before authentication or network work.
        // Existing sessions and rule-specific practice keep their normal target selection.
        if (freeTraining && nextLevel === "managed" && !nextRule && !marathonService.isInMarathon()
            && getAllAnswersCount() === 0 && readTranslationPractice().position === 0) {
            const {seed, skip} = getSeed();
            const id = window.crypto?.randomUUID?.() || `initial-${Date.now()}-${Math.random().toString(36).slice(2)}`;
            const initialTask = createInitialTranslationTask({locale: localizationService.getLocale(), id, skip: skip + 1});
            if (initialTask) {
                setDifficulty("B1");
                cacheCurrentTask(initialTask, cacheKey);
                saveSeed({seed, skip: initialTask.skip});
                applyTask(initialTask);
                setControlsDisabled(false);
                return;
            }
        }
        initCalibration().then();
    }, [nextLevel, nextRule]);

    const initCalibration = async () => {
        const diff = randomDifficulty(nextLevel);
        setDifficulty(diff);

        const { isCalibration } = getTrainingLevel();

        setTaskModeLocked(!!isCalibration || (freeTraining && await marathonService.isMarathonView(true)));
        setTaskModeLockReason("");
        if (taskMode === "combined") setNextRequestedTaskType(0);

        resetToLoadingPlaceholders();

        const initialOverride = isCalibrationNow() ? 0 : getRequestedTaskType();
        loadNewTask(diff, { overrideTaskType: initialOverride }).then(_ => {});
    }

    // Focus textarea only for translation tasks
    useEffect(() => {
        if (taskType === "gap") return;
        if (mode === "check" && shouldAutoFocusTrainerInput && textareaRef.current && !loading) {
            textareaRef.current.focus({ preventScroll: true });
        }
    }, [mode, loading, taskType, shouldAutoFocusTrainerInput]);

    // Also enforce lock if difficulty changes away from A1
    useEffect(() => {
        if (!difficulty) return;

        initCalibrationSimple().then();
    }, [difficulty]);

    const initCalibrationSimple = async () => {
        const { isCalibration } = getTrainingLevel();

        setTaskModeLocked(!!isCalibration || (freeTraining && await marathonService.isMarathonView(true)));
        setTaskModeLockReason("");
        if (taskMode === "combined") setNextRequestedTaskType(0);
    }

    return practiceQueueEmpty ? (
        <div role="status" style={{width: "100%", maxWidth: 520, margin: "auto", textAlign: "center", color: theme.text}}>
            <h2>{mobileText("Усі доступні завдання виконано", "All available exercises are complete")}</h2>
            <p>{mobileText(
                "Повернися до повторення пізніше або обери окреме правило.",
                "Come back for your next review, or choose a specific rule.",
            )}</p>
            <button type="button" onClick={() => reloadApp()} style={{
                marginTop: 16, padding: "12px 20px", border: 0, borderRadius: 12,
                background: theme.dark, color: "#fff", cursor: "pointer", font: "inherit",
            }}>{mobileText("Перевірити знову", "Check again")}</button>
        </div>
    ) : isError ? isMobileAnimation ? (
        <MobileExerciseError
            message={loadError === mobileText("Не вдалося завантажити завдання.", "Could not load the exercise.")
                ? undefined : loadError}
            onRetry={() => reloadApp()}
        />
    ) : (
        <div
            role="alert"
            style={{
                alignSelf: "center",
                width: "100%",
                maxWidth: 520,
                fontSize: 16,
                lineHeight: 1.45,
                fontWeight: 400,
                textAlign: "center",
                color: "#000",
            }}
        >
            <div style={{fontSize: 18, fontWeight: 600, marginBottom: 6}}>
                {loadError || mobileText("Не вдалося завантажити завдання.", "Could not load the exercise.")}
            </div>
            <button type="button" onClick={() => reloadApp()} style={{
                marginTop: 16, padding: "12px 20px", border: 0, borderRadius: 12,
                background: theme.dark, color: "#fff", cursor: "pointer", font: "inherit",
            }}>{mobileText("Спробувати ще раз", "Try again")}</button>
        </div>
    ) : (
        <section id="trainer" className="gl-evaluation-host" style={gridStyle} aria-busy={isEvaluating}>
            <SkeletalAnimation skeleton={shakespeareAnimation.skeleton} />
            <SkeletalAnimation skeleton={busAnimation.skeletons.busSkeleton} />
            <SkeletalAnimation skeleton={busAnimation.skeletons.peelSkeleton} />
            {loadError && <p role="alert">{loadError}</p>}
            <FrogEvaluationAnimation active={isEvaluating} />
            {((isMobileAnimation && !assessment) || mode === "check" || loading) && (
                <TaskCard
                    waitTimeSeconds={freeCheckSecondsLeft}
                    hint={
                        taskType === "gap" || exercise?.focus === "word"
                            ? null
                            : (exercise || freeTraining ? taskHint : null)
                    }
                    theme={theme}
                    taskText={renderedTaskText}
                    targetRule={exercise ? exercise.rule : rules[0]}
                    exerciseFocus={exercise?.focus}
                    exerciseTarget={exercise?.target}
                    exerciseContext={exercise?.context}
                    exerciseExamples={exercise?.examples}
                    exerciseVariantId={exercise?.variantId}
                    onHint={exercise?.focus === "grammar" ? () => {
                        if (assistanceRef.current !== "revealed") {
                            assistanceRef.current = "grammarHint";
                            recordTranslationHelp(exercise.id, "grammarHint");
                        }
                    } : undefined}
                    onShowExample={exercise && !loading && !isEvaluating && mode === "check" ? showTranslationExample : undefined}
                    onReplaceExercise={exercise && !loading && !isEvaluating && mode === "check" ? advanceTranslation : undefined}
                    answer={answer}
                    setAnswer={updateAnswer}
                    isInputDisabled={loading || isEvaluating || mode === "next"}
                    reviewing={mode === "next"}
                    mainBtnText={isMobileAnimation
                        ? (mode === "check" ? mobileText("Перевірити", "Check answer") : mobileText("Далі", "Continue"))
                        : mode === "check"
                        ? 'Check answer'
                        : 'NEXT SENTENCE'}
                    onMainButtonClick={onMainButtonClick}
                    loading={loading}
                    actionDisabled={isEvaluating}
                    textareaRef={textareaRef}
                    onKeyDown={handleKeyDown}
                    locked={isQuotaLocked}
                    account={account}
                    onSignIn={() => setQuotaLoginOpen(true)}

                    taskType={taskType}
                    gapOptions={gapOptions}
                    gapSelected={gapSelected}
                    setGapSelected={setGapSelected}

                    // ✅ mode selector props
                    taskMode={taskMode}
                    setTaskMode={onTaskModeSelected}
                    taskModeLocked={taskModeLocked}
                    taskModeLockReason={taskModeLockReason}
                />
            )}

            {mode === "next" && assessment && (
                <TranslationPracticeResult
                    isMobile={isMobileAnimation}
                    assessment={assessment} exercise={exercise} source={textToTranslate} answer={answer}
                    onContinue={advanceTranslation}
                    onRetry={retryCurrentTask}
                />
            )}

            {mode === "next" && !assessment && (
                <ResultCard
                    theme={theme}
                    hint={hint}
                    sourceSentence={taskType === "translate" ? textToTranslate : ""}
                    userAnswer={taskType === "gap" ? String(gapSelected ?? "") : answer}
                    correctAnswer={correctAnswer}
                    naturalAnswer={naturalAnswer}
                    rules={rules}
                    violatedRule={violatedRule}
                    weakRules={weakRules}
                    vocabularyFeedback={vocabularyFeedback}
                    onRetry={retryCurrentTask}
                    quickVerdict={quickVerdict}
                    isDetailedLoading={isDetailedFeedbackLoading}
                    isQuickFeedbackPending={isQuickFeedbackPending}
                    onContinue={onMainButtonClick}
                />
            )}

            {quotaLoginOpen && <LoginModal forceLogin theme={theme} account={account} open onClose={() => {setQuotaLoginOpen(false); void loadAccount();}} />}
            <LimitModal
                waitTimeSeconds={waitTimeSeconds}
                isLimitReached={true}
                theme={theme}
                open={limitModalOpen}
                onClose={closeLimitModal}
            />

            {/*<MarathonInfoModal*/}
            {/*    open={limitModalOpen}*/}
            {/*    onClose={() => setLimitModalOpen(false)}*/}
            {/*    theme={theme}*/}
            {/*    account={account}               // from callAccountInfoApi()*/}
            {/*    ruleIds={[]}         // exactly 7 items*/}
            {/*/>*/}


            {termsOpen && (
                <TermsOfUseModal
                    readOnly
                    theme={theme}
                    onClose={() => {
                        setTermsOpen(false);
                        setCookieOpen(true);
                    }}
                />
            )}

            {cookieOpen && !termsOpen && (
                <CookieConsentModal
                    theme={theme}
                    onAccept={async () => {
                        setCookieOpen(false);
                        acceptCookies();
                        ensureAnalytics();
                        if (localStorage.getItem("teacher") === "true") trackPageView("/greetings");
                        trackPageView(window.location.pathname);
                        trackMetaCustomEvent("StartUsing");

                        await callAccountVerifyApi(ACTION_TYPES.BUTTON_CLICK_ACCEPT_COOKIES);
                        await onMainButtonClick();
                    }}
                    onReject={async () => {
                        setCookieOpen(false);
                        rejectCookies();

                        await callAccountVerifyApi(ACTION_TYPES.BUTTON_CLICK_REJECT_COOKIES);
                        await onMainButtonClick();
                    }}
                    onOpenPolicy={async () => {
                        setCookieOpen(false);
                        setTermsOpen(true);
                        await callAccountVerifyApi(ACTION_TYPES.MODAL_SHOWN_TOU);
                    }}
                />
            )}
        </section>
    );
}
