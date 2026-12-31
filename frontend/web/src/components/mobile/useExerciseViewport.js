import { useLayoutEffect } from "react";

// Native navigation stays at the bottom of the full screen, behind the keyboard.
// Only practice content uses the visible WebView frame after native keyboard
// avoidance; never subtract the keyboard height again in JavaScript.
export default function useExerciseViewport(enabled) {
    useLayoutEffect(() => {
        if (!enabled) return;
        const root = document.documentElement;
        const viewport = window.visualViewport;
        const native = window.__GOODLANG_NATIVE__?.isNativeApp === true;
        const sendMode = (active) => window.ReactNativeWebView?.postMessage(JSON.stringify({
            type: "goodlang:practice-screen", active,
        }));
        let focusFrame;
        let fullViewportHeight = Math.max(window.innerHeight, viewport?.height ?? 0);
        let viewportWidth = window.innerWidth;
        const previousScrollRestoration = window.history.scrollRestoration;
        window.history.scrollRestoration = "manual";
        const update = (event) => {
            // focusout fires before activeElement has necessarily changed.
            const active = event?.type === "focusout" ? event.relatedTarget : document.activeElement;
            const answerFocused = active?.matches?.("[data-goodlang-answer]:not(:disabled):not([readonly])") === true;
            const height = viewport?.height ?? window.innerHeight;
            if (viewportWidth !== window.innerWidth) {
                viewportWidth = window.innerWidth;
                fullViewportHeight = Math.max(window.innerHeight, height);
            } else if (!answerFocused) {
                fullViewportHeight = Math.max(fullViewportHeight, window.innerHeight, height);
            }
            // Focus can outlive the iOS keyboard. Compact the screen only when
            // the visible viewport actually shrinks; browser toolbar movement
            // and pinch zoom must not hide navigation or resize the field.
            const keyboardOpen = answerFocused && fullViewportHeight - height > 120 && (viewport?.scale ?? 1) < 1.05;
            root.classList.toggle("goodlang-answer-focused", answerFocused && (native || keyboardOpen));
            if (!native) {
                root.style.setProperty("--exercise-viewport-height", `${height}px`);
                root.style.setProperty("--exercise-viewport-top", `${keyboardOpen ? viewport?.offsetTop ?? 0 : 0}px`);
            }
        };
        const onFocusChange = (event) => {
            update(event);
            cancelAnimationFrame(focusFrame);
            focusFrame = requestAnimationFrame(update);
        };
        const onViewportChange = () => {
            cancelAnimationFrame(focusFrame);
            focusFrame = requestAnimationFrame(update);
        };
        // Clear the previous page's scroll before locking the body, once and
        // before paint. A second scroll on the next frame makes Safari flash.
        window.scrollTo(0, 0);
        root.scrollTop = 0;
        document.body.scrollTop = 0;
        root.classList.add("goodlang-practice-screen");
        sendMode(true);
        update();
        viewport?.addEventListener("resize", onViewportChange);
        viewport?.addEventListener("scroll", onViewportChange);
        window.addEventListener("resize", onViewportChange);
        document.addEventListener("focusin", onFocusChange);
        document.addEventListener("focusout", onFocusChange);
        return () => {
            cancelAnimationFrame(focusFrame);
            root.classList.remove("goodlang-practice-screen", "goodlang-answer-focused");
            root.style.removeProperty("--exercise-viewport-height");
            root.style.removeProperty("--exercise-viewport-top");
            viewport?.removeEventListener("resize", onViewportChange);
            viewport?.removeEventListener("scroll", onViewportChange);
            window.removeEventListener("resize", onViewportChange);
            document.removeEventListener("focusin", onFocusChange);
            document.removeEventListener("focusout", onFocusChange);
            window.history.scrollRestoration = previousScrollRestoration;
            sendMode(false);
        };
    }, [enabled]);
}
