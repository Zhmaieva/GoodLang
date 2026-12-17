import {withIonicSymbols} from "../ionicSymbols.js";
import { useNavigate } from "react-router-dom";
import * as rulePages from "../../services/rulePages.js";
import { RULE_LABELS } from "../../utils/rules.js";
import MobileSheet from "./MobileSheet.jsx";
import { mobileCopy as t } from "./mobileCopy.js";
import GrammarCoverage from "../GrammarCoverage.jsx";

const pagesById = Object.fromEntries(Object.values(rulePages).filter((page) => page?.id).map((page) => [page.id, page]));

export default function MobileRuleSheet({ rule, statistics, onClose, returnToAnswer = false }) {
    const navigate = useNavigate();
    const page = pagesById[rule];
    const meaning = page?.sections.find((section) => section.type === "meaning" || section.type === "form");
    const examples = page?.sections.find((section) => section.type === "examples");
    const openFullExplanation = () => {
        onClose();
        navigate(`/rule/${encodeURIComponent(rule)}`);
    };
    return <MobileSheet title={page?.title || RULE_LABELS[rule] || rule} onClose={onClose}
        footer={<button className="gl-primary" onClick={returnToAnswer ? onClose : openFullExplanation}>{returnToAnswer ? t("До відповіді", "Back to answer") : t("Повне пояснення", "Full explanation")}</button>}>
        {meaning?.html && <p className="gl-rule-meaning" dangerouslySetInnerHTML={{ __html: withIonicSymbols(meaning.html) }} />}
        {examples?.items?.length > 0 && <div className="gl-rule-example">{examples.items.slice(0, 2).map((example, index) => <p key={index} dangerouslySetInnerHTML={{ __html: withIonicSymbols(Array.isArray(example) ? example.join(" ") : example) }} />)}</div>}
        <GrammarCoverage mastery={statistics?.mastery} />
    </MobileSheet>;
}
