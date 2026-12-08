import {useCallback, useEffect, useMemo, useRef, useState} from "react";
import {Link} from "react-router-dom";
import {MagnifyingGlass, Stack} from "@phosphor-icons/react";
import AppShell from "../AppShell.jsx";
import SiteHeader from "../SiteHeader.jsx";
import FooterBar from "../FooterBar.jsx";
import GrammarFilters from "../GrammarFilters.jsx";
import GrammarSort from "../GrammarSort.jsx";
import Pagination from "../Pagination.jsx";
import {callVocabularyApi, callVocabularyTranslationsApi} from "../../services/api.js";
import {refreshVocabularyMetadata} from "../../services/vocabularyMetadata.js";
import {localizationService} from "../../localization/localizationService.js";
import {off, on} from "../../services/events.js";
import {getOverallAccuracy} from "../../services/dataService.js";
import {buildLocalVocabularySummary, getLocalVocabularyWords, mergeVocabularyWords} from "../../services/vocabularyService.js";
import {formatVocabularyWord, getVocabularyTranslation} from "../../../../../shared/vocabularyWords.mjs";
import "./grammar.css";
import "./vocabulary.css";

const WORDS_PER_PAGE = 10;
const LEVEL_ORDER = {A1: 1, A2: 2, B1: 3, B2: 4, C1: 5, C2: 6};
const LEVEL_NAMES = {A1: "Beginner", A2: "Intermediate", B1: "Intermediate", B2: "Advanced", C1: "Advanced", C2: "Advanced"};
const STATUS_ORDER = {needsPractice: 1, inProgress: 2, learned: 3};
const STATUS_META = {
    inProgress: {id: "progress", label: "In progress"},
    learned: {id: "mastered", label: "Mastered"},
    needsPractice: {id: "weak", label: "Weak"},
};

function displayStatus(word) {
    const status = word?.displayStatus || word?.status;
    return STATUS_META[status] ? status : "inProgress";
}

const levelName = (level) => LEVEL_NAMES[String(level ?? "").toUpperCase()] || "";

