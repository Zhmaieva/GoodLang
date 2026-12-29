// Remove presentation-only dialogue prefixes from standalone translation sentences.
// Multiple speaker turns (including inline dialogue), internal dashes and minus signs stay intact.
const LEADING_TURN = /^\s*[—–―-][\t \u00a0]+(?=[\p{L}«“"'])/u;
const TURN = /(?:^|[\r\n.!?…。！？])[\t \u00a0]*[—–―-][\t \u00a0]+(?=[\p{L}«“"'])/gu;
export function normalizeSentenceFormatting(text) {
    if (typeof text !== 'string' || !LEADING_TURN.test(text)) return text;
    if ([...text.matchAll(TURN)].length > 1) return text;
    return text.replace(LEADING_TURN, '');
}
export function normalizeTranslationSample(sample) {
    if (!sample || typeof sample !== 'object') return sample;
    const text = normalizeSentenceFormatting(sample.text);
    const en = Array.isArray(sample.en) ? sample.en.map(normalizeSentenceFormatting) : sample.en;
    if (text === sample.text && (!Array.isArray(en) || en.every((value, index) => value === sample.en[index]))) return sample;
    const evidence = Array.isArray(sample.exampleEvidence) ? sample.exampleEvidence.map(item => item && typeof item === 'object' ? ({...item,
        ...Object.fromEntries(['grammarChecks', 'usedWords'].filter(key => Array.isArray(item[key]))
            .map(key => [key, item[key].map(entry => entry && typeof entry === 'object' ? ({...entry, fragment: normalizeSentenceFormatting(entry.fragment)}) : entry)])),
    }) : item) : null;
    return {...sample, text, ...(Array.isArray(en) && {en}), ...(evidence && {exampleEvidence: evidence})};
}
export function normalizeTrainingTask(task) {
    if (!task || typeof task !== 'object' || Number(task.taskType ?? 0) !== 0) return task;
    const textToTranslate = normalizeSentenceFormatting(task.textToTranslate);
    const textToTranslateOriginal = normalizeSentenceFormatting(task.textToTranslateOriginal);
    const examples = Array.isArray(task.exercise?.examples) ? task.exercise.examples.map(normalizeSentenceFormatting) : null;
    if (textToTranslate === task.textToTranslate && textToTranslateOriginal === task.textToTranslateOriginal
        && (!examples || examples.every((value, index) => value === task.exercise.examples[index]))) return task;
    return {...task, textToTranslate, ...(Object.hasOwn(task, 'textToTranslateOriginal') && {textToTranslateOriginal}),
        ...(examples && {exercise: {...task.exercise, examples}})};
}
