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

const reasons = {
    review: ["Настав час повторити цю ціль.", "This target was due for review."],
    consolidate: ["Ця вправа допомагає закріпити знайомий матеріал.", "This exercise reinforces familiar material."],
    new: ["У цій вправі є нова ціль.", "This exercise introduces a new target."],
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
    const title = revealed ? t("Приклад перекладу", "Example translation")
        : meaning === "incorrect" || targetIncorrect || grammarErrors.length || checks.some(({outcome}) => outcome === "incorrect") || vocabularyErrors ? t("Є що виправити", "A few things to fix")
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

    if (isMobile) {
        const notes = [];
        const addNote = (kind, fragment, correction, label) => {
            if (notes.some(note => note.kind === kind && note.fragment === fragment && note.correction === correction)) return;
            notes.push({kind, fragment, correction, label});
        };
        if (!revealed) {
            [...grammarErrors, ...checks.filter(check => check.outcome === "incorrect")].forEach(({fragment, correction, rule}) =>
                addNote("grammar", fragment, correction, RULE_LABELS[rule]));
            if (exercise.focus === "grammar" && grammar === "incorrect" && !notes.length)
                addNote("grammar", assessment.grammarEvidence?.fragment, "", RULE_LABELS[exercise.rule]);
            (assessment.otherWords || []).filter(item => ["spelling", "word_fit", "omission"].includes(item.kind))
                .forEach(item => addNote("vocabulary", item.fragment, item.correction || item.word, ""));
            if (exercise.focus === "word" && word === "incorrect")
                addNote("vocabulary", assessment.wordEvidence?.fragment, exercise.target?.word, "");
        }
        return <MobileAnswerFeedback source={source} context={exercise.context} answer={answer}
            correctAnswer={correctAnswer} naturalAnswer={naturalAnswer} revealed={revealed}
            notes={notes} feedback={feedback} onContinue={onContinue} onRetry={onRetry}
            notice={!revealed && targetNotUsed && assessment.queuedPhrasalVerb
                ? <>The phrasal verb <strong lang="en">{exercise.target.word}</strong> was added to Vocabulary → Needs practice.</> : null} />;
    }

    return (
        <section className="translation-practice-result" aria-live="polite">
            <h2>{title}</h2>
            <div className="translation-practice-original">
                <small>{t("Оригінальне речення", "Original sentence")}</small>
                {exercise.context && <p dir="auto">{exercise.context}</p>}
                <p dir="auto"><strong>{source}</strong></p>
            </div>
            {!revealed && <p><strong>{t("Ваша відповідь", "Your answer")}</strong> <span lang="en">{answer}</span></p>}
            {!revealed && <dl>{outcomes.map(([key, label, outcome]) => (
                <div key={key}>
                    <dt>{label}</dt>
                    <dd>{t(...(labels[outcome] ?? labels.uncertain))}</dd>
                </div>
            ))}</dl>}
            {!revealed && grammarErrors.map(({rule, fragment, correction}) => (
                <p key={rule}><span lang="en">{fragment}</span> → <span lang="en">{correction}</span></p>
            ))}
            {!revealed && checks.filter((check) => check.outcome === "incorrect" && check.correction
                && !grammarErrors.some((error) => error.fragment === check.fragment && error.correction === check.correction))
                .map(({rule, variantId, fragment, correction}) => <p key={`${rule}:${variantId}`}>
                    <span lang="en">{fragment}</span> → <span lang="en">{correction}</span>
                </p>)}
            {feedback && <p>{feedback}</p>}
            {!revealed && targetNotUsed && assessment.queuedPhrasalVerb && <p>
                {t("Фразове дієслово", "The phrasal verb")} <strong lang="en">{exercise.target.word}</strong>{" "}
                {t("додано до Vocabulary → Needs practice.", "was added to Vocabulary → Needs practice.")}
            </p>}
            {correctAnswer && <p><strong>{t("Приклад", "Example")}</strong> <span lang="en">{correctAnswer}</span></p>}
            {naturalAnswer && <p><strong>{t("Природніший варіант", "A more natural phrasing")}</strong> <span lang="en">{naturalAnswer}</span></p>}
            <details>
                <summary>{t("Чому ця вправа", "Why this exercise")}</summary>
                <p>{t(...(reasons[exercise.reason] ?? reasons.review))}</p>
                {exercise.target && !isVocabularyExcluded(exercise.target) && <p lang="en">{exercise.target.word} — {exercise.target.meaning}</p>}
            </details>
            <div className="translation-practice-actions">
                {onRetry && <button type="button" onClick={onRetry}>{t("Перевірити ще раз", "Check again")}</button>}
                <button type="button" onClick={onContinue}>{t("Далі", "Continue")}</button>
            </div>
        </section>
    );
}
