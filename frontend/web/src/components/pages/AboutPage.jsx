import aboutHtml from "../../../about/index.html?raw";
import "../site-design.css";
import "./about.css";

// One public HTML source for the static page and client-side fallback.
const body = aboutHtml.match(/<body[^>]*>([\s\S]*?)<\/body>/i)?.[1] ?? "";

export default function AboutPage() {
    return <div className="gl-about-page" dangerouslySetInnerHTML={{__html: body}} />;
}
