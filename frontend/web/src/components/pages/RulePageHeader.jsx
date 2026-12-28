import RuleBackHeader from "../mobile/RuleBackHeader.jsx";
import useMobileLayout from "../mobile/useMobileLayout.js";
import GetAppButton from "../AppDownloads.jsx";
import {useEffect, useState} from "react";
import {Link} from "react-router-dom";
import {CaretLeft} from "../IonicIcons.jsx";
import {RuleStatus} from "../training/GrammarRules.jsx";
import {getAllStatistics} from "../../services/dataService.js";
import {on, off} from "../../services/events.js";
import "./rule-page-header.css";

export default function RulePageHeader({data}) {
    const isMobile = useMobileLayout();
    const readStatistics = () => getAllStatistics().find(({rule}) => rule === data.id) || {rule: data.id};
    const [statistics, setStatistics] = useState(readStatistics);
    useEffect(() => {
        const refresh = () => setStatistics(getAllStatistics().find(({rule}) => rule === data.id) || {rule: data.id});
        refresh();
        on("weeklyProgressUpdate", refresh);
        on("refreshAccount", refresh);
        window.addEventListener("storage", refresh);
        return () => {
            off("weeklyProgressUpdate", refresh);
            off("refreshAccount", refresh);
            window.removeEventListener("storage", refresh);
        };
    }, [data.id]);
    const current = statistics.rule === data.id ? statistics : readStatistics();
    return <header className="gl-rule-page-header">
        <>{isMobile ? <RuleBackHeader label="Grammar" to="/analytics" accessibilityLabel="Back to Grammar" /> : <div className="gl-rule-download-row"><Link to="/analytics" className="gl-rule-page-back"><CaretLeft size="inline" aria-hidden="true" />Grammar</Link><GetAppButton /></div>}</>
        <h1 id="gl-rule-page-title">{data.title}</h1>
        <div className="gl-rule-page-metadata">
            <RuleStatus row={current} />
            {current.level && <><span aria-hidden="true">·</span><span aria-label={`Level ${current.level}`}>{current.level}</span></>}
        </div>
    </header>;
}
