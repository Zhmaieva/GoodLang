import IonicSummary from "./IonicSummary.jsx";
import {mobileCopy as t} from "./mobile/mobileCopy.js";

export default function GrammarCoverage({mastery, compact = false}) {
    if (!mastery?.coverage) return null;
    const {tested, total} = mastery.coverage;
    const summary = t(`Перевірено: ${tested} із ${total}`, `Tested: ${tested} of ${total}`);
    if (compact) return <span className="gl-row-subtitle">{summary}</span>;
    return <details className="grammar-coverage" onClick={(event) => event.stopPropagation()}>
        <IonicSummary>{summary}</IonicSummary>
        <ul>
            {mastery.variants.map((variant) => {
                const label = variant.status === "learned" ? t("Засвоєно", "Learned")
                    : variant.status === "needs practice" ? t("Потрібно повторити", "Needs practice")
                        : t("Ще не перевірено", "Not tested yet");
                return <li key={variant.id}>
                    <i className="grammar-coverage-dot" data-status={variant.status} role="img" aria-label={label} />
                    <span>{t(variant.uk, variant.en)}</span>
                </li>;
            })}
        </ul>
    </details>;
}