export default function VocabularyPage({theme}) {
    const locale = localizationService.getLocale() || "uk-UA";
    const [initialWords] = useState(() => getLocalVocabularyWords(locale));
    const [words, setWords] = useState(initialWords);
    const [loading, setLoading] = useState(initialWords.length === 0);
    const [loadError, setLoadError] = useState("");
    const [filterLevel, setFilterLevel] = useState("all");
    const [weakOnly, setWeakOnly] = useState(false);
    const [query, setQuery] = useState("");
    const [sortKey, setSortKey] = useState("level");
    const [page, setPage] = useState(1);
    const [sentencesLeft, setSentencesLeft] = useState(() => Math.max(0, Number(getOverallAccuracy()?.attemptsLeft) || 0));
    const requestedTranslations = useRef(new Set());
    const requestVersion = useRef(0);
    const listRef = useRef(null);

    const loadVocabulary = useCallback(({silent = false} = {}) => {
        let cancelled = false;
        const version = ++requestVersion.current;
        const isCancelled = () => cancelled || version !== requestVersion.current;
        const locale = localizationService.getLocale() || "uk-UA";
        const displayWords = (items) => {
            setWords(items);
            setLoadError("");
            void refreshVocabularyMetadata(items, {locale, request: callVocabularyTranslationsApi,
                requested: requestedTranslations.current, isCancelled, onUpdate: setWords,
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
                const localWords = getLocalVocabularyWords(locale);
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
        const refreshEvaluation = () => setSentencesLeft(Math.max(0, Number(getOverallAccuracy()?.attemptsLeft) || 0));
        const refreshWords = () => {
            refreshEvaluation();
            cancelRefresh?.();
            cancelRefresh = loadVocabulary({silent: true});
        };
        on("vocabularyUpdated", refreshWords);
        on("weeklyProgressUpdate", refreshEvaluation);
        return () => {
            cancelRefresh?.();
            off("vocabularyUpdated", refreshWords);
            off("weeklyProgressUpdate", refreshEvaluation);
        };
    }, [loadVocabulary]);

    const summary = useMemo(() => buildLocalVocabularySummary(words), [words]);
    const counts = useMemo(() => ({
        learned: words.filter((word) => displayStatus(word) === "learned").length,
        weak: words.filter((word) => displayStatus(word) === "needsPractice").length,
    }), [words]);
    const filteredWords = useMemo(() => {
        const search = query.trim().toLocaleLowerCase();
        const filtered = words.filter((word) => (filterLevel === "all" || levelName(word.level).toLowerCase() === filterLevel)
            && (!weakOnly || displayStatus(word) === "needsPractice")
            && (!search || [word.word, word.meaning, getVocabularyTranslation(word, locale)]
                .some((value) => String(value ?? "").toLocaleLowerCase().includes(search))));
        return filtered.sort((a, b) => {
            const order = sortKey === "status" ? STATUS_ORDER[displayStatus(a)] - STATUS_ORDER[displayStatus(b)]
                : sortKey === "name" ? 0 : (LEVEL_ORDER[String(a.level).toUpperCase()] ?? 999) - (LEVEL_ORDER[String(b.level).toUpperCase()] ?? 999);
            return order || String(a.word ?? "").localeCompare(String(b.word ?? ""));
        });
    }, [filterLevel, weakOnly, query, sortKey, words, locale]);

    const totalPages = Math.max(1, Math.ceil(filteredWords.length / WORDS_PER_PAGE));
    const currentPage = Math.min(page, totalPages);
    const visibleWords = filteredWords.slice((currentPage - 1) * WORDS_PER_PAGE, currentPage * WORDS_PER_PAGE);
    const resetFilters = () => {setFilterLevel("all"); setWeakOnly(false); setQuery(""); setPage(1);};
    const changePage = (next) => {
        setPage(next);
        requestAnimationFrame(() => listRef.current?.scrollIntoView({behavior: "smooth", block: "start"}));
    };
    const evaluationPending = sentencesLeft > 0;

    return <AppShell theme={theme} noPadding>
        <div className="grammar-layout vocabulary-layout">
            <SiteHeader theme={theme} />
            <main className="grammar-page vocabulary-page">
                <h1 className="grammar-sr-only">Vocabulary</h1>
                <p className="grammar-overview" aria-label="Your vocabulary progress">
                    <strong>{evaluationPending || !words.length ? "Vocabulary" : summary?.vocabularyLevel?.value || "Vocabulary"}</strong>
                    {evaluationPending && <><span aria-hidden="true">·</span><span>{sentencesLeft} {sentencesLeft === 1 ? "sentence" : "sentences"} left for evaluation</span></>}
                    {words.length > 0 && <><span aria-hidden="true">·</span><span>{counts.learned} learned</span>
                        <span aria-hidden="true">·</span><span>{counts.weak} {counts.weak === 1 ? "needs practice" : "need practice"}</span></>}
                </p>
                <GrammarFilters filterLevel={filterLevel} onLevelChange={(value) => {setFilterLevel(value); setPage(1);}}
                    query={query} onQueryChange={(value) => {setQuery(value); setPage(1);}}
                    weakOnly={weakOnly} onToggleWeak={() => {setWeakOnly((value) => !value); setPage(1);}}
                    levelLabel="Vocabulary level" searchLabel="Search vocabulary by word or translation"
                    searchPlaceholder="Search word or translation…" searchId="vocabulary-search" />
                <section aria-label="Vocabulary words">
                    <p className="grammar-sr-only" role="status">{loading ? "Loading vocabulary…" : `${filteredWords.length} words found`}</p>
                    <div className="grammar-card vocabulary-card" ref={listRef}>
                        {loading ? <div className="grammar-empty" role="status">Loading vocabulary…</div>
                            : loadError ? <div className="grammar-empty" role="alert">
                                <h2>Could not load vocabulary</h2><p>{loadError}</p>
                                <button className="grammar-open-rule" type="button" onClick={() => loadVocabulary()}>Try again</button>
                            </div> : !words.length ? <div className="grammar-empty">
                                <Stack size={32} aria-hidden="true" /><h2>Your vocabulary starts here</h2>
                                <p>Words from your practice will appear here.</p>
                                <Link className="grammar-practise-rule vocabulary-empty-action" to="/trainer">Start practising</Link>
                            </div> : !visibleWords.length ? <div className="grammar-empty">
                                <MagnifyingGlass size={30} aria-hidden="true" /><h2>No words found</h2>
                                <p>Try another search or adjust your filters.</p>
                                <button className="grammar-open-rule" type="button" onClick={resetFilters}>Clear filters</button>
                            </div> : <ul className="vocabulary-list">
                                {visibleWords.map((word) => {
                                    const status = STATUS_META[displayStatus(word)];
                                    const translation = getVocabularyTranslation(word, locale);
                                    return <li className="vocabulary-row" key={word.id || word.senseId || word.word}>
                                        <div className="vocabulary-word-content">
                                            <p className="vocabulary-word"><strong lang="en">{formatVocabularyWord(word.word)}</strong>
                                                <span className="vocabulary-translation" lang={locale}> / {translation || "—"}</span></p>
                                            {(word.definition || word.partOfSpeech) && <p className="vocabulary-definition" lang="en">
                                                {[word.definition, word.partOfSpeech].filter(Boolean).join(" · ")}
                                            </p>}
                                        </div>
                                        <span className="grammar-status" data-status={status.id}><i aria-hidden="true" />{status.label}</span>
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
