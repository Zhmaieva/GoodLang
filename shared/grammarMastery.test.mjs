import assert from "node:assert/strict";
import {test} from "node:test";
import {getGrammarMastery, grammarAnswerMetadata, mergeGrammarHistory, getMissingGrammarAnswers} from "./grammarMastery.mjs";

const DAY = 86400000;
const start = Date.UTC(2026, 10, 1);
const attempt = (id, day, outcome = "correct", extra = {}) => ({
    id, at: start + day * DAY, outcome, sentence: `Sentence ${id}`, ...extra,
});
const mastery = (history) => getGrammarMastery({history});

test("missing score recovery uses only confirmed checks, preserving the original outcome, date and assistance", () => {
    const history = [attempt("correct", 0), attempt("incorrect", 1, "incorrect"),
        attempt("hinted", 2, "correct", {assisted: true}), attempt("uncertain", 3, "uncertain"),
        attempt("alternative", 4, "untested"), attempt("revealed", 5, "seen", {assisted: true})];
    const answers = getMissingGrammarAnswers({rule: "PAST_SIMPLE", level: "A2", history});
    assert.deepEqual(answers.map((item) => item.score), [100, 0, 100]);
    assert.equal(answers[0].date, new Date(start).toISOString());
    assert.equal(answers[0].sentence, "Sentence correct");
    assert.equal(answers[2].assisted, true);
    assert.deepEqual(getMissingGrammarAnswers({rule: "PAST_SIMPLE", history, answers}), []);
});

test("recovery matches old score IDs to their exercises without creating duplicate attempts", () => {
    const history = [attempt("old-error", 0, "incorrect"), attempt("old-success", 1), attempt("missing", 2)];
    const answers = [{id: "old-score-error", score: 0, date: new Date(start + 10).toISOString()},
        {id: "old-score-success", score: 100, date: new Date(start + DAY + 10).toISOString()}];
    const missing = getMissingGrammarAnswers({rule: "PAST_SIMPLE", history, answers});
    assert.equal(missing.length, 1);
    assert.equal(missing[0].practiceId, "missing");
    assert.deepEqual(getMissingGrammarAnswers({rule: "PAST_SIMPLE", history, answers: [...answers, ...missing]}), []);
});

test("a nearby scored exercise with a different known sentence does not hide a missing result", () => {
    const history = [attempt("missing-result", 0)];
    const answers = [{id: "different-exercise", score: 100, sentence: "A different sentence",
        date: new Date(start + 1000).toISOString()}];
    const missing = getMissingGrammarAnswers({rule: "PAST_SIMPLE", history, answers});
    assert.equal(missing.length, 1);
    assert.equal(missing[0].practiceId, "missing-result");
});

test("a first correct answer learns a new rule without scheduling a review", () => {
    const result = mastery([attempt("first", 0)]);
    assert.equal(result.status, "learned");
    assert.equal(result.learnedAt, start);
    assert.equal(result.dueAt, null);
    assert.equal(result.reviewedAt, null);
    assert.equal(result.successfulUses, 1);
    assert.equal(getGrammarMastery().status, "not defined");
});

test("later correct uses never schedule a review for a rule with no mistakes", () => {
    const history = [attempt("first", 0)];
    for (const day of [1, 14, 33, 365]) {
        history.push(attempt(`later-${day}`, day));
        const result = mastery(history);
        assert.equal(result.status, "learned");
        assert.equal(result.dueAt, null);
        assert.equal(result.learnedAt, start);
        assert.equal(result.reviewedAt, null);
        assert.equal(result.successfulUses, 1);
    }
});

