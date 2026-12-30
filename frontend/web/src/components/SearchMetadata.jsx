import {useEffect} from "react";
import {useLocation} from "react-router-dom";

const HOME_TITLE = "GoodLang — Personalised English Practice";
const HOME_DESCRIPTION = "Practise English by translating sentences. Get feedback on your answers and personalised exercises based on your past mistakes.";

export function searchMetadata(pathname) {
    const path = pathname.replace(/\/+$/, "") || "/";
    if (path === "/about") {
        return {
            title: "How GoodLang Works — Personalised English Practice",
            description: "Learn how GoodLang uses your past mistakes to personalise English translation exercises, with answer feedback, grammar practice and vocabulary revision.",
            canonical: "https://goodlang.app/about/",
            robots: "index,follow",
        };
    }
    if (path === "/" || path === "/trainer") {
        return {title: HOME_TITLE, description: HOME_DESCRIPTION, canonical: "https://goodlang.app/", robots: "index,follow"};
    }
    if (/^\/rule\/[A-Z0-9_]+$/.test(path) || /^\/try\/[a-z0-9-]+$/.test(path)) {
        return {title: "GoodLang — English Practice", description: HOME_DESCRIPTION, canonical: `https://goodlang.app${path}`, robots: "index,follow"};
    }
    // Account, checkout and personalised catalogues are application screens,
    // not public descriptions of the product. Keep them out of search results.
    return {title: "GoodLang", description: HOME_DESCRIPTION, canonical: null, robots: "noindex,follow"};
}

export default function SearchMetadata() {
    const {pathname} = useLocation();
    useEffect(() => {
        const metadata = searchMetadata(pathname);
        document.title = metadata.title;
        for (const [selector, attribute, value] of [
            ['meta[name="description"]', 'content', metadata.description],
            ['meta[name="robots"]', 'content', metadata.robots],
            ['meta[property="og:title"]', 'content', metadata.title],
            ['meta[property="og:description"]', 'content', metadata.description],
            ['meta[property="og:url"]', 'content', metadata.canonical],
            ['meta[name="twitter:title"]', 'content', metadata.title],
            ['meta[name="twitter:description"]', 'content', metadata.description],
        ]) {
            const element = document.querySelector(selector);
            if (value) element?.setAttribute(attribute, value);
            else element?.removeAttribute(attribute);
        }
        let canonical = document.querySelector('link[rel="canonical"]');
        if (metadata.canonical) {
            if (!canonical) {
                canonical = document.createElement('link');
                canonical.rel = 'canonical';
                document.head.appendChild(canonical);
            }
            canonical.href = metadata.canonical;
        } else canonical?.remove();
    }, [pathname]);
    return null;
}
