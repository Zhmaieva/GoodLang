// Shared by React icons and icons embedded in trusted teaching HTML.
// Sizes describe a UI role and stay the same in desktop and Expo WebView.
export const ICON_SIZES = Object.freeze({
    micro: 12, inline: 16, control: 20, navigation: 24, avatar: 28, illustration: 40,
});

export function resolveIconSize(size = "navigation") {
    return ICON_SIZES[size] ?? size;
}

export function iconStrokeWidth(size) {
    const pixels = Number(resolveIconSize(size));
    return Number.isFinite(pixels) ? Math.max(1.5, Math.min(5, pixels / 20)) : 1.5;
}

export function prepareIonicSvg(svg, strokeWidth = 1.5, name) {
    // The close glyph has wider built-in padding than the other controls.
    const viewBox = name === "close-outline" ? "64 64 384 384" : svg.match(/viewBox="([^"]+)"/)?.[1] || "0 0 512 512";
    const body = svg.replace(/^<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "")
        .replace(/#000(?:000)?\b/g, "currentColor")
        // Set CSS-pixel strokes on outline elements only. Filled details keep
        // their original geometry; scaling the viewBox cannot thin the outline.
        .replace(/<[^>]+stroke-width[^>]*>/g, (element) => element
            .replace(/stroke-width:\s*[\d.]+(?:px)?/g, `stroke-width:${strokeWidth}px`)
            .replace(/stroke-width="[\d.]+(?:px)?"/g, `stroke-width="${strokeWidth}px"`)
            .replace(/\s*\/?>$/, (ending) => ` vector-effect="non-scaling-stroke"${ending}`));
    return {viewBox, body};
}
