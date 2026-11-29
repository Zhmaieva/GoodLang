import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {beforeEach, test} from "node:test";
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
const {addAnswer, getAnswers, getAllStatistics, getLearnedRulesCount, inferUserLevel, syncWithServer} =
    await import(dataUrl(source + "\n//# sourceURL=goodlang-dataService-under-test.js"));

const DAY = 86400000;
const start = Date.now();
const rule = "PAST_SIMPLE";
const task = (id, sentence = `Речення ${id}`) => ({id, focus: "grammar", rule, level: "A2", sentence});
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

function answer(exercise, outcome, now = start, options = {}) {
    const recorded = recordTranslationOutcome(exercise, {meaning: outcome, grammar: outcome}, {now, ...options});
    if (recorded.grammar && ["correct", "incorrect"].includes(outcome)) {
        addAnswer([Number(outcome === "correct")], [rule], "A2", {practiceId: exercise.id,
            sentence: exercise.sentence, assisted: options.assisted || options.grammarHint || false, now});
    }
    return recorded;
}

test("on table records an article mistake in analytics and the queue while the relative clause stays learned", async () => {
    addAnswer([1], ["ARTICLES"], "A1", {practiceId: "old-articles", sentence: "Це книжка.", now: start - 28 * DAY});
    assert.equal(getAllStatistics().find(({rule}) => rule === "ARTICLES").status, "learned");
    const exercise = {id: "book-on-table", focus: "grammar", rule: "RELATIVE_CLAUSES", level: "B1",
        sentence: "Візьми книжку, яка лежить на столі."};
    const assessment = {meaning: "correct", grammar: "correct", otherGrammar: [{rule: "ARTICLES", outcome: "incorrect",
        fragment: "on table", correction: "on the table"}]};
    const recorded = recordTranslationOutcome(exercise, assessment, {now: start});
    assert.equal(recorded.grammar, true);
    assert.deepEqual(recorded.otherGrammar, ["ARTICLES"]);
    const articles = getAllStatistics().find(({rule}) => rule === "ARTICLES");
    const relative = getAllStatistics().find(({rule}) => rule === exercise.rule);
    assert.equal(articles.status, "needs practice");
    assert.equal(articles.attemptsNumber, 2);
    assert.ok(articles.accuracy < 100);
    assert.equal(articles.lastAttemptDate, new Date(start).toISOString());
    assert.equal(relative.status, "learned");
    assert.equal(relative.accuracy, 100);
    assert.equal(relative.attemptsNumber, 1);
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
    recordTranslationOutcome({id: "new-article-use", focus: "grammar", rule: "ARTICLES", level: "A1", sentence: "Постав чашку на стіл."},
        {meaning: "correct", grammar: "correct"}, {now: start + 3000});
    const learned = getAllStatistics().find(({rule}) => rule === "ARTICLES");
    assert.equal(learned.status, "learned");
    assert.equal(learned.mastery.dueAt, start + 3000 + 14 * DAY);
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
    assert.equal(row.status, "learned");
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
    assert.equal(stat().mastery.dueAt, start + 14 * DAY);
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
    assert.equal(stat().status, "learned");
    assert.equal(stat().attemptsNumber, 1);
    assert.equal(stat().mastery.dueAt, start + 14 * DAY);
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
    answer(task("error"), "incorrect");
    assert.equal(stat().status, "needs practice");
    assert.equal(pick().reason, "review");
    answer(task("correct"), "correct", start + 1000);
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
    answer(task("first"), "correct");
    assert.equal(pick(start + 14 * DAY - 1), null);
    assert.equal(pick(start + 14 * DAY).rule, rule);
    assert.equal(pick(start + 32 * DAY).rule, rule);
    assert.equal(stat().status, "learned");
    answer(task("late-review"), "correct", start + 32 * DAY);
    assert.equal(skill().reviewedAt, start + 32 * DAY);
    for (const day of [32, 60, 365]) assert.equal(pick(start + day * DAY), null);
    assert.equal(getLearnedRulesCount(), 1);
});

