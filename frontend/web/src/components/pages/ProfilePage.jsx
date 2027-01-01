import {subscriptionLabel} from "../../../../resources/subscriptionPlans.mjs";
import SubscriptionPlans from "../subscription/SubscriptionPlans.jsx";
import IonicText from "../IonicText.jsx";
import {FONT_WEIGHTS} from "../../../../../shared/fontFamily.js";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
    CaretRight,
    CreditCard,
    EnvelopeSimple,
    GlobeHemisphereWest,
    LockKey,
    SignOut,
} from "../IonicIcons.jsx";
import { useNavigate } from "react-router-dom";
import SiteHeader from "../SiteHeader.jsx";
import AppShell from "../AppShell.jsx";
import { Button } from "../Buttons.jsx";
import ChooseLocaleModal from "../modals/ChooseLocaleModal.jsx";
import ModalShell from "../modals/ModalShell.jsx";
import LimitModal from "../subscription/LimitModal.jsx";
import AccountStatusModal from "../subscription/AccountStatusModal.jsx";
import LoginModal from "../subscription/LoginModal.jsx";
import FrontendLogsModal from "../modals/FrontendLogsModal.jsx";
import "../mobile/mobile-profile.css";
import "./profile.css";
import "./profile-dialogs.css";
import MobileSheet from "../mobile/MobileSheet.jsx";
import useMobileLayout from "../mobile/useMobileLayout.js";
import { mobileCopy as t } from "../mobile/mobileCopy.js";
import { callAccountInfoApi, callManageSubscriptionApi } from "../../services/api.js";
import { localizationService } from "../../localization/localizationService.js";
import {
    PRIVACY_POLICY_SECTIONS,
    TERMS_OF_SERVICE_SECTIONS,
} from "../../legal/legalDocuments.js";
import {
    APP_ACCENT_COLOR,
    APP_ACCENT_SOFT_COLOR,
    APP_BACKGROUND_COLOR,
    APP_BORDER_COLOR,
    APP_DARK_COLOR,
    APP_MUTED_TEXT_COLOR,
    APP_SURFACE_COLOR,
    APP_TEXT_COLOR,
} from "../../theme.js";

const LOCALE_TO_LANGUAGE = {
    "uk-UA": "Ukrainian",
    "ru-RU": "Russian",
    "pl-PL": "Polish",
    "de-DE": "German",
    "fr-FR": "French",
    "es-ES": "Spanish",
    "it-IT": "Italian",
    "pt-PT": "Portuguese",
    "nl-NL": "Dutch",
    "sv-SE": "Swedish",
    "no-NO": "Norwegian",
    "da-DK": "Danish",
    "fi-FI": "Finnish",
    "cs-CZ": "Czech",
    "sk-SK": "Slovak",
    "hu-HU": "Hungarian",
    "ro-RO": "Romanian",
    "bg-BG": "Bulgarian",
    "el-GR": "Greek",
    "tr-TR": "Turkish",
    "zh-CN": "Chinese",
    "ja-JP": "Japanese",
    "ko-KR": "Korean",
    "th-TH": "Thai",
    "vi-VN": "Vietnamese",
    "id-ID": "Bahasa Indonesia",
    "ms-MY": "Bahasa Melayu",
    "he-IL": "Hebrew",
    "ar-SA": "Arabic",
};



function readCachedAccountInfo() {
    try {
        return JSON.parse(localStorage.getItem("account_info") || "null");
    } catch {
        return null;
    }
}

function getLanguagePairLabel() {
    const locale = localizationService.isLocaleDefined()
        ? localizationService.getLocale()
        : "uk-UA";

    return `${LOCALE_TO_LANGUAGE[locale] || "Ukrainian"} → English`;
}

function getPlanLabel(account) {
    if (["active", "paid", "attention"].includes(account?.status) || account?.isPaid) {
        return subscriptionLabel(account);
    }

    return "Free plan";
}

function ProfileDialog({ mobile, subtitle, children, ...props }) {
    if (!mobile) return <ModalShell {...props} subtitle={subtitle}>{children}</ModalShell>;
    return <MobileSheet {...props} className="gl-profile-sheet">
        {subtitle && <p className="gl-sheet-description">{subtitle}</p>}
        {children}
    </MobileSheet>;
}

