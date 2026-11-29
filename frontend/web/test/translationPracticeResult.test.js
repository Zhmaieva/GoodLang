import assert from "node:assert/strict";
import {after, test} from "node:test";
import {mkdtemp, rm, writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createRequire} from "node:module";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {build} from "esbuild";

// Render the actual result component, replacing only localization and CSS loading.
const directory = await mkdtemp(join(tmpdir(), "goodlang-translation-result-"));
after(() => rm(directory, {recursive: true, force: true}));
const result = await build({entryPoints: [new URL("../src/components/training/TranslationPracticeResult.jsx", import.meta.url).pathname],
    bundle: true, write: false, platform: "node", format: "cjs", jsx: "automatic", loader: {".css": "empty"},
    plugins: [{name: "local-copy", setup(bundler) {
        bundler.onLoad({filter: /mobileCopy\.js$/}, () => ({contents: "export const mobileCopy = (_uk, en) => en;", loader: "js"}));
    }}]});
const bundle = join(directory, "result.cjs");
await writeFile(bundle, result.outputFiles[0].text);
const Result = createRequire(import.meta.url)(bundle).default;
const articleError = {rule: "ARTICLES", outcome: "incorrect", fragment: "on table", correction: "on the table"};
const render = (assessment, exercise = {focus: "grammar", rule: "RELATIVE_CLAUSES"}) => renderToStaticMarkup(createElement(Result,
    {assessment, exercise, source: "Візьми книжку, яка лежить на столі.", answer: "Take the book that's on table."}));

test("accepted meaning and a correct relative clause still show the separate article error and its correction", () => {
    const html = render({meaning: "correct", grammar: "correct", otherGrammar: [articleError]});
    assert.match(html, /<h2>A few things to fix<\/h2>/);
    assert.match(html, /<dt>Meaning<\/dt><dd>Correct<\/dd>/);
    assert.match(html, /<dt>Relative clauses \(who, which, that, where\)<\/dt><dd>Correct<\/dd>/);
    assert.match(html, /<dt>Articles \(a \/ an \/ the\)<\/dt><dd>Needs correction<\/dd>/);
    assert.match(html, /<span lang="en">on table<\/span> → <span lang="en">on the table<\/span>/);
});

test("a vocabulary result displays incidental grammar independently of the correctly used word", () => {
    const html = render({meaning: "correct", word: "correct", grammar: "untested", otherGrammar: [articleError]},
        {focus: "word", target: {word: "book", meaning: "a work you read"}});
    assert.match(html, /<dt>book<\/dt><dd>Correct<\/dd>/);
    assert.match(html, /Articles \(a \/ an \/ the\)/);
    assert.doesNotMatch(html, /Relative clauses/);
});

test("clean legacy results still work without incidental fields and revealed answers do not display errors", () => {
    const clean = render({meaning: "correct", grammar: "correct"});
    assert.match(clean, /<h2>Translation accepted<\/h2>/);
    assert.doesNotMatch(clean, /Articles \(a \/ an \/ the\)/);
    const revealed = render({revealed: true, otherGrammar: [articleError]});
    assert.match(revealed, /<h2>Example translation<\/h2>/);
    assert.doesNotMatch(revealed, /Needs correction|on table/);
});
