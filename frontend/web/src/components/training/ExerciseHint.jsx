import {useId, useRef, useState} from "react";
import {CaretDown, Lightbulb, X} from "../IonicIcons.jsx";

// Shared by the desktop trainer and the embedded mobile app.
export default function ExerciseHint({children, onReveal, open: controlledOpen, onOpenChange}) {
    const [internalOpen, setInternalOpen] = useState(false);
    const open = controlledOpen ?? internalOpen;
    const setOpen = value => {setInternalOpen(value); onOpenChange?.(value);};
    const panelId = useId();
    const triggerRef = useRef(null);

    if (!children) return null;

    if (!open) return <button type="button" className="gl-task-hint-trigger" ref={triggerRef}
        aria-expanded={false} aria-controls={panelId}
        onPointerDown={(event) => {
            // Keep the mobile layout stable until the click opens the hint and dismisses the keyboard.
            if (window.innerWidth < 915 && document.activeElement?.matches('[data-goodlang-answer]')) event.preventDefault();
        }}
        onClick={() => {onReveal?.(); setOpen(true);}}>
        <Lightbulb size="control" aria-hidden="true" />
        <span>Show hint</span>
        <CaretDown size="control" aria-hidden="true" />
    </button>;

    return <div id={panelId} className="gl-task-hint-panel" role="note">
        <Lightbulb size="control" aria-hidden="true" />
        <div className="gl-task-hint-copy">
            <div className="gl-task-hint-description">{children}</div>
        </div>
        <button type="button" className="gl-task-hint-close" aria-label="Hide hint" onClick={() => {
            setOpen(false);
            requestAnimationFrame(() => triggerRef.current?.focus({preventScroll: true}));
        }}><X size="control" aria-hidden="true" /></button>
    </div>;
}
