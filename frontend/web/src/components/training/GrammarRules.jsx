import {useEffect, useMemo, useRef, useState} from "react";
import {ArrowRight, CaretDown, MagnifyingGlass} from "../IonicIcons.jsx";
import Pagination from "../Pagination.jsx";
import GrammarSort from "../GrammarSort.jsx";
import {mobileCopy as t} from "../mobile/mobileCopy.js";
import {dowloadPdf} from "../../services/api.js";
import {getPdfDownloads, setPdfDownloads} from "../../services/dataService.js";
import {logError} from "../../services/logger.js";

const PAGE_SIZE = 12;
const LEVEL_ORDER = {A1: 1, A2: 2, B1: 3, B2: 4};
const STATUS_ORDER = {new: 0, progress: 1, weak: 2, mastered: 3};
const status = (row) => row.status === "learned" ? {id: "mastered", label: "Mastered"}
    : row.status === "needs practice" ? {id: "weak", label: "Weak"}
        : row.status === "in progress" || row.attemptsNumber || row.history?.length || row.tested
            ? {id: "progress", label: "In progress"} : {id: "new", label: "Not tested"};

function RuleStatus({row, dotOnly = false}) {
    const state = status(row);
    return <span className={`grammar-status${dotOnly ? " is-dot-only" : ""}`} data-status={state.id}><i aria-hidden="true" /><span className={`grammar-status-label${dotOnly ? " grammar-sr-only" : ""}`}>{state.label}</span></span>;
}

export default function GrammarRules({rows, theme, onOpenRule, onPractiseRule, onClearFilters, pageSize = PAGE_SIZE}) {
    const [page, setPage] = useState(1);
    const [sortBy, setSortBy] = useState("level");
    const [expandedRule, setExpandedRule] = useState(null);
    const listRef = useRef(null);
    const autoDownloadRan = useRef(false);
    const sorted = useMemo(() => [...rows].sort((a, b) => {
        const value = sortBy === "status" ? STATUS_ORDER[status(a).id] - STATUS_ORDER[status(b).id]
            : sortBy === "name" ? 0 : (LEVEL_ORDER[a.level] || 0) - (LEVEL_ORDER[b.level] || 0);
        return value || a.ruleName.localeCompare(b.ruleName);
    }), [rows, sortBy]);
    const pages = Math.max(1, Math.ceil(sorted.length / pageSize));
    const currentPage = Math.min(page, pages);
    const visibleRows = sorted.slice((currentPage - 1) * pageSize, currentPage * pageSize);

    useEffect(() => {
        if (autoDownloadRan.current) return;
        const url = new URL(window.location.href);
        const rule = url.searchParams.get("ruleToDownload");
        if (!rule || !sorted.length) return;
        autoDownloadRan.current = true;
        const pdfType = url.searchParams.get("pdf_type") || "translations";
        url.searchParams.delete("ruleToDownload");
        url.searchParams.delete("pdf_type");
        window.history.replaceState({}, "", url.pathname + url.search + url.hash);
        if (!sorted.some((row) => row.rule === rule)) return;
        void dowloadPdf(rule, pdfType).then(() => setPdfDownloads(getPdfDownloads() + 1)).catch(logError);
    }, [sorted]);

    const changePage = (next) => {
        setExpandedRule(null);
        setPage(next);
        requestAnimationFrame(() => listRef.current?.scrollIntoView({behavior: "smooth", block: "start"}));
    };

    return <section className="grammar-results" aria-label={t("Граматичні правила", "Grammar rules")}>
        <p className="grammar-sr-only" role="status">{t(`Знайдено правил: ${rows.length}`, `${rows.length} rules found`)}</p>
        <div className="grammar-card" ref={listRef}>
            {visibleRows.map((row) => {
                const variants = row.mastery?.variants || [];
                return <details className="grammar-rule" key={row.rule} open={expandedRule === row.rule}>
                    <summary className={`grammar-rule-summary${status(row).id === "new" ? " is-new" : ""}`}
                        onClick={(event) => {
                            event.preventDefault();
                            setExpandedRule((previous) => previous === row.rule ? null : row.rule);
                        }}>
                        <RuleStatus row={row} dotOnly />
                        <span className="grammar-rule-title">{row.ruleName}</span>
                        <CaretDown className="grammar-chevron" size={17} weight="bold" aria-hidden="true" />
                    </summary>
                    <div className="grammar-rule-details">
                        <div className="grammar-rule-panel">
                            {variants.length > 0 && <ul className="grammar-variants" aria-label="Parts of the rule">
                                {variants.map((variant) => <li key={variant.id}>
                                    <span>{variant.en}</span>
                                    <RuleStatus row={variant} />
                                </li>)}
                            </ul>}
                            <div className="grammar-rule-actions">
                                <button className="grammar-read-rule" type="button" onClick={() => onOpenRule(row)}>
                                    Read the rule <ArrowRight size={18} aria-hidden="true" />
                                </button>
                                <button className="grammar-practise-rule" type="button" onClick={() => onPractiseRule(row)}>Practise</button>
                            </div>
                        </div>
                    </div>
                </details>;
            })}
            {!visibleRows.length && <div className="grammar-empty">
                <MagnifyingGlass size={30} aria-hidden="true" />
                <h2>{t("Правил не знайдено", "No rules found")}</h2>
                <p>{t("Спробуйте інший запит або змініть фільтри.", "Try another search or adjust your filters.")}</p>
                <button className="grammar-open-rule" type="button" onClick={onClearFilters}>{t("Скинути фільтри", "Clear filters")}</button>
            </div>}
        </div>
        {rows.length > pageSize && <div className="grammar-list-footer">
            <GrammarSort value={sortBy} onChange={(value) => {setSortBy(value); setPage(1); setExpandedRule(null);}} />
            <Pagination page={currentPage} totalPages={pages} onPageChange={changePage} theme={theme} variant="minimal" />
        </div>}
    </section>;
}
