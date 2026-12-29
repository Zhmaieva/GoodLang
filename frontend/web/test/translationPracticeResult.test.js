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
    bundle: true, write: false, platform: "node", format: "cjs", jsx: "automatic", loader: {".css": "empty", ".svg": "text"},
    plugins: [{name: "local-copy", setup(bundler) {
        bundler.onResolve({filter: /^react(?:\/.*)?$/}, ({path}) => ({path: createRequire(import.meta.url).resolve(path), external: true}));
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

test("a valid synonym is accepted without extra commentary about its unused phrasal target", () => {
    const html = render({meaning: "correct", word: "untested", queuedPhrasalVerb: true},
        {focus: "word", target: {word: "call off", meaning: "cancel a planned event"}});
    assert.match(html, /<h2>Translation accepted<\/h2>/);
    assert.match(html, /<dt>Meaning<\/dt><dd>Correct<\/dd>/);
    assert.match(html, /<dt>call off<\/dt><dd>Not used<\/dd>/);
    assert.doesNotMatch(html, /was added to Vocabulary|Needs practice|gl-answer-result-notes/);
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
    assert.match(html, /<del lang="en">on table<\/del>/);
    assert.match(html, /data-ionicon="arrow-forward-outline"/);
    assert.match(html, /aria-label="to"/);
    assert.match(html, /<strong lang="en">on the table<\/strong>/);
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


test("feedback uses labelled sentence rows and marks grammar and vocabulary fragments independently", () => {
    const html = renderToStaticMarkup(createElement(Result, {
        source: "Попри втому, я пішов на роботу.", answer: "Despite of tiredness, I went to the job.",
        exercise: {focus: "grammar", rule: "DESPITE_IN_SPITE_OF_ING", variantId: "despite"},
        assessment: {meaning: "correct", grammar: "incorrect", correctAnswer: "Despite being tired, I went to work.",
            otherGrammar: [{rule: "PREP_TIME", outcome: "incorrect", fragment: "Despite of", correction: "Despite"}],
            otherWords: [{kind: "word_fit", fragment: "to the job", correction: "to work"}]},
    }));
    assert.match(html, /gl-answer-row-label">Original/);
    assert.match(html, /gl-answer-row-label">Your answer/);
    assert.match(html, /gl-answer-row-label">Correct/);
    assert.match(html, /<mark[^>]*is-grammar[^>]*>Despite of<\/mark>/);
    assert.match(html, /<mark[^>]*is-vocabulary[^>]*>to the job<\/mark>/);
    assert.match(html, /<del lang="en">Despite of<\/del>/);
    assert.match(html, /<strong lang="en">Despite<\/strong>/);
});

test("natural alternatives use the same sentence-row layout and identical alternatives are omitted", () => {
    for (const isMobile of [false, true]) {
        const props = {assessment: {meaning: "correct", grammar: "correct", correctAnswer: "I am on my way.", naturalAnswer: "I'm on my way."},
            exercise: {focus: "grammar", rule: "TO_BE"}, source: "Я вже в дорозі.", answer: "I am on my way.", isMobile};
        const html = renderToStaticMarkup(createElement(Result, props));
        assert.match(html, /gl-answer-result-section is-natural/);
        assert.match(html, /gl-answer-row-label">More natural/);
        const same = renderToStaticMarkup(createElement(Result, {...props, assessment: {...props.assessment, naturalAnswer: "I am on my way."}}));
        assert.doesNotMatch(same, /gl-answer-result-section is-natural/);
    }
});

test("highlighting preserves escaped answers and word boundaries", () => {
    const html = renderToStaticMarkup(createElement(Result, {source: "Сьогодні.", answer: "Today to <img src=x>",
        exercise: {focus: "grammar", rule: "PREP_TIME"}, assessment: {meaning: "incorrect", grammar: "correct",
            otherWords: [{kind: "word_fit", fragment: "to", correction: "at"}]}}));
    assert.match(html, /Today <mark[^>]*>to<\/mark>/);
    assert.doesNotMatch(html, /<img|>To<\/mark>/);
    assert.match(html, /&lt;img src=x&gt;/);
});


test("accepted translations hide old cached praise and its divider on desktop and mobile", () => {
    for (const isMobile of [false, true]) {
        const html = renderToStaticMarkup(createElement(Result, {
            assessment: {meaning: "correct", grammar: "untested", word: "correct",
                feedback: "Добре: They правильно передає вони."},
            exercise: {focus: "word", target: {word: "they", meaning: "the people mentioned"}},
            source: "Вони вже пішли.", answer: "They've already left", isMobile, onRetry: () => {}, onContinue: () => {},
        }));
        assert.match(html, /Translation accepted/);
        assert.match(html, /They&#x27;ve already left/);
        assert.match(html, /gl-answer-result-section is-accepted/);
        assert.doesNotMatch(html, /Try again/);
        assert.match(html, /Continue/);
        assert.doesNotMatch(html, /Добре|правильно передає|gl-answer-result-notes|gl-answer-result-explanation/);
    }
});

test("accepted meaning still shows feedback for actual errors and for uncertain assessments", () => {
    const incorrect = render({meaning: "correct", grammar: "correct", otherGrammar: [articleError], feedback: "Use the definite article."});
    assert.match(incorrect, /Use the definite article/);
    assert.match(incorrect, /gl-answer-result-notes/);
    const uncertain = render({meaning: "uncertain", grammar: "untested", feedback: "Please clarify this translation."});
    assert.match(uncertain, /Please clarify this translation/);
    assert.match(uncertain, /Needs another check/);
});

test("More natural omits punctuation, spacing and case duplicates of accepted or corrected translations", () => {
    for (const isMobile of [true, false]) {
        const answer = 'I am already used to cold coffee';
        for (const naturalAnswer of [answer + '.', '  I AM ALREADY USED TO COLD COFFEE! ', 'I am  already used to cold coffee…']) {
            const html = renderToStaticMarkup(createElement(Result, {isMobile, answer, source:'Я вже звик до холодної кави.',
                exercise:{focus:'grammar',rule:'BE_USED_TO'},assessment:{meaning:'correct',grammar:'correct',naturalAnswer}}));
            assert.doesNotMatch(html, /gl-answer-result-section is-natural/);
            assert.match(html, /Accepted/);
        }
        const corrected = renderToStaticMarkup(createElement(Result, {isMobile, answer:'I already use to cold coffee',
            exercise:{focus:'grammar',rule:'BE_USED_TO'},assessment:{meaning:'correct',grammar:'incorrect',correctAnswer:answer,naturalAnswer:answer+'.'}}));
        assert.doesNotMatch(corrected, /gl-answer-result-section is-natural/);
    }
});
