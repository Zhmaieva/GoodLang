import {mobileCopy as t} from "./mobile/mobileCopy.js";

export default function GrammarCoverage({mastery, compact = false}) {
    if (!mastery?.coverage) return null;
    const {tested, total} = mastery.coverage;
    const summary = t(`Перевірено: ${tested} із ${total}`, `Tested: ${tested} of ${total}`);
    if (compact) return <span className="gl-row-subtitle">{summary}</span>;
    return <details style={{marginTop: 8, fontSize: "0.88em"}} onClick={(event) => event.stopPropagation()}>
        <summary style={{cursor: "pointer"}}>{summary}</summary>
        <ul style={{paddingLeft: 18, margin: "8px 0", fontSize: "0.95em"}}>
            {mastery.variants.map((variant) => <li key={variant.id} style={{marginTop: 5}}>
                {t(variant.uk, variant.en)} — {variant.status === "learned" ? t("Засвоєно", "Learned")
                    : variant.status === "needs practice" ? t("Потрібно повторити", "Needs practice")
                        : t("Ще не перевірено", "Not tested yet")}
            </li>)}
        </ul>
    </details>;
}
