import React, {useEffect, useMemo, useState} from "react";
import { useNavigate } from "react-router-dom";
import {
    seedWordsMap,
    computeKPIs,
    computeVocab,
    statusOf,
    pct,
    fmtDate,
    fmtLastPractice,
    getSmartQueue,
} from "./analyticsLogic";
import "./analytics.css";

import KPIGrid from "../KPIGrid";
import FiltersBar from "../FiltersBar";
import RulesTable from "../training/RulesTable.jsx";
import WeakFocus from "../WeakFocus";
import FooterBar from "../FooterBar";
import {getAllStatistics, getOverallAccuracy} from "../../services/dataService.js";
import AppShell from "../AppShell.jsx";
import {callAccountInfoApi} from "../../services/api.js";
import { APP_BACKGROUND_COLOR } from "../../theme.js";
import SiteHeader from "../SiteHeader.jsx";
import MobileGrammar from "../mobile/MobileGrammar.jsx";

export default function AnalyticsPage({theme}) {
    const navigate = useNavigate();

    // ----- State (mirrors your script) -----
    const [rules, setRules] = useState([...getAllStatistics()]);
    const [words, setWords] = useState(seedWordsMap());
    const [filterLevel, setFilterLevel] = useState("all");
    const [statusFilter, setStatusFilter] = useState("all");
    const [query, setQuery] = useState("");
    const [queue, setQueue] = useState([]);
    const [account, setAccount] = useState(null);

    const [isMobile, setIsMobile] = useState(window.innerWidth < 915);
    const [isTeacher, setIsTeacher] = useState(false);
    const [hasData, setHasData] = useState(false);

    useEffect(() => {
        const isTeacher = localStorage.getItem("teacher") === "true";
        setIsTeacher(isTeacher);

        const overall = getOverallAccuracy();
        if (overall.attemptsLeft === 0) {
            setHasData(true);
        }

        const handleResize = () => setIsMobile(window.innerWidth < 915);

        // ✅ initial load
        loadAccountInfo().then();

        // ✅ poll every 5s
        const intervalId = setInterval(() => {
            loadAccountInfo().then();
        }, 5000);

        // ✅ (optional) stop polling when tab is hidden to reduce spam
        const onVis = () => {
            if (document.hidden) return; // keep interval but skip work
            loadAccountInfo().then();
        };
        document.addEventListener("visibilitychange", onVis);

        window.addEventListener("resize", handleResize);

        return () => {
            clearInterval(intervalId);
            document.removeEventListener("visibilitychange", onVis);
            window.removeEventListener("resize", handleResize);
        };
    }, []);

    const loadAccountInfo = async () => {
        const account = await callAccountInfoApi();
        setAccount(account);
        setRules([...getAllStatistics()]);
    }


    // ----- Derived -----
    const filteredRules = useMemo(() => {
        const q = query.trim().toLowerCase();

        // Map GoodLang levels → CEFR ranges
        const LEVEL_TO_DIFFICULTY = {
            beginner: ["A1"],
            intermediate: ["A2", "B1"],
            advanced: ["B2"],
        };

        return rules
            .filter(r => {
                if (filterLevel === "all") return true;

                const group = LEVEL_TO_DIFFICULTY[filterLevel] || [];
                // keep rule if its level is within this group
                return group.includes(r.level);
            })
            .filter(r => !q || r.ruleName.toLowerCase().includes(q));
    }, [rules, filterLevel, query]);


    const tableRows = useMemo(() => {
        if (statusFilter === "learned") {
            return filteredRules.filter((rule) => statusOf(rule).cls === "ok");
        }

        if (statusFilter === "weak") {
            return filteredRules.filter((rule) => statusOf(rule).cls === "bad");
        }

        return filteredRules;
    }, [filteredRules, statusFilter]);

    const kpis = useMemo(() => computeKPIs(filteredRules), [filteredRules]);
    const vocab = useMemo(() => computeVocab(words), [words]);

    // ----- Handlers -----
    const onGenerateQueue = () => setQueue(getSmartQueue(words, 10));
    const onStartPractice = () => alert("Start practicing: connect this button to your app’s practice screen.");

    const onExportJSON = () => {
        const payload = {
            rules,
            vocab: Array.from(words.values()),
            smartQueue: queue,
        };
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "GoodLang-analytics.json";
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
    };

    const pageLayoutStyle = {
        width: "100%",
        minHeight: "var(--app-viewport-height, 100vh)",
        display: "flex",
        flexDirection: "column",
        background: theme?.bg ?? APP_BACKGROUND_COLOR,
    };

    const pageShellStyle = {
        width: "100%",
        flex: "1 0 auto",
        minHeight: 0,
        display: "flex",
        alignItems: "flex-start",
        justifyContent: "center",
        padding: isMobile
            ? "18px 12px calc(18px + var(--mobile-nav-clearance, 0px))"
            : "40px 24px",
        background: theme?.bg ?? APP_BACKGROUND_COLOR,
    };

    const pageContentStyle = {
        minWidth: 0,
        width: "100%",
        maxWidth: 1180,
        minHeight: "auto",
        display: "flex",
        flexDirection: "column",
        padding: 0,
        border: "none",
        borderRadius: 0,
        background: theme?.bg ?? APP_BACKGROUND_COLOR,
        boxShadow: "none",
        boxSizing: "border-box",
    };

    if (isMobile) {
        return <AppShell theme={theme} noPadding><SiteHeader theme={theme} />
            <MobileGrammar rows={tableRows} query={query} setQuery={setQuery}
                statusFilter={statusFilter} setStatusFilter={setStatusFilter}
                filterLevel={filterLevel} setFilterLevel={setFilterLevel} kpis={kpis} />
        </AppShell>;
    }

    return (
        <AppShell theme={theme} noPadding>
            <div style={pageLayoutStyle}>
                <SiteHeader theme={theme} showPracticeButton />
                <div style={pageShellStyle}>
                    <main style={pageContentStyle}>
                        {
                            (!isMobile || !isTeacher || hasData) &&
                            <KPIGrid
                                theme={theme}
                                attempts={kpis.totalAttempts}
                                masteredRules={kpis.mastered}
                                masteredRulesSelected={statusFilter === "learned"}
                                onMasteredRulesClick={() => setStatusFilter("learned")}
                            />
                        }

                        <FiltersBar
                            advanced={(!isMobile || !isTeacher || hasData)}
                            filterLevel={filterLevel}
                            onLevelChange={setFilterLevel}
                            query={query}
                            onQueryChange={setQuery}
                            showWeakOnly={statusFilter === "weak"}
                            onToggleWeak={() => setStatusFilter((current) => (
                                current === "weak" ? "all" : "weak"
                            ))}
                            theme={theme}
                        />
                        <div style={{ marginBottom: 0 }}>
                            <RulesTable
                                advanced={(!isMobile || !isTeacher || hasData)}
                                account={account}
                                theme={theme}
                                rows={tableRows}
                                filterKey={JSON.stringify([filterLevel, statusFilter, query])}
                                pct={pct}
                                statusOf={statusOf}
                                fmtDate={fmtDate}
                                fmtLastPractice={fmtLastPractice}
                                onRowClick={(rule) => {
                                    navigate(`/rule/${rule.rule}`);
                                }}
                            />
                        </div>

                        {/*<WeakFocus rows={filteredRules} pct={pct} statusOf={statusOf} fmtDate={fmtDate} theme={theme}
                                   onTrainingComplete={(statistics) => setRules(statistics)}
                        />
                        <QueueSection*/}
                        {/*    queue={queue}*/}
                        {/*    onGenerate={onGenerateQueue}*/}
                        {/*    onStartPractice={onStartPractice}*/}
                        {/*    fmtDateEnShort={fmtDateEnShort}*/}
                        {/*/>*/}
                    </main>

                </div>
                <FooterBar theme={theme}/>
            </div>
        </AppShell>
    );
}
