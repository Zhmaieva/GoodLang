import "./site-design.css";
import GetAppButton from "./AppDownloads.jsx";
import {FONT_WEIGHTS} from "../../../../shared/fontFamily.js";
import React, { useEffect, useLayoutEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Button } from "./Buttons.jsx";
import LocaleButton from "./LocaleButton.jsx";
import LevelSwitch from "./training/LevelSwitch.jsx";
import ModalShell from "./modals/ModalShell.jsx";
import { callAccountInfoApi } from "../services/api.js";
import { marathonService } from "../services/marathonService.js";
import { getSavedTrainingLevel, saveTrainingLevel } from "../services/trainingDirector.js";
import { off, on } from "../services/events.js";
import { TRAINER_ANIMATION_PENDING_KEY } from "../animations/shakespeareAnimation.js";
import MobileHeader from "./mobile/MobileHeader.jsx";
import {
    APP_BORDER_COLOR,
    APP_DARK_COLOR,
    APP_SURFACE_COLOR,
    APP_TEXT_COLOR,
} from "../theme.js";

function readCachedAccountInfo() {
    try {
        return JSON.parse(localStorage.getItem("account_info") || "null");
    } catch {
        return null;
    }
}

export default function SiteHeader({
    theme,
    loading = false,
    level: controlledLevel,
    onLevelChange,
    showPracticeButton = false,
}) {
    const navigate = useNavigate();
    const location = useLocation();
    const [internalLevel, setInternalLevel] = useState(getSavedTrainingLevel() || "managed");
    const [isMobile, setIsMobile] = useState(
        typeof window !== "undefined" ? window.innerWidth < 915 : false
    );
    const [isInMarathonView, setIsInMarathonView] = useState(false);
    const [settingsVisible, setSettingsVisible] = useState(false);
    const [account, setAccount] = useState(() => readCachedAccountInfo());
    const [accountLoaded, setAccountLoaded] = useState(() => Boolean(readCachedAccountInfo()));

    useEffect(() => {
        const onResize = () => setIsMobile(window.innerWidth < 915);

        const checkMarathonView = async () => {
            const result = await marathonService.isMarathonView(true);
            setIsInMarathonView(result);
        };

        onResize();
        checkMarathonView().then();

        window.addEventListener("resize", onResize);
        window.addEventListener("onMarathonUpdate", checkMarathonView);

        return () => {
            window.removeEventListener("resize", onResize);
            window.removeEventListener("onMarathonUpdate", checkMarathonView);
        };
    }, []);

    useLayoutEffect(() => {
        const root = document.documentElement;
        if (!isMobile) {
            root.classList.remove("goodlang-mobile-keyboard-open");
            return undefined;
        }

        // The native wrapper receives reliable keyboard lifecycle events from
        // iOS/Android. Its WebView does not consistently expose keyboard size
        // through visualViewport, so do not overwrite the native signal here.
        if (window.__GOODLANG_NATIVE__?.isNativeApp === true) {
            return undefined;
        }

        const viewport = window.visualViewport;
        let fullViewportHeight = Math.max(
            window.innerHeight,
            viewport?.height ?? 0,
        );

        let focusFrame;
        const isTextInputFocused = (activeElement) => {
            return activeElement instanceof HTMLElement
                && activeElement.matches("input:not(:disabled):not([readonly]), textarea:not(:disabled):not([readonly]), select:not(:disabled), [contenteditable='true']");
        };

        const updateKeyboardState = (event) => {
            const viewportHeight = viewport?.height ?? window.innerHeight;
            const inputFocused = isTextInputFocused(event?.type === "focusout" ? event.relatedTarget : document.activeElement);

            if (!inputFocused) {
                fullViewportHeight = Math.max(fullViewportHeight, window.innerHeight, viewportHeight);
            }

            root.classList.toggle(
                "goodlang-mobile-keyboard-open",
                inputFocused && fullViewportHeight - viewportHeight > 120,
            );
        };

        const onFocusChange = (event) => {
            updateKeyboardState(event);
            cancelAnimationFrame(focusFrame);
            focusFrame = requestAnimationFrame(updateKeyboardState);
        };
        const resetViewportBaseline = () => {
            root.classList.remove("goodlang-mobile-keyboard-open");
            fullViewportHeight = Math.max(window.innerHeight, viewport?.height ?? 0);
            window.requestAnimationFrame(updateKeyboardState);
        };

        updateKeyboardState();
        viewport?.addEventListener("resize", updateKeyboardState, {passive: true});
        document.addEventListener("focusin", onFocusChange, {passive: true});
        document.addEventListener("focusout", onFocusChange, {passive: true});
        window.addEventListener("orientationchange", resetViewportBaseline);

        return () => {
            cancelAnimationFrame(focusFrame);
            viewport?.removeEventListener("resize", updateKeyboardState);
            document.removeEventListener("focusin", onFocusChange);
            document.removeEventListener("focusout", onFocusChange);
            window.removeEventListener("orientationchange", resetViewportBaseline);
            root.classList.remove("goodlang-mobile-keyboard-open");
        };
    }, [isMobile]);

    useEffect(() => {
        if (controlledLevel) return;

        const saved = getSavedTrainingLevel();
        if (saved) setInternalLevel(saved);
    }, [controlledLevel]);

    const loadAccountInfo = async () => {
        try {
            const data = await callAccountInfoApi();
            setAccount(data);
        } catch (error) {
            console.error("Failed to load account info", error);
            setAccount(null);
        } finally {
            setAccountLoaded(true);
        }
    };

    useEffect(() => {
        loadAccountInfo().then();

        on("refreshAccount", loadAccountInfo);
        return () => off("refreshAccount", loadAccountInfo);
    }, []);

    const handleAnalyticsClick = async () => {
        navigate("/analytics");
    };

    const handleLogoClick = () => {
        try {
            // Clear animation requests left by an older bundle/session. Logo
            // navigation must never trigger the trainer's wrong-answer bus.
            sessionStorage.removeItem(TRAINER_ANIMATION_PENDING_KEY);
        } catch {
            // Navigation still works when session storage is unavailable.
        }

        navigate("/trainer");
    };

    const handlePracticeClick = () => {
        navigate("/trainer");
    };

    const handleVocabularyClick = () => {
        navigate("/vocabulary");
    };

    const handleLevelChange = (nextLevel) => {
        if (onLevelChange) {
            onLevelChange(nextLevel);
            return;
        }

        saveTrainingLevel(nextLevel);
        setInternalLevel(nextLevel);
    };

    const level = controlledLevel ?? internalLevel;
    const pathname = location.pathname;
    const isProfilePage = pathname.startsWith("/profile");
    const border = theme?.border ?? APP_BORDER_COLOR;
    const surface = theme?.surface ?? APP_SURFACE_COLOR;
    const text = theme?.text ?? APP_TEXT_COLOR;
    const dark = theme?.dark ?? APP_DARK_COLOR;
    const isNativeApp = typeof window !== "undefined"
        && window.__GOODLANG_NATIVE__?.isNativeApp === true;

    const headerStyle = {
        width: "100%",
        height: isMobile
            ? (isNativeApp
                ? "calc(76px + var(--native-safe-top, 0px))"
                : 76)
            : undefined,
        minHeight: isNativeApp
            ? "calc(76px + var(--native-safe-top, 0px))"
            : "var(--gl-site-header-height, 76px)",
        position: isMobile ? "fixed" : "relative",
        top: isMobile ? 0 : undefined,
        left: isMobile ? 0 : undefined,
        right: isMobile ? 0 : undefined,
        zIndex: isMobile ? 1001 : undefined,
        background: surface,
        borderBottom: `1px solid ${border}`,
        boxShadow: "var(--gl-site-header-shadow)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: isNativeApp
            ? (isMobile
                ? "var(--native-safe-top, 0px) 14px 0"
                : "var(--native-safe-top, 0px) 28px 0")
            : (isMobile ? "0 14px" : "0 28px"),
        boxSizing: "border-box",
        flexShrink: 0,
        overflow: isMobile ? "hidden" : undefined,
        overscrollBehavior: isMobile ? "none" : undefined,
    };

    const mobileHeaderSpacerStyle = {
        display: isMobile ? "block" : "none",
        width: "100%",
        height: isNativeApp
            ? "calc(76px + var(--native-safe-top, 0px))"
            : 76,
        flex: isNativeApp
            ? "0 0 calc(76px + var(--native-safe-top, 0px))"
            : "0 0 76px",
    };

    const innerStyle = {
        width: "100%",
        maxWidth: "var(--gl-site-header-width, 1180px)",
        position: "relative",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: isMobile ? 14 : 24,
        flexWrap: "nowrap",
        whiteSpace: "nowrap",
        overflowX: isMobile ? "hidden" : "auto",
        overflowY: "hidden",
        paddingBottom: 0,
        paddingRight: 0,
        boxSizing: "border-box",
        fontFamily: "var(--font-family-base)",
        fontWeight: FONT_WEIGHTS.regular,
    };

    const headerGroupStyle = {
        display: "flex",
        alignItems: "center",
        gap: isMobile ? 10 : 14,
        flexWrap: "nowrap",
        flex: "0 0 auto",
        minWidth: "max-content",
    };

    const centerGroupStyle = {
        ...headerGroupStyle,
        position: isMobile ? "static" : "absolute",
        left: isMobile ? "auto" : "50%",
        transform: isMobile ? "none" : "translateX(-50%)",
        justifyContent: "center",
        gap: isMobile ? 18 : 36,
    };

    const rightGroupStyle = {
        ...headerGroupStyle,
        flex: "0 0 auto",
        marginLeft: "auto",
        gap: isMobile ? 8 : 12,
    };

    const logoButtonStyle = {
        appearance: "none",
        border: "none",
        background: "transparent",
        display: "inline-flex",
        alignItems: "center",
        gap: 8,
        padding: 0,
        margin: 0,
        color: text,
        cursor: "pointer",
        flex: "0 0 auto",
    };

    const logoWordmarkStyle = {
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        flex: "0 0 auto",
        color: theme?.text ?? APP_TEXT_COLOR,
        fontFamily: "var(--gl-site-logo-font)",
        fontWeight: FONT_WEIGHTS.bold,
        fontSize: "var(--gl-site-logo-size)",
        lineHeight: 1,
        letterSpacing: "var(--gl-site-logo-spacing)",
        whiteSpace: "nowrap",
    };

    const settingsContentStyle = {
        display: "grid",
        gap: 14,
    };

    const mobileNavStyle = {
        position: "fixed",
        left: 0,
        right: 0,
        bottom: isNativeApp
            ? "calc(-1 * var(--mobile-nav-safe-bottom, var(--native-safe-bottom, 0px)))"
            : 0,
        zIndex: 1000,
        display: "flex",
        justifyContent: "center",
        background: surface,
        borderTop: `1px solid ${border}`,
        boxShadow: "0 -8px 28px rgba(28, 28, 26, 0.08)",
        // Extend one safe-area height below the CSS viewport while adding the
        // same amount back as padding. Buttons stay put and the white surface
        // continues behind the home indicator/system navigation area.
        padding: isNativeApp
            ? "8px 12px calc(8px + var(--mobile-nav-safe-bottom, var(--native-safe-bottom, 0px)) + var(--mobile-nav-safe-bottom, var(--native-safe-bottom, 0px)))"
            : "8px 12px calc(8px + var(--mobile-nav-safe-bottom, env(safe-area-inset-bottom)))",
    };

    const mobileNavInnerStyle = {
        width: "100%",
        maxWidth: 520,
        display: "grid",
        gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
        alignItems: "center",
        gap: 12,
    };

    const mobileNavButtonStyle = {
        width: "100%",
        minWidth: 0,
    };

    if (isMobile) {
        return <MobileHeader theme={theme} level={level} loading={loading}
            onLevelChange={handleLevelChange} account={account} hideNavigation={isInMarathonView} />;
    }

    return (
        <>
            <header style={headerStyle}>
                <div style={innerStyle}>
                    <div style={headerGroupStyle}>
                        <button
                            type="button"
                            style={logoButtonStyle}
                            aria-label="Go to GoodLang home page"
                            onClick={handleLogoClick}
                        >
                            <span style={logoWordmarkStyle}>GoodLang</span>
                        </button>
                        <a className="gl-header-about" href="/about/" title="About GoodLang"><img src="/froggo-favicon.png" width="32" height="32" alt="About GoodLang" /></a>

                    </div>

                    {!isMobile && !isInMarathonView && (
                        <nav className="gl-site-header-nav" style={centerGroupStyle} aria-label="Main navigation">
                            <Button
                                variant="header"
                                compact
                                active={pathname === "/" || pathname.startsWith("/trainer") || pathname.startsWith("/try/")}
                                isMobile={isMobile}
                                theme={theme}
                                onClick={handlePracticeClick}
                            >
                                Practice
                            </Button>

                            <Button
                                variant="header"
                                compact
                                active={pathname.startsWith("/analytics") || pathname.startsWith("/rule")}
                                isMobile={isMobile}
                                theme={theme}
                                onClick={handleAnalyticsClick}
                            >
                                Grammar
                            </Button>

                            <Button
                                variant="header"
                                compact
                                active={pathname.startsWith("/vocabulary")}
                                isMobile={isMobile}
                                theme={theme}
                                onClick={handleVocabularyClick}
                            >
                                Vocabulary
                            </Button>
                        </nav>
                    )}

                    <div className="gl-site-header-actions" style={rightGroupStyle}>
                        {!isNativeApp && <GetAppButton />}
                        {accountLoaded && (
                            <Button
                                variant="secondary"
                                compact
                                isMobile={isMobile}
                                theme={theme}
                                shadowOffset={0}
                                style={{
                                    minWidth: isMobile ? 82 : 96,
                                    backgroundColor: dark,
                                    fontWeight: FONT_WEIGHTS.bold,
                                    color: "#fff",
                                    borderColor: dark,
                                }}
                                onClick={() => navigate("/profile")}
                                aria-current={isProfilePage ? "page" : undefined}
                            >
                                PROFILE
                            </Button>
                        )}
                    </div>
                </div>
            </header>

            <div aria-hidden="true" style={mobileHeaderSpacerStyle} />

            {isMobile && !isInMarathonView && (
                <>
                    <style>{`
                        @media (max-width: 914px) {
                            :root {
                                --mobile-nav-clearance: calc(64px + var(--mobile-nav-safe-bottom, env(safe-area-inset-bottom)));
                            }
                        }
                    `}</style>
                    <nav style={mobileNavStyle} aria-label="Main navigation">
                        <div style={mobileNavInnerStyle}>
                            <Button
                                variant="header"
                                compact
                                active={pathname === "/" || pathname.startsWith("/trainer") || pathname.startsWith("/try/")}
                                isMobile
                                theme={theme}
                                style={mobileNavButtonStyle}
                                onClick={handlePracticeClick}
                                aria-current={pathname === "/" || pathname.startsWith("/trainer") ? "page" : undefined}
                            >
                                Practice
                            </Button>

                            <Button
                                variant="header"
                                compact
                                active={pathname.startsWith("/analytics") || pathname.startsWith("/rule")}
                                isMobile
                                theme={theme}
                                style={mobileNavButtonStyle}
                                onClick={handleAnalyticsClick}
                                aria-current={pathname.startsWith("/analytics") || pathname.startsWith("/rule") ? "page" : undefined}
                            >
                                Grammar
                            </Button>

                            <Button
                                variant="header"
                                compact
                                active={pathname.startsWith("/vocabulary")}
                                isMobile
                                theme={theme}
                                style={mobileNavButtonStyle}
                                onClick={handleVocabularyClick}
                                aria-current={pathname.startsWith("/vocabulary") ? "page" : undefined}
                            >
                                Vocabulary
                            </Button>
                        </div>
                    </nav>
                </>
            )}

            <ModalShell
                open={settingsVisible}
                id="site-settings-modal"
                theme={theme}
                title="Settings"
                subtitle="Update your translation direction and training level."
                onClose={() => setSettingsVisible(false)}
                maxWidth={520}
                contentStyle={settingsContentStyle}
            >
                <LocaleButton
                    compact
                    fullWidth
                    isMobile={isMobile}
                    theme={theme}
                    variant="secondary"
                    style={{ width: "100%" }}
                />

                <LevelSwitch
                    compact
                    fullWidth
                    level={level}
                    loading={loading}
                    onLevelChange={handleLevelChange}
                    theme={theme}
                    variant="secondary"
                />
            </ModalShell>

        </>
    );
}
