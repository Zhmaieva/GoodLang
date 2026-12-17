export const APP_BACKGROUND_COLOR = "#f7f7f5";
export const APP_BACKGROUND_CSS_VARIABLE = "--bg";
export const APP_SURFACE_COLOR = "#ffffff";
export const APP_SURFACE_CSS_VARIABLE = "--surface";
export const APP_SURFACE_MUTED_COLOR = "#f1f3ed";
export const APP_SURFACE_MUTED_CSS_VARIABLE = "--surface-muted";
export const APP_BORDER_COLOR = "#e1e2dc";
export const APP_BORDER_CSS_VARIABLE = "--border";
export const APP_TEXT_COLOR = "#1c1c1a";
export const APP_TEXT_CSS_VARIABLE = "--text";
export const APP_MUTED_TEXT_COLOR = "#767676";
export const APP_MUTED_TEXT_CSS_VARIABLE = "--muted-text";
export const APP_ACCENT_COLOR = "#597942";
export const APP_ACCENT_DARK_COLOR = "#456032";
export const APP_ACCENT_BORDER_COLOR = "#b5c5a5";
export const APP_FOCUS_COLOR = "#9bae8d";
export const APP_DARK_HOVER_COLOR = "#32352e";
export const APP_ACCENT_CSS_VARIABLE = "--accent";
export const APP_ACCENT_SOFT_COLOR = "#ebf2e1";
export const APP_ACCENT_SOFT_CSS_VARIABLE = "--accent-soft";
export const APP_DARK_COLOR = "#1c1c1a";
export const APP_DARK_CSS_VARIABLE = "--dark";
export const LEARNED_STATUS_COLOR = "#597942";
export const LEARNED_STATUS_CSS_VARIABLE = "--status-learned";

export function installGlobalTheme(documentRef = globalThis.document) {
    if (!documentRef?.documentElement) return;

    const root = documentRef.documentElement;
    root.style.setProperty(APP_BACKGROUND_CSS_VARIABLE, APP_BACKGROUND_COLOR);
    root.style.setProperty(APP_SURFACE_CSS_VARIABLE, APP_SURFACE_COLOR);
    root.style.setProperty(APP_SURFACE_MUTED_CSS_VARIABLE, APP_SURFACE_MUTED_COLOR);
    root.style.setProperty(APP_BORDER_CSS_VARIABLE, APP_BORDER_COLOR);
    root.style.setProperty(APP_TEXT_CSS_VARIABLE, APP_TEXT_COLOR);
    root.style.setProperty(APP_MUTED_TEXT_CSS_VARIABLE, APP_MUTED_TEXT_COLOR);
    root.style.setProperty(APP_ACCENT_CSS_VARIABLE, APP_ACCENT_COLOR);
    root.style.setProperty(APP_ACCENT_SOFT_CSS_VARIABLE, APP_ACCENT_SOFT_COLOR);
    root.style.setProperty("--accent-dark", APP_ACCENT_DARK_COLOR);
    root.style.setProperty("--accent-border", APP_ACCENT_BORDER_COLOR);
    root.style.setProperty("--focus", APP_FOCUS_COLOR);
    root.style.setProperty("--dark-hover", APP_DARK_HOVER_COLOR);
    root.style.setProperty("--green", APP_ACCENT_COLOR);
    root.style.setProperty("--blue", APP_ACCENT_COLOR);
    root.style.setProperty(APP_DARK_CSS_VARIABLE, APP_DARK_COLOR);
    root.style.setProperty(LEARNED_STATUS_CSS_VARIABLE, LEARNED_STATUS_COLOR);
    root.style.setProperty("--font-family-base", 'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif');
}
