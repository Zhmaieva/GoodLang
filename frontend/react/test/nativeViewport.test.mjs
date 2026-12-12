import assert from "node:assert/strict";
import test from "node:test";
import {embeddedViewportHeights} from "../src/nativeViewport.mjs";

test("iPhone navigation keeps the same full frame throughout keyboard opening and closing", () => {
    for (const visibleHeight of [797, 620, 480, 450, 480, 620, 797]) {
        const viewport = embeddedViewportHeights({visibleHeight, containerHeight: 844, topInset: 47});
        assert.equal(viewport.fullHeight, 797);
        assert.equal(viewport.visibleHeight, visibleHeight);
    }
});

test("rotation measures the new full frame instead of keeping a portrait height", () => {
    assert.deepEqual(embeddedViewportHeights({visibleHeight: 230, containerHeight: 390, topInset: 0}),
        {visibleHeight: 230, fullHeight: 390});
    assert.deepEqual(embeddedViewportHeights({visibleHeight: 450, containerHeight: 844, topInset: 47}),
        {visibleHeight: 450, fullHeight: 797});
});

test("the native top inset is removed once and missing parent measurements fall back to the WebView", () => {
    assert.deepEqual(embeddedViewportHeights({visibleHeight: 900, containerHeight: 1024, topInset: 24}),
        {visibleHeight: 900, fullHeight: 1000});
    assert.deepEqual(embeddedViewportHeights({visibleHeight: 797, containerHeight: 0, topInset: 47}),
        {visibleHeight: 797, fullHeight: 797});
    assert.deepEqual(embeddedViewportHeights({visibleHeight: 797, containerHeight: 390, topInset: 0}),
        {visibleHeight: 797, fullHeight: 797});
});