test("new errors reset a learned rule even when its historical accuracy stays high", () => {
    for (let index = 0; index < 20; index++) answer(task(`correct-${index}`), "correct", start + index * 1000);
    answer(task("new-error"), "incorrect", start + DAY);
    assert.equal(stat().accuracy > 90, true);
    assert.equal(stat().status, "needs practice");
    assert.equal(getLearnedRulesCount(), 0);
    assert.equal(pick(start + DAY).rule, rule);
    answer(task("fixed"), "correct", start + DAY + 1000);
    assert.equal(stat().status, "learned");
    assert.equal(skill().dueAt, start + 15 * DAY + 1000);
});

test("a corrected checked sentence and duplicate checks cannot grant Learned or extra attempts", () => {
    const failed = task("error", "Я купила книгу.");
    answer(failed, "incorrect");
    assert.equal(answer(failed, "correct", start + 1000).grammar, undefined);
    answer(task("same-text", " Я КУПИЛА книгу! "), "correct", start + 2000);
    assert.equal(stat().status, "needs practice");
    addAnswer([1], [rule], "A2", {practiceId: "same-text", sentence: failed.sentence});
    assert.equal(stat().attemptsNumber, 2);
    answer(task("new-text"), "correct", start + 3000);
    assert.equal(stat().status, "learned");
});

test("grammar hints and revealed answers do not count as independent mastery", () => {
    answer(task("error"), "incorrect");
    answer(task("hinted"), "correct", start + 1000, {grammarHint: true});
    assert.equal(stat().status, "needs practice");
    recordTranslationOutcome(task("revealed"), {grammar: "seen"}, {assisted: true, now: start + 2000});
    assert.equal(skill().status, "needs practice");
    answer(task("fresh"), "correct", start + 3000);
    assert.equal(skill().status, "learned");
});

test("an uncertain retry can be resolved but a completed check cannot be restored from cache", () => {
    const exercise = task("retry");
    recordTranslationShown(exercise, start);
    answer(exercise, "uncertain");
    assert.equal(canUseTranslationExercise(exercise), true);
    answer(exercise, "correct", start + 1000);
    assert.equal(canUseTranslationExercise(exercise), false);
    assert.equal(stat().attemptsNumber, 1);
    assert.equal(stat().status, "learned");
    assert.equal(canUseTranslationExercise(task("prefetched"), undefined, {now: start + DAY}), false);
    assert.equal(canUseTranslationExercise(task("manual"), undefined, {fixedRule: rule, now: start + DAY}), true);
});

test("completed grammar stays available only when explicitly selected, and due words can fill an empty grammar queue", () => {
    answer(task("learn"), "correct");
    answer(task("review"), "correct", start + 14 * DAY);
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
    assert.equal(skill().dueAt, start + 1000 + 14 * DAY);
    assert.equal(stat().status, "learned");
    assert.equal(stat().attemptsNumber, 2);
    localStorage.removeItem("goodlang_translation_practice_v1");
    assert.equal(getGrammarMasteries()[rule].status, "learned");
    assert.equal(pick(start + DAY), null);
});

test("sync retains sentence and assistance metadata even if an older server omits them", async () => {
    answer(task("error"), "incorrect");
    answer(task("hinted"), "correct", start + 1000, {grammarHint: true});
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
    answer(task("first"), "correct");
    answer(task("review"), "correct", start + 14 * DAY);
    const remote = getAnswers();
    localStorage.removeItem("answers_data");
    localStorage.removeItem("goodlang_translation_practice_v1");
    globalThis.grammarSyncStub = async () => ({isSuccess: true, answers: remote,
        serverTime: new Date(start + 14 * DAY).toISOString()});
    await syncWithServer();
    assert.equal(skill().dueAt, null);
    assert.equal(stat().status, "learned");
    assert.equal(stat().attemptsNumber, 2);
    assert.equal(pick(start + 100 * DAY), null);
});

test("an in-flight sync does not erase a new grammar answer", async () => {
    answer(task("error"), "incorrect");
    globalThis.grammarSyncStub = async () => {
        answer(task("during-sync"), "correct", start + 1000);
        return {isSuccess: true, answers: [], serverTime: new Date(start + 2000).toISOString()};
    };
    await syncWithServer();
    assert.equal(getAnswers().length, 2);
    assert.equal(stat().status, "learned");
});
