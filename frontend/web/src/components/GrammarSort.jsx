import {useEffect, useId, useRef, useState} from "react";
import {CaretDown, Check} from "./IonicIcons.jsx";

const OPTIONS = [{id: "level", label: "Level"}, {id: "name", label: "Name"}, {id: "status", label: "Status"}];

export default function GrammarSort({value, onChange}) {
    const [open, setOpen] = useState(false);
    const id = useId();
    const rootRef = useRef(null);
    const triggerRef = useRef(null);
    const menuRef = useRef(null);

    useEffect(() => {
        if (!open) return;
        menuRef.current?.querySelector('[aria-selected="true"]')?.focus();
        const closeOutside = (event) => {
            if (!rootRef.current?.contains(event.target)) setOpen(false);
        };
        document.addEventListener("pointerdown", closeOutside);
        return () => document.removeEventListener("pointerdown", closeOutside);
    }, [open]);

    const close = () => {setOpen(false); triggerRef.current?.focus();};
    const choose = (option) => {onChange(option.id); close();};
    const moveFocus = (event) => {
        if (event.key === "Escape") {event.preventDefault(); close(); return;}
        if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        const options = [...menuRef.current.querySelectorAll('[role="option"]')];
        const index = options.indexOf(document.activeElement);
        const next = event.key === "Home" ? 0 : event.key === "End" ? options.length - 1
            : (index + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length;
        options[next].focus();
    };

    return <div className="grammar-sort" ref={rootRef} onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}>
        <span id={`${id}-label`}>Sort by</span>
        <div className="grammar-sort-control">
            <button type="button" className="grammar-sort-trigger" ref={triggerRef} aria-haspopup="listbox"
                aria-expanded={open} aria-controls={`${id}-options`} aria-labelledby={`${id}-label ${id}-value`}
                onClick={() => setOpen((current) => !current)}
                onKeyDown={(event) => {
                    if (["ArrowDown", "ArrowUp"].includes(event.key)) {event.preventDefault(); setOpen(true);}
                    if (event.key === "Escape") close();
                }}>
                <span id={`${id}-value`}>{OPTIONS.find((option) => option.id === value)?.label}</span>
                <CaretDown size="inline" aria-hidden="true" />
            </button>
            {open && <div className="grammar-sort-menu" id={`${id}-options`} role="listbox" aria-labelledby={`${id}-label`}
                ref={menuRef} onKeyDown={moveFocus}>
                {OPTIONS.map((option) => <button key={option.id} type="button" role="option" aria-selected={value === option.id}
                    tabIndex={value === option.id ? 0 : -1} onClick={() => choose(option)}>
                    <span>{option.label}</span>{value === option.id && <Check size="inline" aria-hidden="true" />}
                </button>)}
            </div>}
        </div>
    </div>;
}
