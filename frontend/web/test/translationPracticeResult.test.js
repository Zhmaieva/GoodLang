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

test("an oversleep word-use error is never titled Translation accepted just because meaning is understood", () => {
    const html = render({meaning: "correct", grammar: "untested", word: "incorrect",
        correctAnswer: "I slept through my alarm.", feedback: "Use sleep through with an alarm."},
    {focus: "word", target: {word: "oversleep", meaning: "sleep longer than intended"}});
    assert.match(html, /<h2>A few things to fix<\/h2>/);
    assert.match(html, /<dt>oversleep<\/dt><dd>Needs correction<\/dd>/);
    assert.match(html, /I slept through my alarm/);
    assert.doesNotMatch(html, /Translation accepted|<dt>sleep<\/dt>/);
});

test("feedback separates the correctly used target part from an error in another part of the same rule", () => {
    const html = render({meaning: "correct", grammar: "correct", grammarChecks: [
        {rule: "ARTICLES", variantId: "indefinite", outcome: "correct", fragment: "a book"},
        {rule: "ARTICLES", variantId: "definite", outcome: "incorrect", fragment: "from shop", correction: "from the shop"},
    ]}, {focus: "grammar", rule: "ARTICLES", variantId: "indefinite"});
    assert.match(html, /Articles \(a \/ an \/ the\) · Indefinite article: a \/ an<\/dt><dd>Correct/);
    assert.match(html, /Articles \(a \/ an \/ the\) · Definite article: the<\/dt><dd>Needs correction/);
    assert.match(html, /A few things to fix/);
    assert.match(html, /from the shop/);
});

test("a valid synonym preserves accepted meaning while showing the unused phrasal target and its practice status", () => {
    const html = render({meaning: "correct", word: "untested", queuedPhrasalVerb: true},
        {focus: "word", target: {word: "call off", meaning: "cancel a planned event"}});
    assert.match(html, /<h2>Translation accepted<\/h2>/);
    assert.match(html, /<dt>Meaning<\/dt><dd>Correct<\/dd>/);
    assert.match(html, /<dt>call off<\/dt><dd>Not used<\/dd>/);
    assert.match(html, /was added to Vocabulary → Needs practice/);
    const ordinary = render({meaning: "correct", word: "untested"},
        {focus: "word", target: {word: "book", meaning: "reserve a place"}});
    assert.match(ordinary, /<dt>book<\/dt><dd>Not tested<\/dd>/);
    assert.doesNotMatch(ordinary, /Not used|was added to Vocabulary/);
});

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

test("the reported answer displays Present Perfect as correct and never displays a personal name as a tested word", () => {
    const html = renderToStaticMarkup(createElement(Result, {assessment: {meaning: "correct", word: "untested", usedGrammar: [
        {rule: "PRESENT_PERFECT", outcome: "correct", fragment: "Has Marina answered"},
    ]}, exercise: {focus: "word", target: {word: "marina", meaning: "a female given name corresponding to Марина"}},
    source: "Марина вже відповіла?", answer: "Has Marina answered already?"}));
    assert.match(html, /<dt>Present Perfect \(have \+ V3\)<\/dt><dd>Correct<\/dd>/);
    assert.doesNotMatch(html, /<dt>marina<\/dt>/);
    assert.match(html, /<h2>Translation accepted<\/h2>/);
});

test("clean legacy results still work without incidental fields and revealed answers do not display errors", () => {
    const clean = render({meaning: "correct", grammar: "correct"});
    assert.match(clean, /<h2>Translation accepted<\/h2>/);
    assert.doesNotMatch(clean, /Articles \(a \/ an \/ the\)/);
    const revealed = render({revealed: true, otherGrammar: [articleError]});
    assert.match(revealed, /<h2>Example translation<\/h2>/);
    assert.doesNotMatch(revealed, /Needs correction|on table/);
});
