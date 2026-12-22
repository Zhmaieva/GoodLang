import {useCallback, useEffect, useMemo, useRef, useState} from "react";
import {MagnifyingGlass, Stack} from "../IonicIcons.jsx";
import AppShell from "../AppShell.jsx";
import SiteHeader from "../SiteHeader.jsx";
import FooterBar from "../FooterBar.jsx";
import GrammarFilters from "../GrammarFilters.jsx";
import CatalogueOverview from "../CatalogueOverview.jsx";
import CatalogueEmptyState from "../CatalogueEmptyState.jsx";
import GrammarSort from "../GrammarSort.jsx";
import Pagination from "../Pagination.jsx";
import useMobileLayout from "../mobile/useMobileLayout.js";
import {callVocabularyApi, callVocabularyTranslationsApi} from "../../services/api.js";
import {refreshVocabularyMetadata} from "../../services/vocabularyMetadata.js";
import {localizationService} from "../../localization/localizationService.js";
import {off, on} from "../../services/events.js";
import {buildLocalVocabularySummary, getLocalVocabularyWords, mergeVocabularyWords} from "../../services/vocabularyService.js";
import {formatVocabularyWord, getVocabularyTranslation} from "../../../../../shared/vocabularyWords.mjs";
import {CATALOGUE_LEVEL_FILTERS, matchesCatalogueLevel} from "../../utils/catalogueLevels.js";
import "./grammar.css";
import "./vocabulary.css";

const LEVEL_ORDER = {A1: 1, A2: 2, B1: 3, B2: 4, C1: 5, C2: 6};
const STATUS_ORDER = {needsPractice: 1, learned: 2};
const STATUS_META = {
    learned: {id: "mastered", label: "Learned"},
    needsPractice: {id: "weak", label: "Weak"},
};

function displayStatus(word) {
    const status = word?.displayStatus || word?.status;
    return Object.hasOwn(STATUS_META, status) ? status : null;
}

// Observations stay available to the trainer, but the personal list only shows assessed words.
const assessedWords = (items) => items.filter((word) => displayStatus(word) !== null);

