import {useLayoutEffect, useRef, useState} from "react";
import {Check, MagnifyingGlass} from "../IonicIcons.jsx";

export default function LocalePickerContent({options, suggested, selected, query, onQueryChange, onSelect, description = "You'll translate sentences from it into English."}) {
    const scrollRef = useRef(null);
    const [hasMore, setHasMore] = useState(false);
    const updateMore = () => {
        const list = scrollRef.current;
        if (list) setHasMore(list.scrollHeight - list.clientHeight - list.scrollTop > 3);
    };
    useLayoutEffect(() => {
        const list = scrollRef.current;
        list.scrollTop = 0;
        const observer = new ResizeObserver(updateMore);
        observer.observe(list);
        updateMore();
        return () => observer.disconnect();
    }, [options, suggested]);
    const renderOption = (option) => {
        const active = selected === option.locale;
        return <li key={option.locale}>
            <button type="button" className="gl-locale-option" aria-pressed={active} onClick={() => onSelect(option.locale)}>
                <span className="gl-locale-name"><span dir="auto">{option.nativeName}</span><span className="gl-locale-english"> · {option.name}</span></span>
                {active && <span className="gl-locale-check" aria-hidden="true"><Check size="inline" /></span>}
            </button>
        </li>;
    };
    return <div className="gl-locale-content">
        <p id="choose-locale-description" className="gl-locale-description">{description}</p>
        <label className="gl-locale-search">
            <MagnifyingGlass size="control" aria-hidden="true" />
            <input type="search" value={query} onChange={(event) => onQueryChange(event.target.value)}
                placeholder="Search language..." aria-label="Search language" autoComplete="off" autoCapitalize="none" spellCheck={false} />
        </label>
        <div className="gl-locale-options-viewport" data-more={hasMore}>
            <div className="gl-locale-options-scroll" ref={scrollRef} onScroll={updateMore}>
                {suggested.length > 0 && <section className="gl-locale-suggested" aria-label="Suggested languages">
                    <h3>Suggested</h3>
                    <ul className="gl-locale-list">{suggested.map(renderOption)}</ul>
                </section>}
                <section className="gl-locale-all" aria-label="All languages">
                    <h3>{query.trim() ? "Search results" : "All languages"}</h3>
                    <ul className="gl-locale-list">{options.map(renderOption)}</ul>
                    {options.length === 0 && <p className="gl-locale-empty" role="status">No languages found. Try another search.</p>}
                </section>
            </div>
        </div>
    </div>;
}
