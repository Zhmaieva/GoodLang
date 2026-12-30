import aboutHtml from "../../../about/index.html?raw";
import fontUrl from "../../assets/fonts/source-serif-4/SourceSerif4Variable-Roman.ttf.woff2?url";

// Reuse the public, crawlable HTML if a client-side navigation or a host's
// SPA fallback reaches this route. Keep one source for both render paths.
const body = aboutHtml.match(/<body>([\s\S]*?)<\/body>/i)?.[1] ?? "";
const styles = aboutHtml.match(/<style>([\s\S]*?)<\/style>/i)?.[1] ?? "";
// Raw imports do not run Vite's CSS URL transformation. Resolve the font for
// the React fallback as well as the independently built static page.
const resolvedStyles = styles.replace("../src/assets/fonts/source-serif-4/SourceSerif4Variable-Roman.ttf.woff2", fontUrl);

export default function AboutPage() {
    return <><style>{resolvedStyles}</style><div dangerouslySetInnerHTML={{__html: body}} /></>;
}
