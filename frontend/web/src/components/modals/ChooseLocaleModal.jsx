import {reloadApp} from "../../services/reloadApp.js";
import {useEffect, useLayoutEffect, useMemo, useRef, useState} from "react";
import {createPortal} from "react-dom";
import {X} from "../IonicIcons.jsx";
import {localizationService} from "../../localization/localizationService.js";
import MobileLocalePicker from "../mobile/MobileLocalePicker.jsx";
import LocalePickerContent from "../mobile/LocalePickerContent.jsx";
import useMobileLayout from "../mobile/useMobileLayout.js";
import "../mobile/mobile-locale.css";

// Native names are display data, shared by web and Expo; no translation request is needed.
const NATIVE_NAMES = {
    "uk-UA": "Українська", "ru-RU": "Русский", "pl-PL": "Polski", "de-DE": "Deutsch",
    "fr-FR": "Français", "es-ES": "Español", "it-IT": "Italiano", "pt-PT": "Português",
    "nl-NL": "Nederlands", "sv-SE": "Svenska", "no-NO": "Norsk", "da-DK": "Dansk",
    "fi-FI": "Suomi", "cs-CZ": "Čeština", "sk-SK": "Slovenčina", "hu-HU": "Magyar",
    "ro-RO": "Română", "bg-BG": "Български", "el-GR": "Ελληνικά", "tr-TR": "Türkçe",
    "zh-CN": "简体中文", "ja-JP": "日本語", "ko-KR": "한국어", "th-TH": "ไทย",
    "vi-VN": "Tiếng Việt", "id-ID": "Bahasa Indonesia", "ms-MY": "Bahasa Melayu",
    "he-IL": "עברית", "ar-SA": "العربية",
};
const nativeLanguageName = (locale, fallback) => NATIVE_NAMES[locale] || fallback;

const NO_SUGGESTIONS = Object.freeze([]);

function LocaleDialog({canCancel, onClose, onContinue, selected, children, title, confirmLabel}) {
    const panelRef = useRef(null);
    const [viewport, setViewport] = useState(null);
    useEffect(() => {
        const visual = window.visualViewport;
        const update = () => setViewport({top: visual?.offsetTop ?? 0, left: visual?.offsetLeft ?? 0,
            width: visual?.width ?? window.innerWidth, height: visual?.height ?? window.innerHeight});
        update();
        visual?.addEventListener("resize", update);
        visual?.addEventListener("scroll", update);
        window.addEventListener("resize", update);
        const previousFocus = document.activeElement;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        panelRef.current?.focus({preventScroll: true});
        return () => {
            visual?.removeEventListener("resize", update);
            visual?.removeEventListener("scroll", update);
            window.removeEventListener("resize", update);
            document.body.style.overflow = previousOverflow;
            if (previousFocus?.isConnected) previousFocus.focus({preventScroll: true});
        };
    }, []);
    const handleKeyDown = (event) => {
        if (event.key === "Escape") {
            event.stopPropagation();
            if (canCancel) onClose();
        }
        if (event.key !== "Tab") return;
        const controls = [...panelRef.current.querySelectorAll('button, input')].filter((el) => !el.disabled && el.getClientRects().length);
        const first = controls[0], last = controls[controls.length - 1];
        if (!first) {event.preventDefault(); return;}
        if (event.shiftKey && (document.activeElement === first || document.activeElement === panelRef.current)) {
            event.preventDefault(); last.focus();
        } else if (!event.shiftKey && (document.activeElement === last || document.activeElement === panelRef.current)) {
            event.preventDefault(); first.focus();
        }
    };
    return createPortal(<div className={`gl-locale-backdrop${canCancel ? " is-settings" : " is-onboarding"}`}
        style={viewport ? {top: viewport.top, left: viewport.left, width: viewport.width, height: viewport.height} : undefined}
        onClick={canCancel ? onClose : undefined}>
        <div className="gl-locale-layout">
            <div className="gl-locale-brand">GoodLang</div>
            <section id="choose-locale-modal" className="gl-locale-dialog" role="dialog" aria-modal="true"
                aria-labelledby="choose-locale-title" aria-describedby="choose-locale-description" tabIndex={-1}
                ref={panelRef} onKeyDown={handleKeyDown} onClick={(event) => event.stopPropagation()}>
                <header className="gl-locale-heading">
                    <h2 id="choose-locale-title">{title}</h2>
                    {canCancel && <button type="button" className="gl-locale-close" aria-label="Close language selection" onClick={onClose}><X size="control" /></button>}
                </header>
                {children}
                <footer className="gl-locale-footer">
                    <button type="button" className="gl-locale-continue" disabled={!selected} onClick={onContinue}>{confirmLabel}</button>
                </footer>
            </section>
        </div>
    </div>, document.body);
}

export default function ChooseLocaleModal({open, onClose, title = "What's your native language?",
    description = "You'll translate sentences from it into English.", confirmLabel = "Continue"}) {
    const isMobile = useMobileLayout();
    const getSavedLocale = () => localizationService.getLocale();
    const browserLocale = useMemo(() => localizationService.getBrowserLocale(), []);
    const [selected, setSelected] = useState(() => getSavedLocale() || browserLocale);
    const [initial, setInitial] = useState(getSavedLocale);
    const [query, setQuery] = useState("");
    const options = useMemo(() => localizationService.getAvailableLocales()
        .map((option) => ({...option, nativeName: nativeLanguageName(option.locale, option.name)}))
        .sort((a, b) => a.nativeName.localeCompare(b.nativeName, "en")), []);
    // Stable recommendations: changing the selection never moves the row being clicked.
    const suggested = useMemo(() => [...new Set([initial, browserLocale, "uk-UA", "pl-PL"].filter(Boolean))]
        .slice(0, 2).map((locale) => options.find((option) => option.locale === locale)).filter(Boolean), [initial, browserLocale, options]);
    const filteredOptions = useMemo(() => {
        const normalize = (value) => value.normalize("NFKD").replace(/\p{M}/gu, "").toLocaleLowerCase();
        const search = normalize(query.trim());
        return search ? options.filter((option) => [option.name, option.nativeName, option.locale].some((value) => normalize(value).includes(search)))
            : options.filter((option) => !suggested.some((item) => item.locale === option.locale));
    }, [options, query, suggested]);
    useLayoutEffect(() => {
        if (!open) return;
        const saved = getSavedLocale();
        setSelected(saved || browserLocale);
        setInitial(saved);
        setQuery("");
    }, [browserLocale, open]);
    if (!open) return null;
    const canCancel = Boolean(initial);
    const handleCancel = () => {
        if (!canCancel) return;
        setSelected(initial);
        onClose?.();
    };
    const handleContinue = () => {
        if (!selected) return;
        if (selected === initial) {onClose?.(); return;}
        localizationService.setLocale(selected);
        onClose?.();
        reloadApp();
    };
    const pickerProps = {description, options: filteredOptions, suggested: query.trim() ? NO_SUGGESTIONS : suggested, selected, query,
        onQueryChange: setQuery, onSelect: setSelected};
    if (isMobile && canCancel) return <MobileLocalePicker title={title} confirmLabel={confirmLabel} {...pickerProps} onClose={handleCancel} onContinue={handleContinue} />;
    return <LocaleDialog title={title} confirmLabel={confirmLabel} canCancel={canCancel} selected={selected} onClose={handleCancel} onContinue={handleContinue}>
        <LocalePickerContent {...pickerProps} />
    </LocaleDialog>;
}
