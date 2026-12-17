import IonicText from "../IonicText.jsx";
import {useId, useRef, useState} from "react";
import {Lightbulb, X} from "../IonicIcons.jsx";

// Shared by the desktop trainer and the embedded mobile app.
export default function ExerciseHint({title, children, onReveal}) {
    const [open, setOpen] = useState(false);
    const panelId = useId();
    const triggerRef = useRef(null);

    if (!title && !children) return null;

    if (!open) return <button type="button" className="gl-task-hint-trigger" ref={triggerRef}
        aria-expanded={false} aria-controls={panelId}
        onClick={() => {onReveal?.(); setOpen(true);}}>
        <Lightbulb size="control" aria-hidden="true" />
        <span>Show hint</span>
    </button>;

    return <div id={panelId} className="gl-task-hint-panel" role="note">
        <Lightbulb size="control" aria-hidden="true" />
        <div className="gl-task-hint-copy">
            {title && <strong className="gl-task-hint-title"><IonicText>{title}</IonicText></strong>}
            {children && <div className="gl-task-hint-description">{children}</div>}
        </div>
        <button type="button" className="gl-task-hint-close" aria-label="Hide hint" onClick={() => {
            setOpen(false);
            requestAnimationFrame(() => triggerRef.current?.focus({preventScroll: true}));
        }}><X size="control" aria-hidden="true" /></button>
    </div>;
}
