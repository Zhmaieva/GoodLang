import IonicText from "../IonicText.jsx";
import MobileAnswerFeedback from "../mobile/MobileAnswerFeedback.jsx";
import { RULE_LABELS } from "../../utils/rules.js";
import { mobileCopy as t } from "../mobile/mobileCopy.js";
import "./translationPractice.css";
import {isVocabularyExcluded} from "../../../../../shared/vocabularyWords.mjs";
import {hasUnusedTargetPhrasalVerb} from "../../services/phrasalVerbPractice.js";
import {getGrammarVariant} from "../../../../../shared/grammarVariants.mjs";

const labels = {
    correct: ["Правильно", "Correct"],
    incorrect: ["Потрібно виправити", "Needs correction"],
    untested: ["Не перевірено", "Not tested"],
    notUsed: ["Не використано", "Not used"],
    uncertain: ["Недостатньо даних", "Not enough evidence"],
};

export default function TranslationPracticeResult({ assessment, exercise, source, answer, onContinue, onRetry, isMobile = false }) {
    const { meaning, grammar, word, feedback, correctAnswer, naturalAnswer, revealed } = assessment;
    const targetNotUsed = hasUnusedTargetPhrasalVerb(exercise, assessment);
    const checks = (Array.isArray(assessment.grammarChecks) ? assessment.grammarChecks : [])
        .filter((check) => getGrammarVariant(check?.rule, check.variantId) && ["correct", "incorrect"].includes(check.outcome));
    const partLabel = (rule, id) => {
        const part = getGrammarVariant(rule, id);
        return `${RULE_LABELS[rule] ?? rule}${part ? ` · ${t(part.uk, part.en)}` : ""}`;
    };
    const grammarErrors = (Array.isArray(assessment.otherGrammar) ? assessment.otherGrammar : []).filter((item) =>
        item?.outcome === "incorrect" && Object.hasOwn(RULE_LABELS, item.rule)
        && (exercise.focus !== "grammar" || item.rule !== exercise.rule));
    const usedGrammar = (Array.isArray(assessment.usedGrammar) ? assessment.usedGrammar : []).filter((item) =>
        item?.outcome === "correct" && Object.hasOwn(RULE_LABELS, item.rule)
        && (exercise.focus !== "grammar" || item.rule !== exercise.rule) && !grammarErrors.some(({rule}) => rule === item.rule));
    const targetIncorrect = exercise.focus === "word" ? word === "incorrect" : grammar === "incorrect";
    const vocabularyErrors = (Array.isArray(assessment.otherWords) ? assessment.otherWords : [])
        .some((item) => ["spelling", "word_fit", "omission"].includes(item?.kind));
    const hasErrors = meaning === "incorrect" || targetIncorrect || grammarErrors.length > 0
        || checks.some(({outcome}) => outcome === "incorrect") || vocabularyErrors;
    const accepted = !revealed && meaning === "correct" && !hasErrors;
    const title = revealed ? t("Приклад перекладу", "Example translation")
        : hasErrors ? t("Є що виправити", "A few things to fix")
            : meaning === "correct" ? t("Переклад зараховано", "Translation accepted")
                : t("Потрібна ще одна перевірка", "Needs another check");
    const outcomes = [
        ["meaning", t("Зміст перекладу", "Meaning"), meaning],
        ...(exercise.focus === "word"
            ? isVocabularyExcluded(exercise.target) ? [] : [["word", exercise.target.word, targetNotUsed ? "notUsed" : word]]
            : [["grammar", partLabel(exercise.rule, exercise.variantId), grammar]]),
        ...grammarErrors.filter(({rule}) => !checks.some((check) => check.rule === rule))
            .map(({rule}) => [`grammar:${rule}`, RULE_LABELS[rule], "incorrect"]),
        ...usedGrammar.filter(({rule}) => !checks.some((check) => check.rule === rule))
            .map(({rule}) => [`grammar:${rule}`, RULE_LABELS[rule], "correct"]),
        ...checks.filter((check) => exercise.focus !== "grammar" || check.rule !== exercise.rule || check.variantId !== exercise.variantId)
            .map(({rule, variantId, outcome}) => [`part:${rule}:${variantId}`, partLabel(rule, variantId), outcome]),
    ];

    const notes = [];
    const addNote = (kind, fragment, correction, label, explanation) => {
        if (notes.some(note => note.kind === kind && note.fragment === fragment && note.correction === correction)) return;
        notes.push({kind, fragment, correction, label, explanation});
    };
    if (!revealed) {
        [...grammarErrors, ...checks.filter(check => check.outcome === "incorrect")].forEach(({fragment, correction, rule, explanation}) =>
            addNote("grammar", fragment, correction, RULE_LABELS[rule], explanation));
        if (exercise.focus === "grammar" && grammar === "incorrect" && !notes.length)
            addNote("grammar", assessment.grammarEvidence?.fragment, "", RULE_LABELS[exercise.rule]);
        (assessment.otherWords || []).filter(item => ["spelling", "word_fit", "omission"].includes(item.kind))
            .forEach(item => addNote("vocabulary", item.fragment, item.correction || item.word, "", item.explanation));
        if (exercise.focus === "word" && word === "incorrect")
            addNote("vocabulary", assessment.wordEvidence?.fragment, exercise.target?.word, "");
    }
    // Old cached assessments can contain praise; accepted results show no commentary.
    let explanation = accepted ? "" : feedback;
    const normalizedFeedback = String(feedback || "").replace(/\s+/g, " ").trim().toLowerCase();
    if (notes.some(note => `${note.fragment} → ${note.correction}`.toLowerCase() === normalizedFeedback)) explanation = "";
    if (notes.length === 1 && explanation && !notes[0].explanation) {
        notes[0].explanation = explanation;
        explanation = "";
    }
    const summary = <>
        <h2>{title}</h2>
        {!revealed && <dl>{outcomes.map(([key, label, outcome]) => <div key={key}>
            <dt>{label}</dt><dd>{t(...(labels[outcome] ?? labels.uncertain))}</dd>
        </div>)}</dl>}
    </>;
    return <MobileAnswerFeedback source={source} context={exercise.context} answer={answer}
        correctAnswer={correctAnswer} naturalAnswer={naturalAnswer} revealed={revealed} accepted={accepted}
        notes={notes} feedback={explanation} onContinue={onContinue} onRetry={onRetry}
        className={isMobile ? "" : "translation-practice-result"} summary={summary} statusLabel={title}
        notice={!accepted && !revealed && targetNotUsed && assessment.queuedPhrasalVerb
            ? <>The phrasal verb <strong lang="en">{exercise.target.word}</strong> was added to Vocabulary <IonicText>{"→"}</IonicText> Needs practice.</> : null} />;
}
