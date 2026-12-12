import {getCachedTrainingTask} from "./trainingTaskCache.js";
import {canUseTranslationExercise, readTranslationPractice} from "./translationPractice.js";

// Only already displayed, unanswered exercises can bypass asynchronous queue loading.
// Fresh prefetched exercises still pass through the normal selection and validation flow.
export function getResumableTrainingTask(cacheKey) {
    const task = getCachedTrainingTask(cacheKey);
    if (!task || task.allowed === false || Number(task.taskType ?? 0) !== 0 || !task.exercise?.id) return null;
    const state = readTranslationPractice();
    if (!state.recent.some(({id}) => id === task.exercise.id)) return null;
    return canUseTranslationExercise(task.exercise, state, {resume: true}) ? task : null;
}
