function HighlightedAnswer({answer, notes}) {
    const ranges = [];
    for (const {kind, fragment} of notes) {
        if (!fragment?.trim()) continue;
        let from = 0;
        while (from < answer.length) {
            const start = answer.toLowerCase().indexOf(fragment.toLowerCase(), from);
            if (start < 0) break;
            const end = start + fragment.length;
            if (!ranges.some(range => start < range.end && end > range.start)) ranges.push({start, end, kind});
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

export default function MobileAnswerFeedback({source, context, answer = "", correctAnswer, naturalAnswer,
    revealed, notes = [], feedback, notice, pending, disabled, onContinue, onRetry, children}) {
    return <section className="gl-answer-result" aria-label="Answer feedback" aria-live="polite" aria-busy={pending}>
        <div className="gl-answer-result-scroll">
            <div className="gl-answer-result-card">
                {source && <div className="gl-answer-result-section"><h2>Original</h2>{context && <p className="gl-answer-context" dir="auto">{context}</p>}<p className="gl-answer-sentence" dir="auto">{source}</p></div>}
                {!revealed && <div className="gl-answer-result-section"><h2>Your answer</h2><p className="gl-answer-sentence" lang="en"><HighlightedAnswer answer={answer} notes={notes} /></p></div>}
                {correctAnswer && <div className="gl-answer-result-section"><h2>{revealed ? "Example" : "Correct"}</h2><p className="gl-answer-sentence" lang="en">{correctAnswer}</p></div>}
                {naturalAnswer && naturalAnswer !== correctAnswer && <div className="gl-answer-result-section"><h2>A more natural way</h2><p className="gl-answer-sentence" lang="en">{naturalAnswer}</p></div>}
                {(notes.length > 0 || feedback || notice || pending || children) && <div className="gl-answer-result-notes">
                    {notes.map(({kind, fragment, correction, label}, index) => <div className="gl-answer-result-note" key={index}>
                        <span className={`gl-answer-badge is-${kind}`}><span aria-hidden="true">{kind === "grammar" ? "{ }" : "Aa"}</span> {kind === "grammar" ? "Grammar" : "Vocabulary"}</span>
                        <p>{fragment && <strong lang="en">{fragment}{correction ? " → " : ""}</strong>}{correction && <strong lang="en">{correction}</strong>}{!fragment && !correction && label}</p>
                    </div>)}
                    {feedback && <div className="gl-answer-result-explanation">{feedback}</div>}
                    {notice && <p className="gl-answer-result-explanation">{notice}</p>}
                    {pending && <p className="gl-muted" role="status">Preparing feedback…</p>}
                    {children}
                </div>}
            </div>
        </div>
        <div className="gl-answer-result-actions">
            {onRetry && !revealed && <button type="button" className="gl-answer-retry" disabled={disabled || pending} onClick={onRetry}>Try again</button>}
            <button type="button" className="gl-primary" disabled={disabled || pending} onClick={onContinue}>Continue</button>
        </div>
    </section>;
}
