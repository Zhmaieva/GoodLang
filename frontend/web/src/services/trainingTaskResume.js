import {getGrammarVariant} from "../../../../shared/grammarVariants.mjs";
import {getCachedTrainingTask} from "./trainingTaskCache.js";
import {canUseTranslationExercise, readTranslationPractice} from "./translationPractice.js";

// Only already displayed, unanswered exercises can bypass asynchronous queue loading.
// Fresh prefetched exercises still pass through the normal selection and validation flow.
export function getResumableTrainingTask(cacheKey) {
    const task = getCachedTrainingTask(cacheKey);
    if (task?.feedbackState || !task || task.allowed === false || Number(task.taskType ?? 0) !== 0 || !task.exercise?.id) return null;
    const state = readTranslationPractice();
    if (!task.displayed && !state.recent.some(({id}) => id === task.exercise.id)) return null;
    return canUseTranslationExercise(task.exercise, state, {resume: true, displayed: task.displayed}) ? task : null;
}


// A checked exercise remains a result (or an explicit retry), never a newly scored task.
// This restores the visible screen without recording another attempt or advancing the queue.
export function getResumableTrainingFeedback(cacheKey) {
    const task = getCachedTrainingTask(cacheKey);
    const state = task?.feedbackState;
    if (!task || task.allowed === false || Number(task.taskType ?? 0) !== 0 || !task.exercise?.id
        || !["next", "check"].includes(state?.mode)
        || typeof task.draftAnswer !== "string"
        || (!state.assessment?.revealed && !["correct", "incorrect", "uncertain"].includes(state.assessment?.meaning))) return null;
    if (task.exercise.focus === "grammar" && !getGrammarVariant(task.exercise.rule, task.exercise.variantId)) return null;
    if (!task.displayed && !readTranslationPractice().recent.some(({id}) => id === task.exercise.id)) return null;
    return task;
}
