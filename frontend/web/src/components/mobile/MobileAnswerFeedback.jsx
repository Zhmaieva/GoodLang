import {useEffect, useRef, useState} from "react";
import IonicText from "../IonicText.jsx";
import {ArrowRight, BookOpen, Check, TextAa} from "../IonicIcons.jsx";
import "../training/translationPractice.css";

function HighlightedAnswer({answer, notes}) {
    const ranges = [];
    for (const {kind, fragment} of notes) {
        if (!fragment?.trim()) continue;
        let from = 0;
        while (from < answer.length) {
            const start = answer.toLowerCase().indexOf(fragment.toLowerCase(), from);
            if (start < 0) break;
            const end = start + fragment.length;
            const letter = /[\p{L}\p{N}]/u;
            const insideWord = (letter.test(fragment[0]) && start > 0 && letter.test(answer[start - 1]))
                || (letter.test(fragment.at(-1)) && end < answer.length && letter.test(answer[end]));
            if (!insideWord && !ranges.some(range => start < range.end && end > range.start)) ranges.push({start, end, kind});
            from = end;
        }
    }
    ranges.sort((a, b) => a.start - b.start);
    const parts = [];
    let cursor = 0;
    for (const {start, end, kind} of ranges) {
        parts.push(answer.slice(cursor, start));
        parts.push(<mark key={start} className={`gl-answer-error is-${kind}`}>{answer.slice(start, end)}</mark>);
        cursor = end;
    }
    parts.push(answer.slice(cursor));
    return parts;
}

function PronounceButton({text}) {
    const [speaking, setSpeaking] = useState(false);
    const utteranceRef = useRef(null);
    const supported = typeof window !== "undefined" && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;

    useEffect(() => () => {
        if (utteranceRef.current) {
            utteranceRef.current.onend = null;
            utteranceRef.current.onerror = null;
            window.speechSynthesis.cancel();
        }
    }, []);

    if (!supported) return null;
    const toggle = () => {
        window.speechSynthesis.cancel();
        if (speaking) {utteranceRef.current = null; setSpeaking(false); return;}
        const utterance = new window.SpeechSynthesisUtterance(text);
        utterance.lang = "en-US";
        utterance.rate = 0.9;
        utterance.onend = utterance.onerror = () => {
            if (utteranceRef.current !== utterance) return;
            utteranceRef.current = null;
            setSpeaking(false);
        };
        utteranceRef.current = utterance;
        setSpeaking(true);
        window.speechSynthesis.speak(utterance);
    };
    const label = speaking ? "Stop pronunciation" : "Listen to a more natural translation";
    return <button type="button" className="gl-answer-pronounce" aria-label={label} title={label} aria-pressed={speaking} onClick={toggle}>
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M11 4 6 8H3v8h3l5 4V4Z" />
            <path d="M15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14" />
        </svg>
    </button>;
}

// One responsive feedback card for desktop and Expo WebView.
export default function MobileAnswerFeedback({source, context, answer = "", correctAnswer, naturalAnswer,
    revealed, notes = [], feedback, notice, pending, disabled, onContinue, onRetry, children,
    summary, statusLabel, accepted = false, className = ""}) {
    const isAccepted = accepted && !revealed && !pending;
    const canRetry = Boolean(onRetry && !revealed && !isAccepted);
    useEffect(() => {
        const handleKey = event => {
            if (disabled || pending || event.defaultPrevented || event.isComposing || event.repeat
                || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
            if (event.target instanceof Element && (event.target.isContentEditable
                || event.target.closest("input, textarea, select, button, a, summary"))) return;
            const action = event.key === "Enter" ? onContinue : event.key.toLowerCase() === "r" && canRetry ? onRetry : null;
            if (action) {event.preventDefault(); action();}
        };
        window.addEventListener("keydown", handleKey);
        return () => window.removeEventListener("keydown", handleKey);
    }, [disabled, pending, onContinue, onRetry, canRetry]);

    const row = (label, content, kind, lang) => <div className={`gl-answer-result-section is-${kind}`}>
        <div className="gl-answer-row-heading">
            <h2 className="gl-answer-row-label">{kind === "accepted" && <Check size="inline" />}{label}</h2>
            {kind === "natural" && <PronounceButton text={naturalAnswer} />}
        </div>
        <div className="gl-answer-row-content">
            {kind === "original" && context && <p className="gl-answer-context" dir="auto">{context}</p>}
            <p className="gl-answer-sentence" lang={lang} dir={lang ? undefined : "auto"}>{content}</p>
        </div>
    </div>;
    const displayedAnswer = isAccepted ? answer : correctAnswer || answer;
    const hasNatural = naturalAnswer?.trim() && naturalAnswer.trim() !== displayedAnswer.trim();
    const hasNotes = (!revealed && notes.length > 0) || feedback || notice || pending || children;
    return <section className={`gl-answer-result gl-answer-feedback ${className}`} aria-label="Answer feedback" aria-live="polite" aria-busy={pending}>
        <div className="gl-answer-result-scroll">
            <div className="gl-answer-result-card">
                {summary && <div className="gl-answer-accessible-summary">{summary}</div>}
                {source && row("Original", source, "original")}
                {!revealed && row(isAccepted ? "Accepted" : "Your answer", <HighlightedAnswer answer={answer} notes={notes} />, isAccepted ? "accepted" : "answer", "en")}
                {!isAccepted && correctAnswer && row(revealed ? "Example" : "Correct", correctAnswer, "correct", "en")}
                {hasNatural && row("More natural", naturalAnswer, "natural", "en")}
                {statusLabel && !isAccepted && !correctAnswer && !hasNatural && <p className="gl-answer-result-status">{statusLabel}</p>}
                {hasNotes && <div className="gl-answer-result-notes">
                    {!revealed && notes.map(({kind, fragment, correction, label, explanation}, index) => <div className="gl-answer-result-note" key={index}>
                        <span className={`gl-answer-badge is-${kind}`}><span aria-hidden="true">{kind === "grammar" ? <BookOpen size="inline" /> : <TextAa size="inline" />}</span>{kind === "grammar" ? "Grammar" : "Vocabulary"}</span>
                        <p className="gl-answer-correction">
                            {fragment && <del lang="en">{fragment}</del>}
                            {fragment && correction && <ArrowRight size="inline" aria-label="to" />}
                            {correction && <strong lang="en">{correction}</strong>}
                            {(explanation || label) && <span className="gl-answer-correction-explanation">{fragment || correction ? " — " : ""}<IonicText>{explanation || label}</IonicText></span>}
                        </p>
                    </div>)}
                    {feedback && <div className="gl-answer-result-explanation"><IonicText>{feedback}</IonicText></div>}
                    {notice && <p className="gl-answer-result-explanation"><IonicText>{notice}</IonicText></p>}
                    {pending && <p className="gl-muted" role="status">Preparing feedback…</p>}
                    {children}
                </div>}
            </div>
        </div>
        <div className={`gl-answer-result-actions${canRetry ? " has-retry" : ""}`}>
            {canRetry && <button type="button" className="gl-answer-retry" disabled={disabled || pending} aria-keyshortcuts="R" onClick={onRetry}>Try again</button>}
            <button type="button" className="gl-primary" disabled={disabled || pending} aria-keyshortcuts="Enter" onClick={onContinue}>Continue</button>
        </div>
    </section>;
}
