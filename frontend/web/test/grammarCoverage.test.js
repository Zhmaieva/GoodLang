import assert from "node:assert/strict";
import {after, test} from "node:test";
import {mkdtemp, rm, writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createRequire} from "node:module";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {build} from "esbuild";
import {getGrammarMastery} from "../../../shared/grammarMastery.mjs";

const directory = await mkdtemp(join(tmpdir(), "goodlang-grammar-coverage-"));
after(() => rm(directory, {recursive: true, force: true}));
const result = await build({entryPoints: [new URL("../src/components/GrammarCoverage.jsx", import.meta.url).pathname],
    bundle: true, write: false, platform: "node", format: "cjs", jsx: "automatic", loader: {".css": "empty", ".svg": "text"},
    plugins: [{name: "local-copy", setup(bundler) {
        bundler.onLoad({filter: /mobileCopy\.js$/}, () => ({contents: "export const mobileCopy = (uk) => uk;", loader: "js"}));
    }}]});
const bundle = join(directory, "coverage.cjs");
await writeFile(bundle, result.outputFiles[0].text);
const Coverage = createRequire(import.meta.url)(bundle).default;

test("grammar coverage shows tested parts separately from accuracy with expandable per-part status dots", () => {
    const mastery = getGrammarMastery({rule: "ARTICLES", history: [{id: "mixed", at: Date.now(), sentence: "Речення.",
        outcome: "incorrect", variants: [{id: "indefinite", outcome: "correct"}, {id: "definite", outcome: "incorrect"}]}]});
    const html = renderToStaticMarkup(createElement(Coverage, {mastery}));
    assert.match(html, /Перевірено: 2 із 3/);
    assert.match(html, /<span>Неозначений артикль: a \/ an<\/span>/);
    assert.match(html, /<span>Означений артикль: the<\/span>/);
    assert.match(html, /<span>Нульовий артикль<\/span>/);
    assert.match(html, /data-status="learned" role="img" aria-label="Засвоєно"/);
    assert.match(html, /data-status="needs practice" role="img" aria-label="Потрібно повторити"/);
    assert.match(html, /aria-label="Ще не перевірено"/);
    assert.doesNotMatch(html.replace(/<[^>]*>/g, ""), /—|Засвоєно|Потрібно повторити|Ще не перевірено/);
    assert.doesNotMatch(html, /%/);
    const mobile = renderToStaticMarkup(createElement(Coverage, {mastery, compact: true}));
    assert.match(mobile, /Перевірено: 2 із 3/);
    assert.doesNotMatch(mobile, /<details|<button/);
});
