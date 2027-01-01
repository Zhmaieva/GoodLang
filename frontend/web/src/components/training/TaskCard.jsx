import useAnswerDictation from "./useAnswerDictation.js";
import VoiceAnswerButton from "./VoiceAnswerButton.jsx";
import "./voice-answer.css";
import {canUnlockRegistrationChecks, REGISTRATION_CHECKS_LABEL} from '../../../../resources/freePracticeQuota.mjs';
import ExerciseContext from "./ExerciseContext.jsx";
import SentenceSkeleton from "./SentenceSkeleton.jsx";
import {Lightbulb} from "../IonicIcons.jsx";
import IonicText from "../IonicText.jsx";
import {FONT_WEIGHTS} from "../../../../../shared/fontFamily.js";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import TaskModeSwitch from "./TaskModeSwitch.jsx";
import { marathonService } from "../../services/marathonService.js";
import { Button } from "../Buttons.jsx";
import {
    APP_ACCENT_COLOR,
    APP_BACKGROUND_COLOR,
    APP_BORDER_COLOR,
    APP_MUTED_TEXT_COLOR,
    APP_SURFACE_COLOR,
    APP_TEXT_COLOR,
} from "../../theme.js";
import ExerciseHint from "./ExerciseHint.jsx";
import "./task-card.css";
import MobileExerciseTask from "../mobile/MobileExerciseTask.jsx";
import { getGrammarHintPolicy } from "../../utils/grammarHintPolicy.js";
import { mobileCopy as t } from "../mobile/mobileCopy.js";
import {vocabularyExerciseInstruction} from "../../services/phrasalVerbPractice.js";

