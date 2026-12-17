import {useEffect, useRef, useState} from "react";
import {MagnifyingGlass, X} from "./IonicIcons.jsx";
import {mobileCopy as t} from "./mobile/mobileCopy.js";

const LEVELS = [{id: "all", label: "All"}, {id: "beginner", label: "Beginner"},
    {id: "intermediate", label: "Intermediate"}, {id: "advanced", label: "Advanced"}];

export default function GrammarFilters({filterLevel, onLevelChange, query, onQueryChange, weakOnly, onToggleWeak,
    levelLabel = "Grammar level", searchLabel = "Search grammar rules", searchPlaceholder = "Search grammar rules…",
    searchId = "grammar-search", levels = LEVELS}) {
    const [searchOpen, setSearchOpen] = useState(Boolean(query));
    const searchRef = useRef(null);
    const searchButtonRef = useRef(null);
    const visible = searchOpen || Boolean(query);
    useEffect(() => {if (searchOpen) searchRef.current?.focus();}, [searchOpen]);
    const closeSearch = () => {onQueryChange(""); setSearchOpen(false); searchButtonRef.current?.focus();};

    return <div className="grammar-filter-area">
        <div className="grammar-toolbar">
            <div className="grammar-levels" role="group" aria-label={levelLabel}>
                {levels.map((level) => <button key={level.id} type="button" aria-pressed={filterLevel === level.id}
                    onClick={() => onLevelChange(level.id)}>{level.label}</button>)}
            </div>
            <div className="grammar-filter-actions">
                <button ref={searchButtonRef} type="button" className="grammar-search-toggle" aria-expanded={visible}
                    aria-controls={searchId} aria-label={searchLabel}
                    onClick={() => visible ? closeSearch() : setSearchOpen(true)}><MagnifyingGlass size="control" aria-hidden="true" /></button>
                <button type="button" className="grammar-weak-toggle" role="switch" aria-checked={weakOnly} onClick={onToggleWeak}>
                    <span className="grammar-switch" aria-hidden="true"><i /></span><span>{t("Лише слабкі", "Weak only")}</span>
                </button>
            </div>
        </div>
        {visible && <div className="grammar-search-field" id={searchId}>
            <MagnifyingGlass size="control" aria-hidden="true" />
            <input ref={searchRef} type="search" value={query} onChange={(event) => onQueryChange(event.target.value)}
                aria-label={searchLabel} placeholder={searchPlaceholder}
                onKeyDown={(event) => {if (event.key === "Escape") closeSearch();}} />
            <button type="button" onClick={closeSearch} aria-label={t("Закрити пошук", "Close search")}><X size="control" aria-hidden="true" /></button>
        </div>}
    </div>;
}
