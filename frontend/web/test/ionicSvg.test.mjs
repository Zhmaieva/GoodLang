import test from "node:test";
import assert from "node:assert/strict";
import {readFile, readdir} from "node:fs/promises";
import {ICON_SIZES, resolveIconSize, iconStrokeWidth, prepareIonicSvg} from "../src/components/ionicSvg.js";

const assets = new URL("../src/assets/ionicons/", import.meta.url);

test("icon roles share a fixed pixel scale across web and native", () => {
    assert.deepEqual(ICON_SIZES, {micro: 12, inline: 16, control: 20, navigation: 24, avatar: 28, illustration: 40});
    for (const [role, size] of Object.entries(ICON_SIZES)) assert.equal(resolveIconSize(role), size);
    assert.equal(resolveIconSize(), 24);
    assert.equal(resolveIconSize(160), 160); // Large decorative illustrations retain their size.
    assert.equal(resolveIconSize("1em"), "1em");
    for (const role of ["inline", "control", "navigation", "avatar"]) assert.equal(iconStrokeWidth(role), 1.5);
    assert.equal(iconStrokeWidth("illustration"), 2);
    assert.equal(iconStrokeWidth("1em"), 1.5);
});

test("all vendored outline elements use the same non-scaling stroke", async () => {
    const files = (await readdir(assets)).filter((file) => file.endsWith(".svg"));
    assert.ok(files.length > 40);
    for (const file of files) {
        const svg = await readFile(new URL(file, assets), "utf8");
        const {viewBox, body} = prepareIonicSvg(svg);
        assert.equal(viewBox, "0 0 512 512", file);
        assert.doesNotMatch(body, /#000(?:000)?\b/, file);
        for (const element of body.matchAll(/<[^>]+stroke-width[^>]*>/g)) {
            assert.match(element[0], /stroke-width(?::|=")1\.5px/, file);
            assert.match(element[0], /vector-effect="non-scaling-stroke"/, file);
        }
        // Filled details are part of the original artwork, not outline strokes.
        const filled = svg.match(/<(?:path|circle|rect)\b[^>]*>/g)?.filter((tag) => !tag.includes("stroke-width")) ?? [];
        for (const tag of filled) assert.ok(body.includes(tag.replace(/#000(?:000)?\b/g, "currentColor")), file);
    }
});

test("card details and empty-state icons obey the shared outline weight", async () => {
    const svg = await readFile(new URL("card-outline.svg", assets), "utf8");
    assert.match(svg, /stroke-width:60px/);
    const {body} = prepareIonicSvg(svg, iconStrokeWidth("illustration"));
    assert.equal([...body.matchAll(/stroke-width:2px/g)].length, 3);
    assert.doesNotMatch(body, /stroke-width:(?:32|60)px/);
});

test("close glyph uses matching optical padding in controls and inline text", async () => {
    const svg = await readFile(new URL("close-outline.svg", assets), "utf8");
    const control = prepareIonicSvg(svg, iconStrokeWidth("control"), "close-outline");
    const inline = prepareIonicSvg(svg, undefined, "close-outline");
    assert.equal(control.viewBox, "64 64 384 384");
    assert.deepEqual(inline, control);
});