export default function VocabularyPage({theme}) {
    const isMobile = useMobileLayout();
    const wordsPerPage = isMobile ? 8 : 12;
    const locale = localizationService.getLocale() || "uk-UA";
    const [initialWords] = useState(() => assessedWords(getLocalVocabularyWords(locale)));
    const [words, setWords] = useState(initialWords);
    const [loading, setLoading] = useState(initialWords.length === 0);
    const [loadError, setLoadError] = useState("");
    const [filterLevel, setFilterLevel] = useState("all");
    const [weakChoice, setWeakChoice] = useState(null);
    const hasWeakWords = words.some(word => displayStatus(word) === "needsPractice");
    const weakOnly = hasWeakWords && (weakChoice ?? true);
    const [query, setQuery] = useState("");
    const [sortKey, setSortKey] = useState("level");
    const [page, setPage] = useState(1);
    const requestedTranslations = useRef(new Set());
    const requestVersion = useRef(0);
    const listRef = useRef(null);

    const loadVocabulary = useCallback(({silent = false} = {}) => {
        let cancelled = false;
        const version = ++requestVersion.current;
        const isCancelled = () => cancelled || version !== requestVersion.current;
        const locale = localizationService.getLocale() || "uk-UA";
        const displayWords = (items) => {
            const visible = assessedWords(items);
            setWords(visible);
            setLoadError("");
            void refreshVocabularyMetadata(visible, {locale, request: callVocabularyTranslationsApi,
                requested: requestedTranslations.current, isCancelled, onUpdate: (updated) => setWords(assessedWords(updated)),
            }).catch((error) => console.error("Could not refresh vocabulary metadata:", error));
        };
        if (!silent) setLoading(true);
        callVocabularyApi()
            .then((data) => {
                if (isCancelled()) return;
                displayWords(data?.syncSkipped ? getLocalVocabularyWords(locale) : mergeVocabularyWords(data?.words, locale));
            })
            .catch((error) => {
                if (isCancelled()) return;
                console.error("Failed to load vocabulary", error);
                const localWords = assessedWords(getLocalVocabularyWords(locale));
                displayWords(localWords);
                setLoadError(localWords.length > 0 ? "" : "Vocabulary is not available right now. Please try again later.");
            })
            .finally(() => {if (!isCancelled()) setLoading(false);});
        return () => {cancelled = true;};
    }, []);

    useEffect(() => {
        const cancel = loadVocabulary({silent: initialWords.length > 0});
        return () => {cancel(); requestVersion.current += 1;};
    }, [loadVocabulary, initialWords]);

    useEffect(() => {
        let cancelRefresh;
        const refreshWords = () => {
            cancelRefresh?.();
            cancelRefresh = loadVocabulary({silent: true});
        };
        on("vocabularyUpdated", refreshWords);
        return () => {
            cancelRefresh?.();
            off("vocabularyUpdated", refreshWords);
        };
    }, [loadVocabulary]);

    const summary = useMemo(() => buildLocalVocabularySummary(words), [words]);
    const filteredWords = useMemo(() => {
        const search = query.trim().toLocaleLowerCase();
        const filtered = words.filter((word) => matchesCatalogueLevel(word.level, filterLevel)
            && (!weakOnly || displayStatus(word) === "needsPractice")
            && (!search || [word.word, word.meaning, getVocabularyTranslation(word, locale)]
                .some((value) => String(value ?? "").toLocaleLowerCase().includes(search))));
        return filtered.sort((a, b) => {
            const order = sortKey === "status" ? STATUS_ORDER[displayStatus(a)] - STATUS_ORDER[displayStatus(b)]
                : sortKey === "name" ? 0 : (LEVEL_ORDER[String(a.level).toUpperCase()] ?? 999) - (LEVEL_ORDER[String(b.level).toUpperCase()] ?? 999);
            return order || String(a.word ?? "").localeCompare(String(b.word ?? ""));
        });
    }, [filterLevel, weakOnly, query, sortKey, words, locale]);

    const totalPages = Math.max(1, Math.ceil(filteredWords.length / wordsPerPage));
    const currentPage = Math.min(page, totalPages);
    const visibleWords = filteredWords.slice((currentPage - 1) * wordsPerPage, currentPage * wordsPerPage);
    const resetFilters = () => {setFilterLevel("all"); setWeakChoice(false); setQuery(""); setPage(1);};
    const changePage = (next) => {
        setPage(next);
        requestAnimationFrame(() => listRef.current?.scrollIntoView({behavior: "smooth", block: "start"}));
    };

    return <AppShell theme={theme} noPadding>
        <div className="grammar-layout grammar-catalogue vocabulary-layout">
            <SiteHeader theme={theme} />
            <main className="grammar-page vocabulary-page">
                <h1 className="grammar-sr-only">Vocabulary</h1>
                <CatalogueOverview name="Vocabulary" level={summary.vocabularyLevel.value}
                    levelLabel="Vocabulary level:" ariaLabel="Your vocabulary progress" />
                <GrammarFilters levels={CATALOGUE_LEVEL_FILTERS}
                    filterLevel={filterLevel} onLevelChange={(value) => {setFilterLevel(value); setPage(1);}}
                    query={query} onQueryChange={(value) => {setQuery(value); setPage(1);}}
                    weakOnly={weakOnly} onToggleWeak={() => {setWeakChoice(!weakOnly); setPage(1);}}
                    levelLabel="Vocabulary level" searchLabel="Search vocabulary by word or translation"
                    searchPlaceholder="Search word or translation…" searchId="vocabulary-search" />
                <section aria-label="Vocabulary words">
                    <p className="grammar-sr-only" role="status">{loading ? "Loading vocabulary…" : `${filteredWords.length} words found`}</p>
                    <div className="grammar-card vocabulary-card" ref={listRef}>
                        {loading ? <div className="grammar-empty" role="status">Loading vocabulary…</div>
                            : loadError ? <CatalogueEmptyState role="alert" title="Could not load vocabulary" description={loadError}
                                actionLabel="Try again" onAction={() => loadVocabulary()} />
                                : !words.length ? <CatalogueEmptyState icon={Stack} title="Your vocabulary starts here"
                                    description="Words you use correctly or need to practise will appear here."
                                    actionLabel="Start practising" to="/trainer" />
                                    : !visibleWords.length ? <CatalogueEmptyState icon={MagnifyingGlass} title="No words found"
                                        description="Try another search or adjust your filters."
                                        actionLabel="Clear filters" onAction={resetFilters} /> : <ul className="vocabulary-list">
                                {visibleWords.map((word) => {
                                    const status = STATUS_META[displayStatus(word)];
                                    const translation = getVocabularyTranslation(word, locale);
                                    return <li className="vocabulary-row" key={word.id || word.senseId || word.word}>
                                        <div className="vocabulary-word-content">
                                            <p className="vocabulary-word">
                                                <span className="grammar-status is-dot-only" data-status={status.id}><i aria-hidden="true" /><span className="grammar-status-label grammar-sr-only">{status.label}</span></span>
                                                <span className="vocabulary-word-text"><strong lang="en">{formatVocabularyWord(word.word)}</strong>
                                                    <span className="vocabulary-translation" lang={locale}> / {translation || "—"}</span></span>
                                            </p>
                                            {(word.definition || word.partOfSpeech) && <p className="vocabulary-definition" lang="en">
                                                {[word.definition, word.partOfSpeech].filter(Boolean).join(" · ")}
                                            </p>}
                                        </div>
                                    </li>;
                                })}
                            </ul>}
                    </div>
                    {!loading && !loadError && filteredWords.length > 0 && <div className="grammar-list-footer">
                        <GrammarSort value={sortKey} onChange={(value) => {setSortKey(value); setPage(1);}} />
                        <Pagination page={currentPage} totalPages={totalPages} onPageChange={changePage} theme={theme} variant="minimal" />
                    </div>}
                </section>
            </main>
            <FooterBar theme={theme} />
        </div>
    </AppShell>;
}