test("old review dates are recomputed from actual history without resetting first-pass successes", () => {
    const history = [attempt("first", 0)];
    const old = {version: 1, learnedAt: start, dueAt: start + 14 * DAY, stage: 1, history};
    const result = getGrammarMastery(old);
    assert.equal(result.version, 3);
    assert.equal(result.status, "learned");
    assert.equal(result.dueAt, null);
    assert.deepEqual(result.history, [{...history[0], assisted: false}]);
    const answers = [{id: "old-score", score: 100, date: new Date(start).toISOString()}];
    assert.equal(getGrammarMastery({answers}).dueAt, null);
    assert.equal(getGrammarMastery({answers}).history.length, 1);
    const recovered = getGrammarMastery({version: 1, dueAt: start + 30 * DAY,
        history: [attempt("mistake", -1, "incorrect"), ...history]});
    assert.equal(recovered.dueAt, start + 14 * DAY);
});

test("a mistake needs practice until a correct new sentence, even on the same day", () => {
    const history = [attempt("error", 0, "incorrect")];
    assert.equal(mastery(history).status, "needs practice");
    assert.equal(mastery(history).dueAt, start);
    history.push(attempt("fixed", 0.01));
    assert.equal(mastery(history).status, "learned");
    assert.equal(mastery(history).dueAt, start + 14.01 * DAY);
});

test("correcting a checked exercise or repeating its normalized sentence cannot learn the rule", () => {
    const error = attempt("error", 0, "incorrect", {sentence: "Я купила книгу."});
    const history = [error, {...error, outcome: "correct", at: start + DAY},
        attempt("same-text", 2, "correct", {sentence: " Я КУПИЛА книгу! "})];
    assert.equal(mastery(history).status, "needs practice");
    assert.equal(mastery(history).history.length, 2);
    history.push(attempt("new-text", 2.01));
    assert.equal(mastery(history).status, "learned");
});

test("early correct answers do not postpone or complete the review, and review needs a new sentence", () => {
    const history = [attempt("error", -1, "incorrect"), attempt("first", 0), attempt("early", 2)];
    assert.equal(mastery(history).dueAt, start + 14 * DAY);
    history.push(attempt("repeat-early", 14, "correct", {sentence: "Sentence early"}));
    history.push(attempt("repeat-first", 14, "correct", {sentence: "Sentence first"}));
    assert.equal(mastery(history).reviewedAt, null);
    history.push(attempt("review", 14));
    assert.equal(mastery(history).reviewedAt, start + 14 * DAY);
    assert.equal(mastery(history).dueAt, null);
    assert.equal(mastery(history).status, "learned");
    for (const day of [30, 60, 365]) history.push(attempt(`later-${day}`, day));
    assert.equal(mastery(history).dueAt, null);
    assert.equal(mastery(history).successfulUses, 2);
});

test("returning after 32 days requires one review and no missed reviews accumulate", () => {
    const history = [attempt("error", -1, "incorrect"), attempt("first", 0)];
    assert.equal(mastery(history).status, "learned");
    history.push(attempt("late-review", 32));
    assert.equal(mastery(history).dueAt, null);
    assert.equal(mastery(history).reviewedAt, start + 32 * DAY);
});

test("a new real mistake restarts the cycle before or after the final review", () => {
    for (const cycle of ["first-pass", "recovered", "reviewed"]) {
        const history = [...(cycle === "first-pass" ? [] : [attempt("initial-error", -1, "incorrect")]),
            attempt("first", 0), ...(cycle === "reviewed" ? [attempt("review", 14)] : []),
            attempt("new-error", 20, "incorrect")];
        assert.equal(mastery(history).status, "needs practice");
        assert.equal(mastery(history).learnedAt, null);
        assert.equal(mastery(history).reviewedAt, null);
        history.push(attempt("new-correct", 20.01));
        assert.equal(mastery(history).status, "learned");
        assert.equal(mastery(history).dueAt, start + 34.01 * DAY);
    }
});

