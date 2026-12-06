import catalogue from "../../../../shared/phrasalVerbs.json" with {type: "json"};

const normalized = (word) => String(word ?? "").trim().toLowerCase();
const phrasalVerbs = new Set(catalogue.map(({word}) => normalized(word)));

export function isPhrasalVerbExercise(exercise) {
    return exercise?.focus === "word" && phrasalVerbs.has(normalized(exercise.target?.word));
}

export function vocabularyExerciseInstruction(exercise) {
    return isPhrasalVerbExercise(exercise)
        ? ["Використай фразове дієслово.", "Use a phrasal verb."]
        : ["Практика словникового запасу.", "Vocabulary practice."];
}

export function hasUnusedTargetPhrasalVerb(exercise, assessment) {
    return isPhrasalVerbExercise(exercise) && !assessment?.revealed
        && ["correct", "incorrect"].includes(assessment?.meaning) && assessment.word === "untested"
        && !assessment.usedWords?.some(({word}) => normalized(word) === normalized(exercise.target.word));
}