export default function ProfilePage({ theme }) {
    const navigate = useNavigate();
    useEffect(() => {
        document.body.classList.add("goodlang-profile-dialogs");
        return () => document.body.classList.remove("goodlang-profile-dialogs");
    }, []);
    const [account, setAccount] = useState(() => readCachedAccountInfo());
    const [limitVisible, setLimitVisible] = useState(false);
    const [accountStatusVisible, setAccountStatusVisible] = useState(false);
    const [billingVisible, setBillingVisible] = useState(false);
    const [billingLoading, setBillingLoading] = useState(false);
    const [billingError, setBillingError] = useState("");
    const [languageVisible, setLanguageVisible] = useState(false);
    const [legalVisible, setLegalVisible] = useState(false);
    const [emailChangeVisible, setEmailChangeVisible] = useState(false);
    const [frontendLogsVisible, setFrontendLogsVisible] = useState(false);
    const profileTitlePressCountRef = useRef(0);
    const [legalView, setLegalView] = useState("menu");
    const isMobile = useMobileLayout();

    useEffect(() => {
        callAccountInfoApi()
            .then(setAccount)
            .catch(() => setAccount(readCachedAccountInfo()));
    }, []);

    const colors = useMemo(
        () => ({
            bg: theme?.bg ?? APP_BACKGROUND_COLOR,
            surface: theme?.surface ?? APP_SURFACE_COLOR,
            border: theme?.border ?? APP_BORDER_COLOR,
            text: theme?.text ?? APP_TEXT_COLOR,
            muted: theme?.muted ?? APP_MUTED_TEXT_COLOR,
            accent: theme?.accent ?? APP_ACCENT_COLOR,
            accentSoft: theme?.accentSoft ?? APP_ACCENT_SOFT_COLOR,
            dark: theme?.dark ?? APP_DARK_COLOR,
        }),
        [theme]
    );

    const email = account?.email || "";
    const isSignedIn = Boolean(email);
    const languagePair = getLanguagePairLabel();
    const planLabel = getPlanLabel(account);
    const billingStatus = account?.status === "active" || account?.isPaid
        ? "paid"
        : account?.status;
    const planTitle = billingStatus === "free" ? "Upgrade plan" : "Current plan";

    const handlePlanOverview = () => {
        if (!billingStatus) return;

        if (billingStatus === "free") {
            setLimitVisible(true);
            return;
        }

        setAccountStatusVisible(true);
    };

    const handleBilling = () => {
        if (!billingStatus || billingLoading) return;

        if (billingStatus === "free") {
            setLimitVisible(true);
            return;
        }

        setBillingError("");
        setBillingVisible(true);
    };

    const handleLogout = () => {
        try {
            localStorage.removeItem("token");
            localStorage.removeItem("account_info");
            localStorage.removeItem("account_info_prev");
            localStorage.removeItem("purchase");
            localStorage.removeItem("paymentIntentType");
        } catch {
            // Logout should still navigate even if local storage is unavailable.
        }

        navigate("/");
    };

    const openBillingPortal = async () => {
        if (billingLoading) return;

        setBillingLoading(true);
        setBillingError("");
        try {
            const { url } = await callManageSubscriptionApi();
            if (url) {
                window.location.assign(url);
                return;
            }
            setBillingError("We couldn't open billing for this account. Please contact us at goodlang.app@gmail.com.");
        } catch (error) {
            console.error("Failed to open billing portal", error);
            setBillingError("We couldn't open billing for this account. Please contact us at goodlang.app@gmail.com.");
        } finally {
            setBillingLoading(false);
        }
    };

    const openLegalMenu = () => {
        setLegalView("menu");
        setLegalVisible(true);
    };

    const closeLegalModal = () => {
        setLegalVisible(false);
        setLegalView("menu");
    };

    const closeBillingModal = () => {
        setBillingVisible(false);
        setBillingError("");
    };

    const handleProfileTitlePress = () => {
        profileTitlePressCountRef.current += 1;
        if (profileTitlePressCountRef.current < 10) return;

        profileTitlePressCountRef.current = 0;
        setFrontendLogsVisible(true);
    };

    const pageStyle = {
        "--profile-bg": colors.bg,
        "--profile-surface": colors.surface,
        "--profile-border": colors.border,
        "--profile-text": colors.text,
        "--profile-muted": colors.muted,
        "--profile-accent": colors.accent,
        "--profile-accent-soft": colors.accentSoft,
    };

    const legalOptions = [
        {
            value: "privacy",
            label: "Privacy Policy",
            },
        {
            value: "terms",
            label: "Terms of Service",
            },
        {
            value: "deletion",
            label: "User data deletion",
            },
        {
            value: "contact",
            label: "Contact: goodlang.app@gmail.com",
            },
    ];

    const legalGridStyle = {
        display: "grid",
        gap: 12,
    };

    const billingGridStyle = {
        display: "grid",
        gap: 12,
    };

    const billingPrimaryButtonStyle = {
        justifyContent: "center",
        background: colors.dark,
        color: "#fff",
        borderColor: colors.dark,
        boxShadow: "none",
    };

    const billingErrorStyle = {
        margin: 0,
        color: colors.muted,
        fontSize: "0.86rem",
        fontWeight: FONT_WEIGHTS.regular,
        lineHeight: 1.4,
        textAlign: "center",
    };

    const legalContentStyle = {
        padding: 0,
        color: colors.muted,
        fontSize: "0.95rem",
        lineHeight: 1.55,
        fontWeight: FONT_WEIGHTS.regular,
        maxHeight: isMobile ? undefined : "46vh",
        fontFamily: 'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        overflowY: isMobile ? undefined : "auto",
    };

    const legalParagraphStyle = {
        margin: "0 0 12px",
    };

    const legalHeadingStyle = {
        margin: "22px 0 8px",
        color: colors.text,
        fontSize: "1.05rem",
        lineHeight: 1.3,
        fontWeight: FONT_WEIGHTS.bold,
    };

    const backButtonStyle = {
        marginTop: 14,
        boxShadow: "none",
    };

    const renderLegalSections = (sections) => (
        <div style={legalContentStyle}>
            {sections.map((section, sectionIndex) => (
                <section key={section.title}>
                    <h3
                        style={{
                            ...legalHeadingStyle,
                            marginTop: sectionIndex === 0 ? 0 : legalHeadingStyle.margin,
                        }}
                    >
                        {section.title}
                    </h3>
                    {section.paragraphs.map((paragraph, paragraphIndex) => (
                        <p
                            key={`${section.title}-${paragraphIndex}`}
                            style={paragraphIndex === section.paragraphs.length - 1
                                ? { ...legalParagraphStyle, marginBottom: 0 }
                                : legalParagraphStyle}
                        >
                            {paragraph}
                        </p>
                    ))}
                </section>
            ))}
        </div>
    );

    const renderLegalDocument = () => {
        if (legalView === "privacy") {
            return (
                <>
                    {renderLegalSections(PRIVACY_POLICY_SECTIONS)}
                    <Button
                        variant="primary"
                        compact
                        fullWidth
                        theme={theme}
                        style={backButtonStyle}
                        onClick={() => setLegalView("menu")}
                    >
                        {isMobile ? t("До списку", "Back to list") : "Back"}
                    </Button>
                </>
            );
        }

        if (legalView === "terms") {
            return (
                <>
                    {renderLegalSections(TERMS_OF_SERVICE_SECTIONS)}
                    <Button
                        variant="primary"
                        compact
                        fullWidth
                        theme={theme}
                        style={backButtonStyle}
                        onClick={() => setLegalView("menu")}
                    >
                        {isMobile ? t("До списку", "Back to list") : "Back"}
                    </Button>
                </>
            );
        }

        if (legalView === "deletion") {
            return (
                <>
                    <div style={legalContentStyle}>
                        <p style={legalParagraphStyle}>
                            For registered users, GoodLang retains only the server data needed to
                            operate the account and service. This may include the account email,
                            service usage history, practice scores, completion time, grammar rule
                            codes, and analytical or technical metadata. We do not store the full
                            text of your answers.
                        </p>
                        <p style={legalParagraphStyle}>
                            To request deletion of your server data, email
                            {" "}<a href="mailto:goodlang.app@gmail.com">goodlang.app@gmail.com</a>
                            {" "}and provide the email address associated with your GoodLang account.
                        </p>
                        <p style={{ margin: 0 }}>
                            Data belonging to non-registered users is not retained on the GoodLang server.
                        </p>
                    </div>
                    <Button
                        variant="primary"
                        compact
                        fullWidth
                        theme={theme}
                        style={backButtonStyle}
                        onClick={() => setLegalView("menu")}
                    >
                        {isMobile ? t("До списку", "Back to list") : "Back"}
                    </Button>
                </>
            );
        }

        return <div className="profile-legal-options">
            {legalOptions.map((option) => <button type="button" className="profile-legal-option" key={option.value}
                onClick={() => {
                    if (option.value === "contact") window.location.href = "mailto:goodlang.app@gmail.com";
                    else setLegalView(option.value);
                }}><span>{option.label}</span><CaretRight size="inline" /></button>)}
        </div>;
    };

    const renderRow = ({key, icon, title, subtitle, value, action = false, onClick}) => (
        <button type="button" className={`profile-row${action ? " has-sign-in" : ""}`} data-profile-row={key} onClick={onClick}>
            <span className="profile-row-icon">{icon}</span>
            <span className="profile-row-copy">
                <span className="profile-row-title">{title}</span>
                {subtitle && <span className="profile-row-description">{subtitle}</span>}
            </span>
            {value && <span className={`profile-row-value${action ? " is-action" : ""}`}>{value}</span>}
            {!action && <CaretRight size="inline" className="profile-row-chevron" />}
        </button>
    );

    return (
        <AppShell theme={theme} noPadding><div className="profile-layout" style={pageStyle}>
            <SiteHeader theme={theme} />
            <main className="profile-page">
                <section className="profile-card" aria-label="User profile">
                    <header className="profile-hero">
                        <div className="profile-identity">
                            <h1 onClick={handleProfileTitlePress}>My profile</h1>
                            <p>{email || "Not signed in"}</p>
                        </div>
                        {isSignedIn && <button type="button" className="profile-logout" onClick={handleLogout}>
                            <SignOut size="control" />Log out
                        </button>}
                    </header>
                    <section className="profile-settings" aria-label="Account settings">
                        {renderRow({key: "language", icon: <GlobeHemisphereWest size="navigation" />, title: "Language",
                            subtitle: "Choose your practice language pair", value: <IonicText>{languagePair}</IonicText>,
                            onClick: () => setLanguageVisible(true)})}
                        {renderRow({key: "plan", icon: <CreditCard size="navigation" />, title: planTitle,
                            subtitle: "Manage subscription & billing", value: planLabel, onClick: handlePlanOverview})}
                        {renderRow({key: "email", icon: <EnvelopeSimple size="navigation" />, title: "Email",
                            subtitle: isSignedIn ? "Change the email you use for sign-in" : "Sign in to sync your account",
                            value: email || "Sign in", action: !isSignedIn, onClick: () => setEmailChangeVisible(true)})}
                        {renderRow({key: "legal", icon: <LockKey size="navigation" />, title: "Legal",
                            subtitle: "Privacy, terms, and user data deletion", onClick: openLegalMenu})}
                    </section>
                </section>
            </main>
            <ChooseLocaleModal
                open={languageVisible}
                title="Language"
                description="Choose the language you'll translate from into English."
                confirmLabel="Save changes"
                theme={theme}
                onClose={() => setLanguageVisible(false)}
            />
            <LoginModal
                forceLogin
                theme={theme}
                account={account}
                open={emailChangeVisible}
                emailChange={isSignedIn}
                onAccountChange={setAccount}
                onClose={() => setEmailChangeVisible(false)}
            />
            <LimitModal
                title={planTitle}
                accountInfo={account}
                isLimitReached={false}
                theme={theme}
                open={limitVisible}
                onClose={() => setLimitVisible(false)}
            />
            {account && (
                <AccountStatusModal
                    title={planTitle}
                    accountInfo={account}
                    theme={theme}
                    open={accountStatusVisible}
                    onClose={() => setAccountStatusVisible(false)}
                    status={billingStatus}
                />
            )}
            <ProfileDialog mobile={isMobile}
                open={billingVisible}
                id="profile-billing-modal"
                theme={theme}
                title={isMobile ? t("Підписка", "Subscription") : "Billing"}
                subtitle={isMobile ? t("План, поновлення та спосіб оплати.", "Your plan, renewal and payment method.") : "Manage your plan, renewal, and payment method."}
                onClose={closeBillingModal}
                maxWidth={520}
                titleStyle={{ fontSize: "1.75rem" }}
                contentStyle={billingGridStyle}
            >
                <SubscriptionPlans heading="Available plans" />
                <Button
                    variant="offset"
                    compact
                    fullWidth
                    theme={theme}
                    shadowColor={theme.accent}
                    shadowOffset={0}
                    style={billingPrimaryButtonStyle}
                    disabled={billingLoading}
                    onClick={account?.canManageSubscription === false ? () => window.location.assign('mailto:goodlang.app@gmail.com?subject=GoodLang%20billing') : openBillingPortal}
                >
                    {billingLoading ? "Opening..." : account?.canManageSubscription === false ? "Contact support" : "Manage subscription"}
                </Button>
                {billingError && <p style={billingErrorStyle}>{billingError}</p>}
            </ProfileDialog>
            <ProfileDialog mobile={isMobile}
                open={legalVisible}
                id="profile-legal-modal"
                theme={theme}
                title={isMobile && legalView === "menu" ? t("Конфіденційність та умови", "Privacy & terms")
                    : legalView === "menu" ? "Legal" : legalView === "privacy" ? "Privacy Policy"
                        : legalView === "deletion" ? "User data deletion" : "Terms of Service"}
                subtitle={legalView === "menu"
                    ? isMobile ? null : "Privacy Policy, Terms of Service, user data deletion, and contact information."
                    : null}
                onClose={closeLegalModal}
                maxWidth={560}
                titleStyle={{ fontSize: "1.75rem" }}
                contentStyle={legalGridStyle}
            >
                {renderLegalDocument()}
            </ProfileDialog>
            <FrontendLogsModal
                open={frontendLogsVisible}
                theme={theme}
                onClose={() => setFrontendLogsVisible(false)}
            />
        </div></AppShell>
    );
}
