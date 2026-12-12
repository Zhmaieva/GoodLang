import { useEffect, useId, useRef, useState } from "react";
import { Lightbulb } from "../IonicIcons.jsx";
import MobileSheet from "./MobileSheet.jsx";
import { mobileCopy as t } from "./mobileCopy.js";

export default function MobileExerciseTask({ taskText, answer, setAnswer, textareaRef, onKeyDown,
    grammarInstruction, exerciseContext, exerciseActions, onHint,
    isInputDisabled, taskType, gapOptions, gapSelected, setGapSelected, loading,
    checking, buttonText, onMainButtonClick, actionDisabled, hint, hintContent, hintResetKey }) {
    const answerId = useId();
    const promptRef = useRef(null);
    const [hintOpen, setHintOpen] = useState(false);
    useEffect(() => {
        setHintOpen(false);
        if (promptRef.current) promptRef.current.scrollTop = 0;
    }, [taskText, hint, hintResetKey]);

    const keepAnswerFocused = (event) => {
        if (textareaRef?.current === document.activeElement) event.preventDefault();
    };
    const closeKeyboard = () => textareaRef?.current?.blur();

    return <div className="gl-exercise-task" aria-busy={loading || checking}>
        <section className="gl-exercise-prompt" ref={promptRef} aria-label={t("Завдання", "Exercise")} tabIndex={0}>
            {taskType === "gap" && <p className="gl-exercise-direction">Complete the sentence</p>}
            {loading ? <div className="gl-exercise-loading" role="status">{t("Готуємо завдання…", "Preparing your exercise…")}</div>
                : taskType === "gap" ? <div className="gl-exercise-sentence" dangerouslySetInnerHTML={{ __html: taskText }} />
                    : <>
                        {exerciseContext && <p dir="auto">{exerciseContext}</p>}
                        <div className="gl-exercise-sentence" dir="auto">{taskText}</div>
                    </>}
            {!loading && grammarInstruction && <p className="gl-exercise-grammar"><Lightbulb size={16} aria-hidden="true" /><span>{typeof grammarInstruction === "string" ? grammarInstruction.replace(/\.$/, "") : grammarInstruction}</span></p>}
        </section>

        <section className="gl-exercise-answer">
            {taskType !== "gap" && <label className="gl-exercise-answer-accessible" htmlFor={answerId}>Your answer</label>}
            {taskType === "gap" ? <div className="gl-exercise-options" role="group" aria-label={t("Варіанти відповіді", "Answer choices")}>
                {gapOptions.map((option) => <button key={option} type="button" aria-pressed={gapSelected === option} disabled={loading || isInputDisabled} onClick={() => setGapSelected(option)}>{option || "—"}</button>)}
            </div> : <textarea id={answerId} ref={textareaRef} data-goodlang-answer="true"
                placeholder="Translate into English..."
                autoComplete="off" autoCorrect="off" autoCapitalize="sentences" spellCheck={false}
                value={answer} onChange={(event) => setAnswer(event.target.value)}
                onKeyDown={onKeyDown} readOnly={isInputDisabled} />}
        </section>

        <div className="gl-exercise-actions">
            {hint && !loading && <button type="button" className="gl-exercise-hint-button" onPointerDown={keepAnswerFocused} onClick={() => { closeKeyboard(); onHint?.(); setHintOpen(true); }}><Lightbulb size={20} aria-hidden="true" />{t("Підказка", "Hint")}</button>}
            <button type="button" className="gl-primary" onPointerDown={keepAnswerFocused} onClick={onMainButtonClick} disabled={actionDisabled}>
                {loading ? t("Завантажуємо…", "Loading…") : checking ? t("Перевіряємо…", "Checking…") : buttonText}
            </button>
        </div>
        {exerciseActions}

        <MobileSheet open={hintOpen} title={t("Підказка", "Hint")} onClose={() => setHintOpen(false)}
            footer={<button className="gl-primary" onClick={() => setHintOpen(false)}>{t("До завдання", "Back to exercise")}</button>}>
            <div className="gl-exercise-hint-content">{hintContent}</div>
        </MobileSheet>
    </div>;
}
