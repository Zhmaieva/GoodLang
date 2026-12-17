import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {beforeEach, test} from "node:test";
import {getGrammarVariants} from "../../../shared/grammarVariants.mjs";
import {getGrammarMasteries} from "../src/services/grammarService.js";
import {canUseTranslationExercise, chooseTranslationTargets, readTranslationPractice,
    recordTranslationOutcome, recordTranslationShown} from "../src/services/translationPractice.js";
import {getLocalVocabularyWords, mergeVocabularyWords} from "../src/services/vocabularyService.js";

// Load the real data service while replacing only its network boundary.
const dataUrl = (source) => `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const serviceUrl = new URL("../src/services/dataService.js", import.meta.url);
const network = dataUrl("export async function callDataSyncApi(payload) { return globalThis.grammarSyncStub(payload); }");
const source = (await readFile(serviceUrl, "utf8")).replace(/from\s+"(\.[^"]+)"/g,
    (_, specifier) => `from "${specifier === "./api.js" ? network : new URL(specifier, serviceUrl).href}"`);
const {addAnswer, getAnswers, getAllAnswersCount, getAllStatistics, getLearnedRulesCount, getOverallAccuracy,
    inferUserLevel, syncWithServer, averageAccuracyPercent} =
    await import(dataUrl(source + "\n//# sourceURL=goodlang-dataService-under-test.js"));

const DAY = 86400000;
const start = Date.now();
const rule = "PAST_SIMPLE";
const task = (id, sentence = `Речення ${id}`) => ({id, focus: "grammar", rule, variantId: "regular", level: "A2", sentence});
const stat = () => getAllStatistics().find((item) => item.rule === rule);
const skill = () => readTranslationPractice().grammar[rule];
const pick = (now = start, extra = {}) => chooseTranslationTargets({rulePool: [rule], now, random: () => 0, ...extra});

beforeEach(() => {
    const values = new Map();
    globalThis.localStorage = {getItem: (key) => values.get(key) ?? null,
        setItem: (key, value) => values.set(key, String(value)), removeItem: (key) => values.delete(key)};
    globalThis.window = {localStorage};
    globalThis.grammarSyncStub = async () => ({isSuccess: true, answers: [], serverTime: new Date(start).toISOString()});
});

function answerAllParts(exercise, outcome, now = start, options = {}) {
    // These lifecycle fixtures provide evidence for every part; partial coverage has its own tests.
    const grammarChecks = getGrammarVariants(exercise.rule).map(({id}) => ({rule: exercise.rule, variantId: id, outcome}));
    const recorded = recordTranslationOutcome(exercise, {meaning: outcome, grammar: outcome, grammarChecks}, {now, ...options});
    if (recorded.grammar && ["correct", "incorrect"].includes(outcome)) {
        addAnswer([Number(outcome === "correct")], [rule], "A2", {practiceId: exercise.id,
            sentence: exercise.sentence, variants: recorded.grammarResults?.[exercise.rule]?.variants,
            assisted: options.assisted || options.grammarHint || false, now});
    }
    return recorded;
}

test("retired phrasal grammar history is preserved without counting towards Grammar, and lexical errors use Vocabulary", () => {
    for (let index = 0; index < 7; index += 1) {
        addAnswer([1], ["PHRASAL_VERBS_COMMON"], "B1", {practiceId: `legacy-phrasal-${index}`,
            sentence: `Old sentence ${index}`, now: start - (index + 1) * DAY});
    }
    assert.equal(getAnswers().length, 7);
    assert.equal(getAllAnswersCount(), 0);
    assert.equal(getAllStatistics().some(({rule}) => rule === "PHRASAL_VERBS_COMMON"), false);
    assert.equal(getLearnedRulesCount(), 0);
    assert.equal(getOverallAccuracy().attemptsLeft, 7);
    assert.equal(inferUserLevel().levels.every(({attempts}) => attempts === 0), true);
    const retired = {id: "old-phrasal-exercise", focus: "grammar", rule: "PHRASAL_VERBS_COMMON", sentence: "Вимкни світло."};
    const recorded = recordTranslationOutcome(retired, {meaning: "incorrect", grammar: "incorrect", otherGrammar: [
        {rule: "PHRASAL_VERBS_COMMON", outcome: "incorrect"},
    ], otherWords: [{word: "turn off", meaning: "stop a light or device from working", kind: "word_fit"}]}, {now: start});
    assert.equal(recorded.grammar, undefined);
    assert.equal(recorded.otherGrammar, undefined);
    assert.equal(getAnswers().length, 7);
    assert.equal(getAllAnswersCount(), 0);
    assert.equal(getLocalVocabularyWords()[0].word, "turn off");
    assert.equal(getLocalVocabularyWords()[0].status, "needsPractice");
});

test("accuracy is the percentage of correct attempts regardless of their age or order", () => {
    for (const days of [1, 15, 31, 91, 365]) {
        const old = new Date(start - days * DAY).toISOString();
        const recent = new Date(start).toISOString();
        assert.equal(averageAccuracyPercent([{score: 100, date: old}, {score: 0, date: recent}]), 50);
        assert.equal(averageAccuracyPercent([{score: 0, date: old}, {score: 100, date: recent}]), 50);
    }
    assert.equal(averageAccuracyPercent([]), 0);
    assert.equal(averageAccuracyPercent([{score: 100}]), 100);
    assert.equal(averageAccuracyPercent([{score: 0}]), 0);
    assert.equal(averageAccuracyPercent([{score: 100}, {score: 100}, {score: 0}]), 66.67);
    assert.equal(averageAccuracyPercent([{score: 100}, {score: 0}, {score: 0}]), 33.33);
    assert.equal(averageAccuracyPercent([{score: 100}, {score: 50}]), 50);
});

test("two article errors in one response count as one failed attempt and give 50 percent after one old success", async () => {
    addAnswer([1], ["ARTICLES"], "A1", {practiceId: "old-articles", sentence: "Це книжка.", now: start - 35 * DAY});
    assert.equal(getAllStatistics().find(({rule}) => rule === "ARTICLES").status, "in progress");
    const exercise = {id: "book-on-table", focus: "grammar", rule: "RELATIVE_CLAUSES", level: "B1",
        sentence: "Візьми книжку, яка лежить на столі."};
    const assessment = {meaning: "correct", grammar: "correct", otherGrammar: [{rule: "ARTICLES", outcome: "incorrect",
        fragment: "on table", correction: "on the table"},
        {rule: "ARTICLES", outcome: "incorrect", fragment: "Take book", correction: "Take the book"}], grammarChecks: [
        {rule: "ARTICLES", variantId: "definite", outcome: "incorrect"},
    ]};
    const recorded = recordTranslationOutcome(exercise, assessment, {now: start});
    assert.equal(recorded.grammar, true);
    assert.deepEqual(recorded.otherGrammar, ["ARTICLES"]);
    const articles = getAllStatistics().find(({rule}) => rule === "ARTICLES");
    const relative = getAllStatistics().find(({rule}) => rule === exercise.rule);
    assert.equal(articles.status, "needs practice");
    assert.equal(articles.attemptsNumber, 2);
    assert.equal(articles.accuracy, 50);
    assert.equal(articles.lastAttemptDate, new Date(start).toISOString());
    assert.equal(relative.status, "in progress");
    assert.equal(relative.accuracy, 100);
    assert.equal(relative.attemptsNumber, 1);
    const levelAccuracy = inferUserLevel().levels.find((item) => item.level === "A1");
    assert.equal(levelAccuracy.attempts, 2);
    assert.equal(levelAccuracy.accuracy, 50);
    const scores = getAnswers().filter(({practiceId}) => practiceId === exercise.id);
    assert.deepEqual(scores.map(({rule, score, level}) => ({rule, score, level})).sort((a, b) => a.rule.localeCompare(b.rule)),
        [{rule: "ARTICLES", score: 0, level: "A1"}, {rule: "RELATIVE_CLAUSES", score: 100, level: "B1"}]);
    assert.equal(new Set(scores.map(({date}) => date)).size, 1);
    assert.equal(chooseTranslationTargets({rulePool: ["ARTICLES", exercise.rule], now: start, knownWords: []}).rule, "ARTICLES");
    assert.deepEqual(getLocalVocabularyWords(), []);

    assert.deepEqual(recordTranslationOutcome(exercise, assessment, {now: start + 1000}), {});
    assert.equal(getAllStatistics().find(({rule}) => rule === "ARTICLES").attemptsNumber, 2);
    let sent;
    globalThis.grammarSyncStub = async ({answers}) => {
        sent = answers;
        return {isSuccess: true, answers, serverTime: new Date(start + 2000).toISOString()};
    };
    await syncWithServer();
    assert.equal(sent.filter(({practiceId}) => practiceId === exercise.id).length, 2);
    localStorage.removeItem("goodlang_translation_practice_v1");
    assert.equal(getAllStatistics().find(({rule}) => rule === "ARTICLES").status, "needs practice");
    assert.equal(getAllStatistics().find(({rule}) => rule === "ARTICLES").accuracy, 50);
    recordTranslationOutcome({id: "new-article-use", focus: "grammar", rule: "ARTICLES", level: "A1", sentence: "Постав чашку на стіл."},
        {meaning: "correct", grammar: "correct", grammarChecks: [{rule: "ARTICLES", variantId: "definite", outcome: "correct"}]}, {now: start + 3000});
    const learned = getAllStatistics().find(({rule}) => rule === "ARTICLES");
    assert.equal(learned.status, "in progress");
    assert.equal(learned.mastery.dueAt, start + 3000 + 14 * DAY);
});

test("a Present Perfect question credits only its part and survives sync without scheduling that part again", async () => {
    const exercise = {id: "marina-perfect", focus: "word", level: "B1", sentence: "Марина вже відповіла?",
        target: {id: "marina:name", word: "marina", meaning: "a female given name corresponding to Марина"}};
    const assessment = {meaning: "correct", word: "untested", grammar: "untested",
        usedGrammar: [{rule: "PRESENT_PERFECT", outcome: "correct", fragment: "Has Marina answered"}],
        grammarChecks: [{rule: "PRESENT_PERFECT", variantId: "question", outcome: "correct"}]};
    const recorded = recordTranslationOutcome(exercise, assessment, {now: start});
    assert.deepEqual(recorded.usedGrammar, ["PRESENT_PERFECT"]);
    assert.deepEqual(getLocalVocabularyWords(), []);
    const perfect = () => getAllStatistics().find(({rule}) => rule === "PRESENT_PERFECT");
    assert.equal(perfect().attemptsNumber, 1);
    assert.equal(perfect().accuracy, 100);
    assert.equal(perfect().status, "in progress");
    assert.equal(perfect().lastAttemptDate, new Date(start).toISOString());
    assert.equal(perfect().mastery.dueAt, null);
    recordTranslationOutcome(exercise, assessment, {now: start + 1000});
    assert.equal(perfect().attemptsNumber, 1);
    await syncWithServer();
    localStorage.removeItem("goodlang_translation_practice_v1");
    assert.equal(perfect().attemptsNumber, 1);
    assert.equal(perfect().status, "in progress");
    assert.equal(chooseTranslationTargets({rulePool: ["PRESENT_PERFECT"], now: start + 33 * DAY, knownWords: [], random: () => 0}).variantId, "affirmative");
    assert.deepEqual(perfect().mastery.coverage, {tested: 1, learned: 1, total: 3});
    recordTranslationOutcome({...exercise, id: "perfect-later-use", sentence: "Вона вже надіслала листа?"}, assessment, {now: start + 14 * DAY});
    assert.equal(perfect().attemptsNumber, 2);
    assert.equal(perfect().mastery.dueAt, null);
    assert.equal(perfect().mastery.reviewedAt, null);
});

test("incidental grammar successes respect hints, uncertainty, revealed answers and conflicts with errors", () => {
    const proof = {rule: "PRESENT_PERFECT", outcome: "correct", fragment: "has answered"};
    recordTranslationOutcome(task("uncertain-proof"), {meaning: "uncertain", usedGrammar: [proof]}, {now: start});
    recordTranslationOutcome(task("revealed-proof"), {meaning: "correct", usedGrammar: [proof]}, {now: start, assisted: true});
    assert.equal(getAllStatistics().find(({rule}) => rule === proof.rule).attemptsNumber, 0);
    recordTranslationOutcome(task("hinted-proof"), {meaning: "correct", usedGrammar: [proof]}, {now: start, grammarHint: true});
    assert.equal(getAllStatistics().find(({rule}) => rule === proof.rule).status, "not defined");
    recordTranslationOutcome(task("contradiction"), {meaning: "correct", usedGrammar: [proof], otherGrammar: [
        {rule: proof.rule, outcome: "incorrect"},
    ]}, {now: start + 1000});
    const row = getAllStatistics().find(({rule}) => rule === proof.rule);
    assert.equal(row.status, "needs practice");
    assert.equal(row.attemptsNumber, 2);
});

test("a grammar mistake in a vocabulary exercise enters the grammar queue without undoing correct vocabulary", () => {
    const exercise = {id: "word-book-on-table", focus: "word", level: "A1", sentence: "Книжка лежить на столі.",
        target: {id: "book:read", word: "book", meaning: "a work you read", level: "A1"}};
    const recorded = recordTranslationOutcome(exercise, {meaning: "correct", word: "correct", grammar: "untested",
        otherGrammar: [{rule: "ARTICLES", outcome: "incorrect", fragment: "on table", correction: "on the table"}]}, {now: start});
    assert.equal(recorded.word, true);
    assert.deepEqual(recorded.otherGrammar, ["ARTICLES"]);
    assert.equal(getLocalVocabularyWords()[0].status, "learned");
    assert.equal(getAllStatistics().find(({rule}) => rule === "ARTICLES").status, "needs practice");
    assert.equal(getAnswers().length, 1);
});

test("incidental grammar ignores uncertainty, revealed answers, unknown rules, and duplicated primary errors", () => {
    const error = {rule: "ARTICLES", outcome: "incorrect", fragment: "on table", correction: "on the table"};
    recordTranslationOutcome(task("uncertain-extra"), {meaning: "uncertain", grammar: "uncertain", otherGrammar: [error]}, {now: start});
    recordTranslationOutcome(task("revealed-extra"), {meaning: "correct", grammar: "seen", otherGrammar: [error]}, {now: start, assisted: true});
    recordTranslationOutcome(task("invalid-extra"), {meaning: "correct", grammar: "correct", otherGrammar: [
        {...error, rule: "UNKNOWN_RULE"}, {...error, outcome: "correct"},
    ]}, {now: start});
    assert.equal(getAllStatistics().find(({rule}) => rule === "ARTICLES").attemptsNumber, 0);
    recordTranslationOutcome({...task("primary-articles"), rule: "ARTICLES"},
        {meaning: "correct", grammar: "incorrect", otherGrammar: [error]}, {now: start, grammarHint: true});
    const articles = getAllStatistics().find(({rule}) => rule === "ARTICLES");
    assert.equal(articles.attemptsNumber, 1);
    assert.equal(articles.status, "needs practice");
});

test("Complex prepositions history restores a missing accepted result and its original date", () => {
    const exercise = {id: "train-because-of", focus: "grammar", rule: "COMPLEX_PREPOSITIONS", level: "B2",
        sentence: "Поезд опоздал потому что сломался."};
    recordTranslationOutcome(exercise, {meaning: "correct", grammar: "correct"}, {now: start});
    const row = getAllStatistics().find((item) => item.rule === exercise.rule);
    assert.equal(row.status, "in progress");
    assert.equal(row.attemptsNumber, 1);
    assert.equal(row.accuracy, 100);
    assert.equal(row.lastAttemptDate, new Date(start).toISOString());
    const saved = getAnswers().find((item) => item.practiceId === exercise.id);
    assert.equal(saved.rule, exercise.rule);
    assert.equal(saved.level, "B2");
    assert.equal(saved.score, 100);
    assert.equal(saved.sentence, exercise.sentence);
    assert.equal(saved._serverUpdatedAt, undefined);
    assert.equal(getAnswers().length, 1);
    assert.equal(JSON.parse(localStorage.getItem("answers_data")).length, 1);
});

test("a resumed completed exercise repairs the missing score even though its outcome is already deduplicated", () => {
    const exercise = task("saved-without-score");
    recordTranslationOutcome(exercise, {meaning: "correct", grammar: "correct"}, {now: start});
    assert.equal(recordTranslationOutcome(exercise, {meaning: "correct", grammar: "correct"},
        {now: start + 1000}).grammar, undefined);
    assert.equal(stat().attemptsNumber, 1);
    assert.equal(stat().accuracy, 100);
    assert.equal(stat().lastAttemptDate, new Date(start).toISOString());
    assert.equal(stat().mastery.dueAt, null);
});

test("untested alternatives, uncertain checks and shown answers do not become scored attempts during recovery", () => {
    for (const outcome of ["untested", "uncertain", "seen"]) {
        recordTranslationOutcome(task(outcome), {meaning: "correct", grammar: outcome}, {now: start});
    }
    assert.equal(getAnswers().length, 0);
    assert.equal(stat().attemptsNumber, 0);
    assert.equal(stat().status, "not defined");
});

test("recovered results are synchronized with the original practice ID and timestamp", async () => {
    recordTranslationOutcome(task("missing-sync"), {meaning: "correct", grammar: "correct"}, {now: start});
    let sent;
    globalThis.grammarSyncStub = async ({answers}) => {
        sent = answers;
        return {isSuccess: true, answers, serverTime: new Date(start + DAY).toISOString()};
    };
    await syncWithServer();
    assert.equal(sent.length, 1);
    assert.equal(sent[0].practiceId, "missing-sync");
    assert.equal(sent[0].score, 100);
    assert.equal(sent[0].date, new Date(start).toISOString());
    localStorage.removeItem("goodlang_translation_practice_v1");
    assert.equal(stat().status, "in progress");
    assert.equal(stat().attemptsNumber, 1);
    assert.equal(stat().mastery.dueAt, null);
});

test("a late server copy of a recovered score counts once, while another missing exercise is still recovered", async () => {
    recordTranslationOutcome(task("recovered"), {meaning: "correct", grammar: "correct"}, {now: start});
    const recovered = getAnswers()[0];
    recordTranslationOutcome(task("also-missing"), {meaning: "correct", grammar: "correct"}, {now: start + 5000});
    localStorage.setItem("answers_data", JSON.stringify([
        recovered, {...recovered, id: "original-server-id", _serverUpdatedAt: new Date(start + DAY).toISOString()},
    ]));
    assert.equal(getAnswers().length, 2);
    assert.equal(getAnswers().filter((item) => item.practiceId === "recovered").length, 1);
    assert.equal(getAnswers().some((item) => item.id === "original-server-id"), true);
    assert.equal(stat().attemptsNumber, 2);
    assert.equal(JSON.parse(localStorage.getItem("answers_data")).length, 2);
});

test("a history-only incorrect assessment recovers a zero score and stays Needs practice", () => {
    recordTranslationOutcome(task("missing-error"), {meaning: "incorrect", grammar: "incorrect"}, {now: start});
    assert.equal(stat().attemptsNumber, 1);
    assert.equal(stat().accuracy, 0);
    assert.equal(stat().status, "needs practice");
    assert.equal(getAnswers()[0].score, 0);
});

test("one mistake and one new same-day success agree in analytics, learned counts and the queue", () => {
    answerAllParts(task("error"), "incorrect");
    assert.equal(stat().status, "needs practice");
    assert.equal(pick().reason, "review");
    answerAllParts(task("correct"), "correct", start + 1000);
    assert.equal(stat().accuracy, 50);
    assert.equal(stat().attemptsNumber, 2);
    assert.equal(stat().status, "learned");
    assert.equal(getLearnedRulesCount(), 1);
    assert.equal(inferUserLevel().levels.find((item) => item.level === "A2").learnedShare > 0, true);
    assert.equal(skill().dueAt, start + 1000 + 14 * DAY);
    assert.equal(pick(start + DAY), null);
    assert.equal(pick(start + DAY, {rulePool: [rule, "WAS_WERE"]}).rule, "WAS_WERE");
});

test("the exact fourteen-day review ends scheduling, while an overdue rule stays learned", () => {
    answerAllParts(task("initial-error"), "incorrect", start - 1000);
    answerAllParts(task("first"), "correct");
    assert.equal(pick(start + 14 * DAY - 1), null);
    assert.equal(pick(start + 14 * DAY).rule, rule);
    assert.equal(pick(start + 32 * DAY).rule, rule);
    assert.equal(stat().status, "learned");
    answerAllParts(task("late-review"), "correct", start + 32 * DAY);
    assert.equal(skill().reviewedAt, start + 32 * DAY);
    for (const day of [32, 60, 365]) assert.equal(pick(start + day * DAY), null);
    assert.equal(getLearnedRulesCount(), 1);
});

test("a first-pass success stays Learned without scheduled exercises after fourteen or thirty-three days", () => {
    answerAllParts(task("first-pass"), "correct");
    assert.equal(stat().attemptsNumber, 1);
    assert.equal(stat().accuracy, 100);
    assert.equal(stat().status, "learned");
    assert.equal(skill().dueAt, null);
    for (const days of [14, 33, 365]) {
        assert.equal(pick(start + days * DAY), null);
        assert.equal(pick(start + days * DAY, {rulePool: [rule, "WAS_WERE"]}).rule, "WAS_WERE");
        assert.equal(canUseTranslationExercise({...task(`old-review-${days}`), reason: "review"}, undefined,
            {now: start + days * DAY}), false);
    }
});

test("a legacy first-pass result loses its old review date without changing analytics or synchronized counts", async () => {
    const first = {id: "old-lets-success", at: start - 33 * DAY, outcome: "correct", sentence: "Ходімо в парк."};
    localStorage.setItem("goodlang_translation_practice_v1", JSON.stringify({grammar: {
        [rule]: {version: 1, status: "learned", dueAt: start - 19 * DAY, stage: 1, history: [first]},
    }}));
    localStorage.setItem("answers_data", JSON.stringify([{id: "old-lets-score", practiceId: first.id,
        rule, score: 100, sentence: first.sentence, date: new Date(first.at).toISOString()}]));
    assert.equal(skill().version, 3);
    assert.equal(skill().dueAt, null);
    assert.equal(pick().rule, rule);
    assert.equal(stat().attemptsNumber, 1);
    assert.equal(stat().accuracy, 100);
    assert.equal(stat().lastAttemptDate, new Date(first.at).toISOString());
    const saved = getAnswers();
    globalThis.grammarSyncStub = async () => ({isSuccess: true, answers: saved, serverTime: new Date(start).toISOString()});
    await syncWithServer();
    localStorage.removeItem("goodlang_translation_practice_v1");
    assert.equal(skill().dueAt, null);
    assert.equal(skill().status, "in progress");
    assert.equal(stat().attemptsNumber, 1);
    assert.equal(pick(start + 365 * DAY).rule, rule);
    assert.deepEqual(skill().coverage, {tested: 0, learned: 0, total: 4});
});

test("new errors reset a learned rule even when its historical accuracy stays high", () => {
    for (let index = 0; index < 20; index++) answerAllParts(task(`correct-${index}`), "correct", start + index * 1000);
    answerAllParts(task("new-error"), "incorrect", start + DAY);
    assert.equal(stat().accuracy > 90, true);
    assert.equal(stat().status, "needs practice");
    assert.equal(getLearnedRulesCount(), 0);
    assert.equal(pick(start + DAY).rule, rule);
    answerAllParts(task("fixed"), "correct", start + DAY + 1000);
    assert.equal(stat().status, "learned");
    assert.equal(skill().dueAt, start + 15 * DAY + 1000);
});

test("a corrected checked sentence and duplicate checks cannot grant Learned or extra attempts", () => {
    const failed = task("error", "Я купила книгу.");
    answerAllParts(failed, "incorrect");
    assert.equal(answerAllParts(failed, "correct", start + 1000).grammar, undefined);
    answerAllParts(task("same-text", " Я КУПИЛА книгу! "), "correct", start + 2000);
    assert.equal(stat().status, "needs practice");
    addAnswer([1], [rule], "A2", {practiceId: "same-text", sentence: failed.sentence});
    assert.equal(stat().attemptsNumber, 2);
    answerAllParts(task("new-text"), "correct", start + 3000);
    assert.equal(stat().status, "learned");
});

test("grammar hints and revealed answers do not count as independent mastery", () => {
    answerAllParts(task("error"), "incorrect");
    answerAllParts(task("hinted"), "correct", start + 1000, {grammarHint: true});
    assert.equal(stat().status, "needs practice");
    recordTranslationOutcome(task("revealed"), {grammar: "seen"}, {assisted: true, now: start + 2000});
    assert.equal(skill().status, "needs practice");
    answerAllParts(task("fresh"), "correct", start + 3000);
    assert.equal(skill().status, "learned");
});

test("an uncertain retry can be resolved but a completed check cannot be restored from cache", () => {
    const exercise = task("retry");
    recordTranslationShown(exercise, start);
    answerAllParts(exercise, "uncertain");
    assert.equal(canUseTranslationExercise(exercise), true);
    answerAllParts(exercise, "correct", start + 1000);
    assert.equal(canUseTranslationExercise(exercise), false);
    assert.equal(stat().attemptsNumber, 1);
    assert.equal(stat().status, "learned");
    assert.equal(canUseTranslationExercise(task("prefetched"), undefined, {now: start + DAY}), false);
    assert.equal(canUseTranslationExercise(task("manual"), undefined, {fixedRule: rule, now: start + DAY}), true);
});

test("completed grammar stays available only when explicitly selected, and due words can fill an empty grammar queue", () => {
    answerAllParts(task("learn"), "correct");
    assert.equal(pick(start + 40 * DAY), null);
    assert.equal(pick(start + 40 * DAY, {fixedRule: rule}).rule, rule);
    mergeVocabularyWords([{word: "bag", definition: "a container", mistakeCount: 1}]);
    const selected = pick(start + 40 * DAY);
    assert.equal(selected.focus, "word");
    assert.equal(canUseTranslationExercise({...selected, id: "cached-word"}, undefined,
        {rulePool: [rule], now: start + 40 * DAY}), true);
    assert.equal(canUseTranslationExercise({focus: "grammar", rule}, undefined,
        {rulePool: [rule], now: start + 40 * DAY, knownWords: []}), false);
});

test("old local stages and score-only devices migrate to the same flow without changing answer counts", () => {
    const oldError = {id: "old-error", at: start, outcome: "incorrect", sentence: "Перше."};
    const oldCorrect = {id: "old-correct", at: start + 1000, outcome: "correct", sentence: "Друге."};
    localStorage.setItem("goodlang_translation_practice_v1", JSON.stringify({grammar: {
        [rule]: {stage: 4, dueAt: start + 30 * DAY, history: [oldError, oldCorrect]},
    }}));
    localStorage.setItem("answers_data", JSON.stringify([
        {id: "old-score-error", rule, score: 0, date: new Date(start + 10).toISOString()},
        {id: "old-score-correct", rule, score: 100, date: new Date(start + 1010).toISOString()},
    ]));
    assert.equal(skill().history.length, 2);
    assert.equal(skill().dueAt, null);
    assert.equal(stat().status, "in progress");
    assert.equal(stat().attemptsNumber, 2);
    localStorage.removeItem("goodlang_translation_practice_v1");
    assert.equal(getGrammarMasteries()[rule].status, "in progress");
    assert.equal(pick(start + DAY).rule, rule);
});

test("sync retains sentence and assistance metadata even if an older server omits them", async () => {
    answerAllParts(task("error"), "incorrect");
    answerAllParts(task("hinted"), "correct", start + 1000, {grammarHint: true});
    globalThis.grammarSyncStub = async ({answers}) => ({isSuccess: true,
        answers: answers.map(({id, rule, score, level, date}) => ({id, rule, score, level, date})),
        serverTime: new Date(start + 2000).toISOString()});
    await syncWithServer();
    const saved = getAnswers().find((item) => item.practiceId === "hinted");
    assert.equal(saved.assisted, true);
    assert.equal(saved.sentence, task("hinted").sentence);
    localStorage.removeItem("goodlang_translation_practice_v1");
    assert.equal(stat().status, "needs practice");
});

test("a fresh device rebuilds the one-review cycle from synchronized answers", async () => {
    answerAllParts(task("initial-error"), "incorrect", start - 1000);
    answerAllParts(task("first"), "correct");
    answerAllParts(task("review"), "correct", start + 14 * DAY);
    const remote = getAnswers();
    localStorage.removeItem("answers_data");
    localStorage.removeItem("goodlang_translation_practice_v1");
    globalThis.grammarSyncStub = async () => ({isSuccess: true, answers: remote,
        serverTime: new Date(start + 14 * DAY).toISOString()});
    await syncWithServer();
    assert.equal(skill().dueAt, null);
    assert.equal(stat().status, "learned");
    assert.equal(stat().attemptsNumber, 3);
    assert.equal(skill().reviewedAt, start + 14 * DAY);
    assert.equal(pick(start + 100 * DAY), null);
});

test("an in-flight sync does not erase a new grammar answer", async () => {
    answerAllParts(task("error"), "incorrect");
    globalThis.grammarSyncStub = async () => {
        answerAllParts(task("during-sync"), "correct", start + 1000);
        return {isSuccess: true, answers: [], serverTime: new Date(start + 2000).toISOString()};
    };
    await syncWithServer();
    assert.equal(getAnswers().length, 2);
    assert.equal(stat().status, "learned");
});

test("reclassified C1 rules retain old B2 attempts, mastery and review history", () => {
    const moved = ["CLEFT_SENTENCES", "THIRD_CONDITIONAL_VARIATIONS"];
    for (const rule of moved) {
        addAnswer([0], [rule], "B2", {practiceId: `legacy-${rule}`, sentence: "A previous exercise.", now: start});
    }
    const answersBefore = JSON.stringify(getAnswers());
    const masteriesBefore = getGrammarMasteries();
    const rows = getAllStatistics();
    assert.equal(rows.length, 90);
    for (const rule of moved) {
        const row = rows.find((row) => row.rule === rule);
        assert.equal(row.level, "C1");
        assert.equal(row.attemptsNumber, 1);
        assert.equal(row.accuracy, 0);
        assert.equal(row.status, "needs practice");
        assert.deepEqual(row.mastery, masteriesBefore[rule]);
        assert.equal(chooseTranslationTargets({rulePool: moved, fixedRule: rule, now: start}).rule, rule);
    }
    const inferred = inferUserLevel();
    assert.equal(inferred.levels.find((item) => item.level === "C1").attempts, 2);
    assert.equal(inferred.levels.find((item) => item.level === "B2").attempts, 0);
    assert.equal(JSON.stringify(getAnswers()), answersBefore);
});
