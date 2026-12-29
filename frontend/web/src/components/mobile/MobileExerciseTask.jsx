import ExerciseContext from "../training/ExerciseContext.jsx";
import SentenceSkeleton from "../training/SentenceSkeleton.jsx";
import { useEffect, useId, useRef } from "react";
import { mobileCopy as t } from "./mobileCopy.js";

export default function MobileExerciseTask({ taskText, answer, setAnswer, textareaRef, onKeyDown, onAnswerFocus,
    exerciseHints, exerciseContext, exerciseActions, quotaStatus,
    isInputDisabled, taskType, gapOptions, gapSelected, setGapSelected, loading,
    checking, buttonText, onMainButtonClick, actionDisabled }) {
    const answerId = useId();
    const promptRef = useRef(null);
    useEffect(() => {
        if (promptRef.current) promptRef.current.scrollTop = 0;
    }, [taskText]);

    const keepAnswerFocused = (event) => {
        if (textareaRef?.current === document.activeElement) event.preventDefault();
    };

    return <div className={`gl-exercise-task${loading ? " is-loading" : ""}`} aria-busy={loading || checking}>
        <section className="gl-exercise-prompt" ref={promptRef} aria-label={t("Завдання", "Exercise")} tabIndex={0}>
            {taskType === "gap" && <p className="gl-exercise-direction">Complete the sentence</p>}
            {loading ? <SentenceSkeleton />
                : taskType === "gap" ? <div className="gl-exercise-sentence" dangerouslySetInnerHTML={{ __html: taskText }} />
                    : <>
                        <ExerciseContext>{exerciseContext}</ExerciseContext>
                        <div className="gl-exercise-sentence" dir="auto">{taskText}</div>
                    </>}
            {!loading && exerciseHints}
        </section>

        <section className="gl-exercise-answer">
            {taskType !== "gap" && <label className="gl-exercise-answer-accessible" htmlFor={answerId}>Your answer</label>}
            {taskType === "gap" ? <div className="gl-exercise-options" role="group" aria-label={t("Варіанти відповіді", "Answer choices")}>
                {gapOptions.map((option) => <button key={option} type="button" aria-pressed={gapSelected === option} disabled={loading || isInputDisabled} onClick={() => setGapSelected(option)}>{option || "—"}</button>)}
            </div> : <textarea id={answerId} ref={textareaRef} data-goodlang-answer="true"
                placeholder="Translate into English..."
                autoComplete="off" autoCorrect="off" autoCapitalize="sentences" spellCheck={false}
                value={answer} onChange={(event) => setAnswer(event.target.value)}
                onKeyDown={onKeyDown} onFocus={onAnswerFocus} readOnly={loading || isInputDisabled} />}
        </section>

        <div className="gl-exercise-actions">

            <button type="button" className="gl-primary" onPointerDown={keepAnswerFocused} onClick={onMainButtonClick} disabled={loading || actionDisabled}>
                {loading ? "Check answer" : checking ? t("Перевіряємо…", "Checking…") : buttonText}
            </button>
        </div>
        {quotaStatus}
        {!loading && exerciseActions}

    </div>;
}
