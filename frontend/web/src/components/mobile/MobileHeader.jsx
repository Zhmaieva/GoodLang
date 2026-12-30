import GetAppButton from "../AppDownloads.jsx";
import ioniconsLicense from "../../assets/ionicons/LICENSE.txt?raw";
import sourceSerifLicense from "../../assets/fonts/source-serif-4/LICENSE.txt?raw";
import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { BracketsCurly, CaretLeft, TextAa, PencilSimpleLine, UserCircle } from "../IonicIcons.jsx";
import MobileSheet from "./MobileSheet.jsx";
import MobileSettingsRow from "./MobileSettingsRow.jsx";
import ChooseLocaleModal from "../modals/ChooseLocaleModal.jsx";
import { localizationService } from "../../localization/localizationService.js";
import { mobileCopy as t } from "./mobileCopy.js";

export default function MobileHeader({ theme, account, hideNavigation }) {
    const { pathname, search, hash, state } = useLocation();
    const isProfile = pathname.startsWith("/profile");
    const isRulePage = pathname.startsWith("/rule/");
    const navigate = useNavigate();
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [localeOpen, setLocaleOpen] = useState(false);
    const [fontLicenseOpen, setFontLicenseOpen] = useState(false);
    const tabs = [
        { path: "/trainer", label: t("Практика", "Practice"), icon: PencilSimpleLine, active: !/^\/(analytics|rule|vocabulary|profile)/.test(pathname) },
        { path: "/analytics", label: t("Граматика", "Grammar"), icon: BracketsCurly, active: /^\/(analytics|rule)/.test(pathname) },
        { path: "/vocabulary", label: t("Словник", "Vocabulary"), icon: TextAa, active: pathname.startsWith("/vocabulary") },
    ];
    const title = isProfile ? t("Акаунт", "Account") : tabs.find((tab) => tab.active)?.label || "GoodLang";
    const name = account?.name || account?.email || "";
    const initial = name ? [...name][0].toLocaleUpperCase() : <UserCircle size="avatar" />;
    const localeName = localizationService.BASE_LOCALES.find((locale) => locale.locale === localizationService.getLocale())?.name;
    const returnTo = typeof state?.returnTo === "string" && state.returnTo.startsWith("/")
        && !state.returnTo.startsWith("//") && !state.returnTo.startsWith("/profile")
        ? state.returnTo : "/trainer";
    return <>
        {!isRulePage && <><header className={`gl-mobile-header${isProfile ? " gl-profile-header" : ""}`}>
            {isProfile && <button type="button" className="gl-profile-back" onClick={() => navigate(returnTo)}
                aria-label={t("Назад", "Back")}><CaretLeft size="navigation" /></button>}
            <h1 className="gl-mobile-page-title">{title}</h1>
            <button type="button" className="gl-mobile-logo" onClick={() => navigate("/trainer")} aria-label="Go to GoodLang practice">GoodLang</button>
            <a className="gl-header-about" href="/about/" title="About GoodLang"><img src="/froggo-favicon.png" width="32" height="32" alt="About GoodLang" /></a>
            <GetAppButton />
            <button type="button" className="gl-avatar" onClick={() => setSettingsOpen(true)} aria-label={t("Профіль і налаштування", "Profile and settings")}>{initial}</button>
        </header>
        <div className="gl-mobile-header-spacer" aria-hidden="true" /></>}
        {!hideNavigation && <nav className="gl-mobile-nav" aria-label={t("Основна навігація", "Main navigation")}>
            {tabs.map((tab) => {
                const NavIcon = tab.icon;
                return <button type="button" key={tab.path} onClick={() => navigate(tab.path)} aria-current={tab.active ? "page" : undefined}>
                    <NavIcon size="navigation" aria-hidden="true" /><span>{tab.label}</span>
                </button>;
            })}
        </nav>}
        <MobileSheet open={settingsOpen && !localeOpen && !fontLicenseOpen} title={<strong style={{fontWeight: 700}}>GoodLang</strong>} onClose={() => setSettingsOpen(false)}
            footer={<button className="gl-primary" onClick={() => setSettingsOpen(false)}>{t("Готово", "Done")}</button>}>
            <MobileSettingsRow label={t("Мова перекладу", "Translation language")} value={localeName} onClick={() => setLocaleOpen(true)} />
            <MobileSettingsRow label={t("Обліковий запис і підписка", "Account and subscription")} onClick={() => {
                setSettingsOpen(false); navigate("/profile", {state: {returnTo: `${pathname}${search}${hash}`}});
            }} />
            <MobileSettingsRow label="About GoodLang" href="/about/" />
            <MobileSettingsRow label="Open-source licenses" onClick={() => setFontLicenseOpen(true)} />
        </MobileSheet>
        <MobileSheet open={fontLicenseOpen} title="Open-source licenses" onClose={() => setFontLicenseOpen(false)}
            footer={<button className="gl-primary" onClick={() => setFontLicenseOpen(false)}>Back to settings</button>}>
            <h3>Source Serif 4</h3><p className="gl-font-license">{sourceSerifLicense}</p>
            <h3>Ionicons</h3><p className="gl-font-license">{ioniconsLicense}</p>
        </MobileSheet>
        <ChooseLocaleModal open={localeOpen} theme={theme} onClose={() => setLocaleOpen(false)} />
    </>;
}
