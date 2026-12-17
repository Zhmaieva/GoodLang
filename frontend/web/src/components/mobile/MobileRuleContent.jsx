import {withIonicSymbols} from "../ionicSymbols.js";
import {Link} from "react-router-dom";
import {ArrowRight, CaretLeft, Lightbulb} from "../IonicIcons.jsx";
import Trainer from "../training/Trainer.jsx";
import "./mobile-full-rule.css";

const cleanUsage = (value) => String(value ?? "").replace(/^[\p{Extended_Pictographic}\uFE0F]+\s*/u, "");
const CONTENT_TYPES = new Set(["meaning", "form", "clarification", "short_answers", "usage", "forms", "examples", "mistakes"]);

// Rule content is trusted, bundled teaching material shared with the desktop page.
function Prose({html, className = ""}) {
    return html ? <div className={`gl-full-rule-prose ${className}`} dangerouslySetInnerHTML={{__html: withIonicSymbols(html)}} /> : null;
}

function RuleNote({html}) {
    return html ? <aside className="gl-full-rule-note">
        <Lightbulb size="control" aria-hidden="true" />
        <Prose html={html} />
    </aside> : null;
}

function RuleSection({section, formatMistake}) {
    switch (section.type) {
        case "meaning":
        case "form":
        case "clarification":
        case "short_answers":
            return <Prose html={section.html} />;
        case "usage":
            return <>
                <ul className="gl-full-rule-usage" role="list">
                    {(section.badges || []).map((html, index) => <li key={index}><Prose html={cleanUsage(html)} /></li>)}
                </ul>
                <Prose html={section.hint} className="gl-full-rule-hint" />
            </>;
        case "forms":
            return <>
                <div className="gl-full-rule-table" role="region" aria-label={section.title || "Rule forms"} tabIndex={0}>
                    <table>
                        {section.headers?.length > 0 && <thead><tr>{section.headers.map((header, index) => <th scope="col" key={index}>{header}</th>)}</tr></thead>}
                        <tbody>{(section.rows || []).map((row, index) => <tr key={index}>
                            {row.map((cell, cellIndex) => <td key={cellIndex}>{typeof cell === "string"
                                ? <span dangerouslySetInnerHTML={{__html: withIonicSymbols(cell)}} /> : cell}</td>)}
                        </tr>)}</tbody>
                    </table>
                </div>
                <Prose html={section.hint} className="gl-full-rule-hint" />
            </>;
        case "examples":
            return <div className="gl-full-rule-examples">
                {(section.items || []).map((item, index) => {
                    const [english, translation] = Array.isArray(item) ? item : [item];
                    return <div className="gl-full-rule-example" key={index}>
                        <Prose html={english} />
                        <Prose html={translation} className="gl-full-rule-translation" />
                    </div>;
                })}
            </div>;
        case "mistakes":
            return <>
                <ul className="gl-full-rule-mistakes" role="list">
                    {(section.bullets || []).map((html, index) => <li key={index}><Prose html={formatMistake(html)} /></li>)}
                </ul>
                <RuleNote html={section.note} />
            </>;
        default:
            return null;
    }
}

export default function MobileRuleContent({data, theme, formatMistake}) {
    const hasPractice = data.sections.some((section) => section.type === "trainer");
    return <main className="gl-full-rule-page" aria-labelledby="gl-full-rule-title">
        <header className="gl-full-rule-hero">
            <div className="gl-full-rule-links">
                <Link to="/analytics" className="gl-full-rule-back"><CaretLeft size="inline" aria-hidden="true" />Grammar</Link>
                {hasPractice && <Link to={`/rule/${encodeURIComponent(data.id)}#practice`} className="gl-full-rule-jump">Practise<ArrowRight size="inline" aria-hidden="true" /></Link>}
            </div>
            <h1 id="gl-full-rule-title">{data.title}</h1>
        </header>
        <article className="gl-full-rule-article" aria-label="Full explanation">
            {data.sections.filter((section) => CONTENT_TYPES.has(section.type)).map((section, index) => <section
                className={`gl-full-rule-section gl-full-rule-section-${section.type}`} key={`${data.id}-${section.type}-${index}`}>
                {section.title && <h2>{section.title}</h2>}
                <RuleSection section={section} formatMistake={formatMistake} />
            </section>)}
        </article>
        {hasPractice && <section id="practice" className="gl-full-rule-practice" aria-labelledby="gl-full-rule-practice-title">
            <h2 id="gl-full-rule-practice-title">Practise this rule</h2>
            <Trainer notFocused nextRule={data.id} theme={theme} />
        </section>}
    </main>;
}