const NON_LATIN_LETTER_PATTERN = /[^\W\d_A-Za-z]/u;
const ENGLISH_HINT_FRAGMENT_PATTERN = /['’][A-Za-z]+|[A-Za-z]+(?:[’'][A-Za-z]+)?(?:\s*(?:\/|\+|→|-)\s*[A-Za-z]+(?:[’'][A-Za-z]+)?)*/g;

function renderHintContent(value) {
    const text = String(value ?? "");

    if (!NON_LATIN_LETTER_PATTERN.test(text)) {
        return <IonicText>{text}</IonicText>;
    }

    const parts = [];
    let lastIndex = 0;

    for (const match of text.matchAll(ENGLISH_HINT_FRAGMENT_PATTERN)) {
        const start = match.index ?? 0;
        const fragment = match[0];

        if (start > lastIndex) {
            parts.push(<IonicText key={`plain-${lastIndex}`}>{text.slice(lastIndex, start)}</IonicText>);
        }

        parts.push(
            <strong key={`hint-english-${start}`} style={{ fontWeight: FONT_WEIGHTS.semibold }}>
                <IonicText>{fragment}</IonicText>
            </strong>
        );

        lastIndex = start + fragment.length;
    }

    if (!parts.length) {
        return <IonicText>{text}</IonicText>;
    }

    if (lastIndex < text.length) {
        parts.push(<IonicText key={`tail-${lastIndex}`}>{text.slice(lastIndex)}</IonicText>);
    }

    return parts;
}

export default function TaskCard({
                                     theme,
                                     taskText,
                                     targetRule,
                                     exerciseFocus,
                                     exerciseTarget,
                                     exerciseContext,
                                     exerciseExamples,
                                     exerciseVariantId,
                                     onHint,
                                     onShowExample,
                                     onReplaceExercise,
                                     answer,
                                     setAnswer,
                                     isInputDisabled,
                                     mainBtnText,
                                     onMainButtonClick,
                                     loading,
                                     textareaRef,
                                     onKeyDown,
                                     hint,
                                     locked = false,
                                     waitTimeSeconds = 0,
                                     account,
                                     onSignIn,
                                     actionDisabled = false,
                                     reviewing = false,

                                     // gap mode
                                     taskType = "translate", // "translate" | "gap"
                                     gapOptions = [],
                                     gapSelected = null,
                                     setGapSelected = (_) => {},

                                     // ✅ mode selector
                                     taskMode = "combined", // "translations" | "gaps" | "combined"
                                     setTaskMode = (_) => {},
                                     taskModeLocked = false,
                                     taskModeLockReason = "",
                                 }) {
    const localTextareaRef = useRef(null);
    const answerInputRef = textareaRef || localTextareaRef;
    useLayoutEffect(() => {
        if (loading || isInputDisabled) answerInputRef.current?.blur();
    }, [loading, isInputDisabled, answerInputRef]);

    // const loading = true;
    // ✅ card hover is styling-only
    const [cardHovered, setCardHovered] = useState(false);
    const [openHintKey, setOpenHintKey] = useState(null);

    // countdown state
    const secondsLeft = Math.max(0, Number(waitTimeSeconds) || 0);

    // ✅ simple responsive flags (keeps behavior stable during resize)
    const [isCompact, setIsCompact] = useState(() => window.innerWidth < 915);
    const [isInMarathonView, setIsInMarathonView] = useState(false);
    const [isMarathonLoaded, setIsMarathonLoaded] = useState(false);

    useEffect(() => {
        const onResize = () => setIsCompact(window.innerWidth < 915);
        checkMarathonView().then();

        window.addEventListener("resize", onResize, { passive: true });
        window.addEventListener("onMarathonUpdate", checkMarathonView);

        return () => {
            window.removeEventListener("resize", onResize);
            window.removeEventListener("onMarathonUpdate", checkMarathonView);
        };
    }, []);

    useEffect(() => {
        checkMarathonView().then();
    }, [loading]);

    const checkMarathonView = async () => {
        const result = await marathonService.isMarathonView(true);
        setIsInMarathonView(result);
        setIsMarathonLoaded(true);
    };

    const isDesktop = !isCompact;

    const formatTime = (s) => {
        const hours = Math.floor(s / 3600);
        const minutes = Math.floor((s % 3600) / 60);
        const seconds = s % 60;

        const hh = String(hours).padStart(2, "0");
        const mm = String(minutes).padStart(2, "0");
        const ss = String(seconds).padStart(2, "0");

        return `${hh}:${mm}:${ss}`;
    };

    const quotaStatus = !loading && !actionDisabled && !reviewing && canUnlockRegistrationChecks(account) && onSignIn
        ? <div className="gl-free-checks-status"><button type="button" className="gl-text-button" onClick={onSignIn}>{REGISTRATION_CHECKS_LABEL}</button></div>
        : null;
    const isLockedNow = locked;
    const isActionBusy = loading || actionDisabled;
    const isCheckingAnswer = actionDisabled && !loading && !isLockedNow;
    const voice = useAnswerDictation({answer,setAnswer,resetKey:taskText,disabled:loading || isInputDisabled || isActionBusy || isLockedNow || taskType === 'gap'});
    const submitAnswer = () => {voice.cancel();onMainButtonClick?.();};
    const answerKeyDown = event => {if(event.key === 'Enter' && (event.ctrlKey || event.metaKey))voice.cancel();onKeyDown?.(event);};

    const buttonText = isLockedNow && secondsLeft > 0
        ? `Try again in ${formatTime(secondsLeft)}`
        : mainBtnText;
    const cleanHint = exerciseFocus === "word" ? "" : String(hint ?? "").replace(/^hint:\s*/i, "").trim();
    const grammarHint = taskType !== "gap" && exerciseFocus !== "word"
        ? getGrammarHintPolicy(targetRule, {variantId: exerciseVariantId, examples: exerciseExamples})
        : {required: false, construction: ""};
    const grammarInstruction = exerciseFocus === "word"
        ? t(...vocabularyExerciseInstruction({focus: exerciseFocus, target: exerciseTarget})) : grammarHint.required
        ? <span data-grammar-cue="required">Use <strong>{grammarHint.construction}</strong></span>
        : null;
    const hintDescription = grammarHint.required ? "" : cleanHint || (grammarHint.construction ? `Use ${grammarHint.construction}` : "");
    const hintResetKey = `${taskText}:${targetRule || ""}:${exerciseVariantId || ""}:${hintDescription}`;
    const exerciseHints = !loading && (grammarInstruction || hintDescription) && (
        <div className="gl-task-hints">
            {grammarInstruction && <div className="gl-task-cue">
                <Lightbulb size={19} aria-hidden="true" />
                <span>{typeof grammarInstruction === "string" ? grammarInstruction.replace(/\.$/, "") : grammarInstruction}</span>
            </div>}
            {hintDescription && <ExerciseHint key={hintResetKey} open={isCompact ? openHintKey === hintResetKey : undefined}
                onOpenChange={isCompact ? open => setOpenHintKey(open ? hintResetKey : null) : undefined}
                onReveal={() => {
                    if (isCompact) {
                        const field = textareaRef?.current || document.activeElement;
                        if (field?.matches('input,textarea')) field.blur();
                    }
                    onHint?.();
                }}>
                {renderHintContent(hintDescription)}
            </ExerciseHint>}
        </div>
    );
    const exerciseActions = !loading && onShowExample && (
        <div className="gl-exercise-secondary-links">
            <button type="button" className="gl-text-button" disabled={isLockedNow || isActionBusy} onClick={()=>{voice.cancel();onShowExample();}}>
                {t("Показати відповідь", "Show answer")}
            </button>
            {onReplaceExercise && <>
                <span className="gl-exercise-secondary-divider" aria-hidden="true">·</span>
                <button type="button" className="gl-text-button" disabled={isLockedNow || isActionBusy} onClick={()=>{voice.cancel();onReplaceExercise();}}>
                    {t("Інше речення", "Try another sentence")}
                </button>
            </>}
        </div>
    );

    const modeWrapDesktopBehavior = useMemo(() => {
        return {
            flex: "0 0 auto",
            maxWidth: "55%",
        };
    }, []);

    // ----- styling tokens -----
    const CARD_BG = "transparent";
    const ACCENT = theme?.accent ?? APP_ACCENT_COLOR;
    const TEXT_DARK = theme?.text ?? APP_TEXT_COLOR;
    const MUTED = theme?.muted ?? APP_MUTED_TEXT_COLOR;
    const SURFACE = theme?.surface ?? APP_SURFACE_COLOR;
    const BORDER = theme?.border ?? APP_BORDER_COLOR;

    const styles = {
        card: {
            background: CARD_BG,
            border: "none",
            borderRadius: 0,
            padding: 0,
        },

        headerRow: {
            display: "flex",
            gap: 12,
            justifyContent: "center",
            flexWrap: "wrap-reverse",
        },

        taskBlock: {
            display: "flex",
            flexDirection: "column",
            gap: 12,
            flex: "1 1 100%",
            minWidth: 0,
            alignItems: "stretch",
        },

        taskLine: {
            minHeight: 34,
            display: "flex",
            flexDirection: "column",
            gap: 12,
            minWidth: 0,
        },

        taskText: {
            fontFamily: "var(--font-family-base)",
            fontWeight: FONT_WEIGHTS.bold,
            color: TEXT_DARK,
            minWidth: 0,
            flex: "1 1 auto",
            fontSize: isCompact ? "1.45rem" : "1.65rem",
            lineHeight: 1.32,
            textAlign: "left",
        },

        actionRow: {
            display: "flex",
            alignItems: "center",
            justifyContent: "flex-start",
            flexWrap: "wrap",
            gap: isCompact ? 10 : 16,
        },

        // ✅ right column
        modeWrap: {
            marginLeft: "auto",
            minWidth: 0,
            display: "flex",
            justifyContent: isCompact && window.innerWidth < 600 ? "flex-start" : "flex-end",
            ...(isDesktop ? modeWrapDesktopBehavior : window.innerWidth > 460 ? {} : { flex: "1 1 380px" }),
        },

        inputWrap: {
            marginTop: 26,
            display: "flex",
            flexDirection: "column",
            gap: 18,
        },

        textarea: {
            fontFamily: "var(--font-family-base)",
            resize: "none",
            flex: 1,
            height: 156,
            minHeight: 156,
            borderRadius: 14,
            border: `1px solid ${BORDER}`,
            outline: "none",
            boxShadow: "none",
            WebkitAppearance: "none",
            appearance: "none",
            background: SURFACE,
            padding: "18px 20px",
            fontWeight: FONT_WEIGHTS.regular,
            fontSize: 20,
            lineHeight: 1.5,
            color: TEXT_DARK,
            transition: "border-color 140ms ease, box-shadow 140ms ease",
        },
        checkingContent: {
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 12,
        },

        checkingSpinner: {
            width: 18,
            height: 18,
            borderRadius: "50%",
            border: "3px solid rgba(255, 255, 255, 0.22)",
            borderTopColor: ACCENT,
            animation: "glCheckingSpin 780ms linear infinite",
            boxSizing: "border-box",
        },

        optionsWrap: {
            display: "flex",
            flexWrap: "wrap",
            gap: 10,
        },

    };

    if (isCompact) {
        const noAnswer = taskType === "gap" ? gapSelected === null : !answer.trim();
        return <MobileExerciseTask voice={voice} taskText={taskText} answer={answer} setAnswer={voice.edit}
            exerciseHints={exerciseHints}
            exerciseContext={exerciseContext} exerciseActions={exerciseActions} quotaStatus={quotaStatus}
            textareaRef={answerInputRef} onKeyDown={answerKeyDown} onAnswerFocus={() => setOpenHintKey(null)} isInputDisabled={isInputDisabled}
            taskType={taskType} gapOptions={gapOptions} gapSelected={gapSelected} setGapSelected={setGapSelected}
            loading={loading} checking={isCheckingAnswer} buttonText={buttonText} onMainButtonClick={submitAnswer}
            actionDisabled={isActionBusy || isLockedNow || (!reviewing && noAnswer)} />;
    }

    return (
        <div
            className={`gl-task-card${loading ? " is-loading" : ""}`}
            style={styles.card}
            aria-live="polite"
            aria-busy={loading || isCheckingAnswer}
            onMouseEnter={() => setCardHovered(true)}
            onMouseLeave={() => setCardHovered(false)}
        >
            <div style={styles.headerRow}>
                    <div style={styles.taskBlock}>
                    <div style={styles.taskLine}>
                        {loading ? (
                            <SentenceSkeleton />
                        ) : taskType === "gap" ? (
                            <div style={styles.taskText} dangerouslySetInnerHTML={{ __html: taskText }} />
                        ) : <>
                            <ExerciseContext>{exerciseContext}</ExerciseContext>
                            <div style={styles.taskText} dir="auto">{taskText}</div>
                        </>}
                        {exerciseHints}
                    </div>
                </div>

                {/*{!isInMarathonView && isMarathonLoaded && (*/}
                {/*    <div style={styles.modeWrap}>*/}
                {/*        <TaskModeSwitch*/}
                {/*            theme={theme}*/}
                {/*            taskMode={taskMode}*/}
                {/*            setTaskMode={setTaskMode}*/}
                {/*            loading={loading}*/}
                {/*            locked={taskModeLocked}*/}
                {/*            taskModeLockReason={taskModeLockReason}*/}
                {/*            compact={isCompact}*/}
                {/*        />*/}
                {/*    </div>*/}
                {/*)}*/}
            </div>

            <div style={styles.inputWrap}>
                {taskType === "gap" ? (
                    <div style={styles.optionsWrap}>
                        {gapOptions.map((opt) => (
                            <Button
                                key={opt}
                                variant="choice"
                                theme={theme}
                                active={gapSelected === opt}
                                onClick={() => setGapSelected(opt)}
                                disabled={loading || isInputDisabled}
                            >
                                {opt || "-"}
                            </Button>
                        ))}
                    </div>
                ) : (
                    <div className={`gl-answer-input-wrap${voice.supported ? " has-voice" : ""}`}>
                    <textarea
                        className="highlight-input task-answer-input"
                        ref={answerInputRef}
                        placeholder="Translate into English..."
                        aria-label="Your translation"
                        autoComplete="off"
                        autoCorrect="off"
                        autoCapitalize="off"
                        spellCheck={false}
                        value={answer}
                        onChange={(e) => voice.edit(e.target.value)}
                        onKeyDown={answerKeyDown}
                        disabled={loading || isInputDisabled}
                        style={styles.textarea}
                    />
                    <VoiceAnswerButton voice={voice} disabled={loading || isInputDisabled || isActionBusy || isLockedNow} beforeStart={()=>answerInputRef.current?.blur()} />
                    </div>
                )}
                {voice.error && <p className="gl-voice-error" role="alert">{voice.error}</p>}

                <div className="gl-task-actions" style={styles.actionRow}>
                    <Button
                        variant="primary"
                        theme={theme}
                        shadowOffset={0}
                        aria-label="Check the translation"
                        onClick={submitAnswer}
                        disabled={isActionBusy || isLockedNow}
                        style={{
                            width: isCompact ? "100%" : 260,
                            minHeight: 58,
                            fontSize: 20,
                            padding: isLockedNow ? "0 26px" : undefined,
                            borderRadius: 14,
                            opacity: isCheckingAnswer ? 1 : undefined,
                        }}
                    >
                        {isCheckingAnswer ? (
                            <span style={styles.checkingContent}>
                                <span style={styles.checkingSpinner} aria-hidden="true" />
                                <span>Checking...</span>
                                <style>{`
                                    @keyframes glCheckingSpin {
                                        to {
                                            transform: rotate(360deg);
                                        }
                                    }
                                `}</style>
                            </span>
                        ) : loading ? (
                            "Check answer"
                        ) : (
                            buttonText
                        )}
                    </Button>

                    {exerciseActions}
                </div>
                {quotaStatus}
            </div>
        </div>
    );
}
