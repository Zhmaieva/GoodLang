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
        const update = (event) => {
            // focusout fires before activeElement has necessarily changed.
            const active = event?.type === "focusout" ? event.relatedTarget : document.activeElement;
            root.classList.toggle("goodlang-answer-focused", active?.matches?.("[data-goodlang-answer]:not(:disabled):not([readonly])") === true);
            if (!native) {
                root.style.setProperty("--exercise-viewport-height", `${viewport?.height ?? window.innerHeight}px`);
                root.style.setProperty("--exercise-viewport-top", `${viewport?.offsetTop ?? 0}px`);
            }
        };
        const onFocusChange = (event) => {
            update(event);
            cancelAnimationFrame(focusFrame);
            focusFrame = requestAnimationFrame(update);
        };
        root.classList.add("goodlang-practice-screen");
        window.scrollTo(0, 0);
        sendMode(true);
        update();
        viewport?.addEventListener("resize", update);
        viewport?.addEventListener("scroll", update);
        window.addEventListener("resize", update);
        document.addEventListener("focusin", onFocusChange);
        document.addEventListener("focusout", onFocusChange);
        return () => {
            cancelAnimationFrame(focusFrame);
            root.classList.remove("goodlang-practice-screen", "goodlang-answer-focused");
            root.style.removeProperty("--exercise-viewport-height");
            root.style.removeProperty("--exercise-viewport-top");
            viewport?.removeEventListener("resize", update);
            viewport?.removeEventListener("scroll", update);
            window.removeEventListener("resize", update);
            document.removeEventListener("focusin", onFocusChange);
            document.removeEventListener("focusout", onFocusChange);
            sendMode(false);
        };
    }, [enabled]);
}
