import {useEffect, useMemo, useState} from "react";
import {useNavigate} from "react-router-dom";
import {computeKPIs, statusOf} from "./analyticsLogic";
import {getAllStatistics, inferUserLevel} from "../../services/dataService.js";
import {callAccountInfoApi} from "../../services/api.js";
import {logError} from "../../services/logger.js";
import {off, on} from "../../services/events.js";
import AppShell from "../AppShell.jsx";
import SiteHeader from "../SiteHeader.jsx";
import FooterBar from "../FooterBar.jsx";
import GrammarFilters from "../GrammarFilters.jsx";
import GrammarRules from "../training/GrammarRules.jsx";
import MobileRuleSheet from "../mobile/MobileRuleSheet.jsx";
import {mobileCopy as t} from "../mobile/mobileCopy.js";
import "./grammar.css";

const LEVEL_GROUPS = {beginner: ["A1"], intermediate: ["A2", "B1"], advanced: ["B2"]};
const LEVEL_NAMES = {A1: "Beginner", A2: "Intermediate", B1: "Intermediate", B2: "Advanced"};

export default function AnalyticsPage({theme}) {
    const navigate = useNavigate();
    const [rules, setRules] = useState(() => [...getAllStatistics()]);
    const [filterLevel, setFilterLevel] = useState("all");
    const [weakOnly, setWeakOnly] = useState(false);
    const [query, setQuery] = useState("");
    const [selectedRule, setSelectedRule] = useState(null);

    useEffect(() => {
        let active = true;
        const refreshRules = () => {if (active) setRules([...getAllStatistics()]);};
        const refresh = async () => {
            try {await callAccountInfoApi();}
            catch (error) {logError(error);}
            refreshRules();
        };
        void refresh();
        const interval = setInterval(() => {if (!document.hidden) void refresh();}, 5000);
        const onVisible = () => {if (!document.hidden) void refresh();};
        document.addEventListener("visibilitychange", onVisible);
        on("weeklyProgressUpdate", refreshRules);
        return () => {
            active = false;
            clearInterval(interval);
            document.removeEventListener("visibilitychange", onVisible);
            off("weeklyProgressUpdate", refreshRules);
        };
    }, []);

    const filteredRules = useMemo(() => {
        const search = query.trim().toLowerCase();
        return rules.filter((rule) => (filterLevel === "all" || LEVEL_GROUPS[filterLevel]?.includes(rule.level))
            && (!search || rule.ruleName.toLowerCase().includes(search))
            && (!weakOnly || statusOf(rule).cls === "bad"));
    }, [rules, filterLevel, query, weakOnly]);

    const summary = useMemo(() => {
        const kpis = computeKPIs(rules);
        const accuracy = Number.isFinite(kpis.accuracy?.accuracy) ? kpis.accuracy.accuracy : 0;
        let level = inferUserLevel()?.level || "A1";
        if (level === "A1" && accuracy > 40) level = "A2";
        if (level !== "B2" && accuracy > 85) level = "B2";
        return {level: LEVEL_NAMES[level] || "Beginner", attempts: kpis.totalAttempts};
    }, [rules]);

    const openRule = (row) => {
        if (window.innerWidth < 915) setSelectedRule(row);
        else navigate(`/rule/${encodeURIComponent(row.rule)}`);
    };
    const clearFilters = () => {setFilterLevel("all"); setWeakOnly(false); setQuery("");};
    const filterKey = JSON.stringify([filterLevel, weakOnly, query]);

    return <AppShell theme={theme} noPadding>
        <div className="grammar-layout">
            <SiteHeader theme={theme} showPracticeButton />
            <main className="grammar-page">
                <h1 className="grammar-sr-only">{t("Граматика", "Grammar")}</h1>
                <p className="grammar-overview" aria-label={t("Ваш прогрес у граматиці", "Your grammar progress")}>
                    <strong>{summary.level}</strong><span aria-hidden="true">·</span>
                    <span>{summary.attempts} {t("спроб", summary.attempts === 1 ? "attempt" : "attempts")}</span>
                </p>
                <GrammarFilters filterLevel={filterLevel} onLevelChange={setFilterLevel}
                    query={query} onQueryChange={setQuery} weakOnly={weakOnly} onToggleWeak={() => setWeakOnly((value) => !value)} />
                <GrammarRules key={filterKey} rows={filteredRules} theme={theme} onOpenRule={openRule}
                    onPractiseRule={(row) => navigate(`/rule/${encodeURIComponent(row.rule)}#practice`)} onClearFilters={clearFilters} />
            </main>
            <FooterBar theme={theme} />
        </div>
        {selectedRule && <MobileRuleSheet rule={selectedRule.rule} statistics={selectedRule} onClose={() => setSelectedRule(null)} />}
    </AppShell>;
}
