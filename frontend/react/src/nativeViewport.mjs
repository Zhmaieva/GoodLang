export function embeddedViewportHeights({visibleHeight, containerHeight, topInset = 0}) {
    const visible = Number.isFinite(visibleHeight) ? Math.max(0, visibleHeight) : 0;
    const container = Number.isFinite(containerHeight) ? Math.max(0, containerHeight) : 0;
    const inset = Number.isFinite(topInset) ? Math.max(0, topInset) : 0;
    return {visibleHeight: visible, fullHeight: Math.max(visible, container - inset)};
}
