import VoiceAnswerButton from "../training/VoiceAnswerButton.jsx";
import ExerciseContext from "../training/ExerciseContext.jsx";
import SentenceSkeleton from "../training/SentenceSkeleton.jsx";
import { useCallback, useLayoutEffect, useId, useRef } from "react";
import { mobileCopy as t } from "./mobileCopy.js";

export default function MobileExerciseTask({ voice, taskText, answer, setAnswer, textareaRef, onKeyDown, onAnswerFocus,
    exerciseHints, exerciseContext, exerciseActions, quotaStatus,
    isInputDisabled, taskType, gapOptions, gapSelected, setGapSelected, loading,
    checking, buttonText, onMainButtonClick, actionDisabled }) {
    const answerId = useId();
    const promptRef = useRef(null);
    const editorRef = useRef(null);
    const localAnswerRef = useRef(null);
    const answerRef = textareaRef || localAnswerRef;
    const frameRef = useRef(null);
    useLayoutEffect(() => {
        if (loading || isInputDisabled) answerRef.current?.blur();
    }, [loading, isInputDisabled, answerRef]);
    const revealAnswer = useCallback(() => {
        const editor = editorRef.current, field = answerRef.current;
        if (!editor || !field || document.activeElement !== field) return;
        const bounds = editor.getBoundingClientRect(), answer = field.getBoundingClientRect();
        if (answer.bottom > bounds.bottom) editor.scrollTop += answer.bottom - bounds.bottom + 4;
        else if (answer.top < bounds.top) editor.scrollTop -= bounds.top - answer.top;
    }, [answerRef]);
    useLayoutEffect(() => {
        if (promptRef.current) promptRef.current.scrollTop = 0;
        if (editorRef.current) editorRef.current.scrollTop = 0;
        frameRef.current = requestAnimationFrame(revealAnswer);
        return () => cancelAnimationFrame(frameRef.current);
    }, [taskText, revealAnswer]);
    useLayoutEffect(() => {
        const observer = new ResizeObserver(revealAnswer);
        if (editorRef.current) observer.observe(editorRef.current);
        if (answerRef.current) observer.observe(answerRef.current);
        return () => observer.disconnect();
    }, [answerRef, revealAnswer]);

    const keepAnswerFocused = (event) => {
        if (answerRef.current === document.activeElement) event.preventDefault();
    };

    return <div className={`gl-exercise-task${loading ? " is-loading" : ""}`} aria-busy={loading || checking}>
        <div className="gl-exercise-editor" ref={editorRef}>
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

            <section className={`gl-exercise-answer${voice?.supported && taskType !== 'gap' ? ' has-voice' : ''}`}>
                {taskType !== "gap" && <label className="gl-exercise-answer-accessible" htmlFor={answerId}>Your answer</label>}
                {taskType === "gap" ? <div className="gl-exercise-options" role="group" aria-label={t("Варіанти відповіді", "Answer choices")}>
                    {gapOptions.map((option) => <button key={option} type="button" aria-pressed={gapSelected === option} disabled={loading || isInputDisabled} onClick={() => setGapSelected(option)}>{option || "—"}</button>)}
                </div> : <textarea id={answerId} ref={answerRef} data-goodlang-answer="true"
                    placeholder="Translate into English..."
                    autoComplete="off" autoCorrect="off" autoCapitalize="sentences" spellCheck={false}
                    value={answer} onChange={(event) => setAnswer(event.target.value)}
                    onKeyDown={onKeyDown} onFocus={() => {
                        onAnswerFocus?.();
                        cancelAnimationFrame(frameRef.current);
                        frameRef.current = requestAnimationFrame(revealAnswer);
                    }} disabled={loading || isInputDisabled} />}
                {taskType !== 'gap' && voice && <VoiceAnswerButton voice={voice} disabled={loading || isInputDisabled || checking} beforeStart={()=>answerRef.current?.blur()} />}
            </section>
            {voice?.error && <p className="gl-voice-error" role="alert">{voice.error}</p>}

        </div>
        <div className="gl-exercise-footer">
            <div className="gl-exercise-actions">

                <button type="button" className="gl-primary" onPointerDown={keepAnswerFocused} onClick={onMainButtonClick} disabled={loading || actionDisabled}>
                    {loading ? "Check answer" : checking ? t("Перевіряємо…", "Checking…") : buttonText}
                </button>
            </div>
            {quotaStatus}
            {!loading && exerciseActions}
        </div>
    </div>;
}