test("hints, revealed answers and uncertainty do not learn, reset or finish the cycle", () => {
    const history = [attempt("error", 0, "incorrect"), attempt("hint", 1, "correct", {assisted: true}),
        attempt("reveal", 2, "seen", {assisted: true}), attempt("unknown", 3, "uncertain"),
        attempt("alternative", 4, "untested")];
    assert.equal(mastery(history).status, "needs practice");
    history.push(attempt("reuse-hint", 5, "correct", {sentence: "Sentence hint"}));
    assert.equal(mastery(history).status, "needs practice");
    history.push(attempt("independent", 5));
    history.push(attempt("hinted-review", 19, "correct", {assisted: true}));
    assert.equal(mastery(history).status, "learned");
    assert.equal(mastery(history).dueAt, start + 19 * DAY);
});

test("a confirmed mistake still requires practice when a grammar hint was used", () => {
    const result = mastery([attempt("learn", 0), attempt("hinted-error", 1, "incorrect", {assisted: true})]);
    assert.equal(result.status, "needs practice");
    assert.equal(result.dueAt, start + DAY);
});

test("an uncertain retry can resolve, but a late uncertain response cannot erase a completed check", () => {
    const confirmed = attempt("one", 1);
    const result = mastery([{...confirmed, outcome: "uncertain", at: start}, confirmed,
        {...confirmed, at: start + 2 * DAY, outcome: "uncertain"}]);
    assert.equal(result.learnedAt, start + DAY);
    assert.equal(result.history.length, 1);
});

test("old score-only answers migrate in date order without percentage thresholds", () => {
    const answers = Array.from({length: 10}, (_, index) => ({id: `error-${index}`, score: 0,
        date: new Date(start + index * 1000).toISOString()}));
    answers.push({id: "first-correct", score: 100, date: new Date(start + DAY).toISOString()});
    assert.equal(getGrammarMastery({answers}).status, "learned");
    answers.push({id: "latest-error", score: 0, date: new Date(start + 2 * DAY).toISOString()});
    assert.equal(getGrammarMastery({answers}).status, "needs practice");
});

test("old practice history and scores reconcile the real sentence instead of creating a second attempt", () => {
    const history = [attempt("old-exercise", 0, "incorrect"), attempt("old-retry", 1, "correct",
        {sentence: "Sentence old-exercise"})];
    const answers = [{id: "score-one", date: new Date(start + 10).toISOString(), score: 0},
        {id: "score-two", date: new Date(start + DAY + 10).toISOString(), score: 100}];
    const result = getGrammarMastery({history, answers, stage: 4, dueAt: start + 30 * DAY});
    assert.equal(result.history.length, 2);
    assert.equal(result.status, "needs practice");
    assert.deepEqual(getGrammarMastery({history: result.history, answers}), result);
});

test("a score and its exercise share one result across reloads and stale device sync", () => {
    const history = [attempt("first", 0), attempt("review", 14)];
    const answers = history.map((item, index) => ({id: `score-${index}`, practiceId: item.id,
        sentence: item.sentence, assisted: false, score: 100, date: new Date(item.at).toISOString()}));
    const result = getGrammarMastery({history, answers});
    assert.equal(result.history.length, 2);
    assert.equal(result.dueAt, null);
    assert.deepEqual(getGrammarMastery({answers}), result);
    const more = Array.from({length: 24}, (_, index) => attempt(`extra-${index}`, 15 + index));
    assert.equal(mastery([...history, ...more]).dueAt, null);
});

test("only bounded sentence and assistance metadata are serialized, and malformed history is harmless", () => {
    assert.deepEqual(grammarAnswerMetadata({practiceId: " one ", sentence: " Sentence ", assisted: true,
        status: "learned", secret: "ignored"}), {practiceId: "one", sentence: "Sentence", assisted: true});
    assert.deepEqual(grammarAnswerMetadata({sentence: null, assisted: "true"}), {});
    assert.equal(grammarAnswerMetadata({sentence: "x".repeat(3000)}).sentence.length, 2000);
    assert.deepEqual(mergeGrammarHistory({history: null, answers: [null, {}]}), []);
});
