import {mobileCopy as t} from "./mobile/mobileCopy.js";

export default function GrammarCoverage({mastery, compact = false}) {
    if (!mastery?.coverage) return null;
    const {tested, total} = mastery.coverage;
    const summary = t(`Перевірено: ${tested} із ${total}`, `Tested: ${tested} of ${total}`);
    if (compact) return <span className="gl-row-subtitle">{summary}</span>;
    return <details className="grammar-coverage" onClick={(event) => event.stopPropagation()}>
        <summary>{summary}</summary>
        <ul>
            {mastery.variants.map((variant) => <li key={variant.id}>
                <i className="grammar-coverage-dot" data-status={variant.status} aria-hidden="true" />
                <span>{t(variant.uk, variant.en)} — {variant.status === "learned" ? t("Засвоєно", "Learned")
                    : variant.status === "needs practice" ? t("Потрібно повторити", "Needs practice")
                        : t("Ще не перевірено", "Not tested yet")}</span>
            </li>)}
        </ul>
    </details>;
}
