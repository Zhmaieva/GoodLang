import { RULE_LABELS } from "../../utils/rules.js";
import { mobileCopy as t } from "../mobile/mobileCopy.js";
import "./translationPractice.css";

const labels = {
    correct: ["Правильно", "Correct"],
    incorrect: ["Потрібно виправити", "Needs correction"],
    untested: ["Не перевірено", "Not tested"],
    uncertain: ["Недостатньо даних", "Not enough evidence"],
};

const reasons = {
    review: ["Настав час повторити цю ціль.", "This target was due for review."],
    consolidate: ["Ця вправа допомагає закріпити знайомий матеріал.", "This exercise reinforces familiar material."],
    new: ["У цій вправі є нова ціль.", "This exercise introduces a new target."],
};

export default function TranslationPracticeResult({ assessment, exercise, source, answer, onContinue, onRetry }) {
    const { meaning, grammar, word, feedback, correctAnswer, naturalAnswer, revealed } = assessment;
    const grammarErrors = (Array.isArray(assessment.otherGrammar) ? assessment.otherGrammar : []).filter((item) =>
        item?.outcome === "incorrect" && Object.hasOwn(RULE_LABELS, item.rule)
        && (exercise.focus !== "grammar" || item.rule !== exercise.rule));
    const title = revealed ? t("Приклад перекладу", "Example translation")
        : meaning === "incorrect" || grammarErrors.length ? t("Є що виправити", "A few things to fix")
            : meaning === "correct" ? t("Переклад зараховано", "Translation accepted")
                : t("Потрібна ще одна перевірка", "Needs another check");
    const outcomes = [
        ["meaning", t("Зміст перекладу", "Meaning"), meaning],
        exercise.focus === "word"
            ? ["word", exercise.target.word, word]
            : ["grammar", RULE_LABELS[exercise.rule] ?? exercise.rule, grammar],
        ...grammarErrors.map(({rule}) => [`grammar:${rule}`, RULE_LABELS[rule], "incorrect"]),
    ];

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
            {feedback && <p>{feedback}</p>}
            {correctAnswer && <p><strong>{t("Приклад", "Example")}</strong> <span lang="en">{correctAnswer}</span></p>}
            {naturalAnswer && <p><strong>{t("Природніший варіант", "A more natural phrasing")}</strong> <span lang="en">{naturalAnswer}</span></p>}
            <details>
                <summary>{t("Чому ця вправа", "Why this exercise")}</summary>
                <p>{t(...(reasons[exercise.reason] ?? reasons.review))}</p>
                {exercise.target && <p lang="en">{exercise.target.word} — {exercise.target.meaning}</p>}
            </details>
            <div className="translation-practice-actions">
                {onRetry && <button type="button" onClick={onRetry}>{t("Перевірити ще раз", "Check again")}</button>}
                <button type="button" onClick={onContinue}>{t("Далі", "Continue")}</button>
            </div>
        </section>
    );
}
