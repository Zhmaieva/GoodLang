import assert from "node:assert/strict";
import test from "node:test";
import {getVocabularyMastery, mergeVocabularyHistory} from "./vocabularyMastery.mjs";

const DAY = 86400000;
const start = Date.UTC(2026, 10, 1);
const attempt = (id, days, overrides = {}) => ({
    id, occurredAt: new Date(start + days * DAY).toISOString(), sentence: `Sentence ${id}`,
    outcome: "correct", assisted: false, targeted: true, ...overrides,
});
const mastery = (usageHistory) => getVocabularyMastery({usageHistory});

test("confirmed use cannot be replaced by a neutral observation when a repaired target merges with its old record", () => {
    const confirmed = {id: "overslept", outcome: "correct", targeted: true, assisted: false,
        sentence: "Я проспал.", occurredAt: "2026-11-29T12:00:00.000Z"};
    for (const neutral of ["untested", "uncertain"]) {
        const result = getVocabularyMastery({usageHistory: [confirmed, {...confirmed, outcome: neutral}]});
        assert.equal(result.status, "learned");
        assert.equal(result.successfulUses, 1);
    }
});

test("unassessed words stay in progress regardless of their old saved status", () => {
    for (const usageHistory of [[], [attempt("incidental", 0, {targeted: false})],
        [attempt("neutral", 0, {outcome: "untested"})],
        [attempt("uncertain", 0, {outcome: "uncertain"})],
        [attempt("revealed", 0, {outcome: "seen", assisted: true})],
        [attempt("hinted-error", 0, {outcome: "incorrect", assisted: true})],
    ]) {
        const result = getVocabularyMastery({usageHistory, status: "needsPractice", displayStatus: "needsPractice"});
        assert.equal(result.status, "inProgress");
        assert.equal(result.dueAt, null);
    }
});

test("confirmed errors and recorded legacy mistakes require practice until one correct use", () => {
    const wrong = mastery([attempt("word-error", 0, {outcome: "incorrect", targeted: false})]);
    assert.equal(wrong.status, "needsPractice");
    assert.equal(wrong.dueAt, start);
    for (const record of [{mistakeCount: 1}, {previousMistakes: 1},
        {lastMistakeAt: new Date(start).toISOString()}]) {
        assert.equal(getVocabularyMastery(record).status, "needsPractice");
        const learned = getVocabularyMastery({...record, usageHistory: [attempt("correct", 1)]});
        assert.equal(learned.status, "learned");
        assert.equal(learned.dueAt, start + 15 * DAY);
    }
    assert.equal(getVocabularyMastery({mistakeCount: 0, previousMistakes: 0, lastMistakeAt: null}).status, "inProgress");
    assert.equal(getVocabularyMastery({lastMistakeAt: "invalid"}).status, "inProgress");
});

test("one correct answer learns the word and one review exactly fourteen days later completes the cycle", () => {
    const history = [attempt("error", 0, {outcome: "incorrect"}), attempt("first", 0.25)];
    const learned = mastery(history);
    assert.equal(learned.status, "learned");
    assert.equal(learned.successfulUses, 1);
    assert.equal(learned.learnedAt, start + 0.25 * DAY);
    assert.equal(learned.dueAt, start + 14.25 * DAY);
    assert.equal(learned.reviewedAt, null);
    history.push(attempt("early", 1), attempt("one-ms-early", 14.25 - 1 / DAY));
    assert.deepEqual(mastery(history), learned);
    history.push(attempt("final-review", 14.25));
    const completed = mastery(history);
    assert.equal(completed.status, "learned");
    assert.equal(completed.successfulUses, 2);
    assert.equal(completed.learnedAt, learned.learnedAt);
    assert.equal(completed.reviewedAt, start + 14.25 * DAY);
    assert.equal(completed.reviewStep, 1);
    assert.equal(completed.dueAt, null);
    history.push(attempt("later-use", 30), attempt("much-later-use", 365));
    assert.deepEqual(mastery(history), completed);
});

test("a first confirmed correct use without earlier mistakes also marks a word learned", () => {
    const result = mastery([attempt("first", 0)]);
    assert.equal(result.status, "learned");
    assert.equal(result.successfulUses, 1);
    assert.equal(result.learnedAt, start);
    assert.equal(result.dueAt, start + 14 * DAY);
});

test("correction needs a new sentence and repeated sentences or duplicate checks cannot complete the review", () => {
    const error = attempt("error", 0, {outcome: "incorrect", sentence: "Я купив хліб."});
    const repeated = [error, attempt("same-error-sentence", 1, {sentence: " я КУПИВ хліб! "})];
    assert.equal(mastery(repeated).status, "needsPractice");
    const first = attempt("first", 2, {sentence: "Я купив яблука."});
    repeated.push(first, first, attempt("same-correct-sentence", 16, {sentence: "Я КУПИВ яблука?"}));
    assert.equal(mastery(repeated).status, "learned");
    assert.equal(mastery(repeated).successfulUses, 1);
    assert.equal(mastery(repeated).dueAt, start + 16 * DAY);
    repeated.push(attempt("new-sentence", 16));
    assert.equal(mastery(repeated).dueAt, null);
    assert.equal(mastery([...repeated, ...repeated]).successfulUses, 2);
    assert.equal(mergeVocabularyHistory([error, first], [error, first]).length, 2);
});

test("hints, revealed answers, synonyms and uncertain assessments neither complete nor reset the cycle", () => {
    const initial = mastery([attempt("first", 0)]);
    const history = [attempt("first", 0), attempt("hint", 14, {assisted: true}),
        attempt("hinted-error", 15, {assisted: true, outcome: "incorrect"}),
        attempt("reveal", 16, {outcome: "seen", assisted: true}),
        attempt("synonym", 17, {outcome: "untested"}), attempt("unclear", 18, {outcome: "uncertain"})];
    assert.deepEqual(mastery(history), initial);
});

test("unassessed or old aggregate successes do not substitute for a confirmed use of a sense", () => {
    assert.equal(mastery([attempt("unassessed", 0, {targeted: false})]).successfulUses, 0);
    assert.equal(getVocabularyMastery({attempts: 100, correctCount: 100, correctStreak: 100,
        usageHistory: [{correct: true, occurredAt: new Date(start).toISOString()}]}).status, "inProgress");
});

test("a real word error restarts the cycle both before and after the final review", () => {
    for (const previous of [[attempt("first", 0)], [attempt("first", 0), attempt("review", 14)]]) {
        const history = [...previous, attempt("new-error", 20, {outcome: "incorrect"})];
        const failed = mastery(history);
        assert.equal(failed.status, "needsPractice");
        assert.equal(failed.successfulUses, 0);
        assert.equal(failed.learnedAt, null);
        assert.equal(failed.reviewedAt, null);
        assert.equal(failed.dueAt, start + 20 * DAY);
        history.push(attempt("corrected", 20.25));
        assert.equal(mastery(history).status, "learned");
        assert.equal(mastery(history).learnedAt, start + 20.25 * DAY);
        assert.equal(mastery(history).dueAt, start + 34.25 * DAY);
        history.push(attempt("new-final-review", 34.25));
        assert.equal(mastery(history).dueAt, null);
        assert.equal(mastery(history).reviewedAt, start + 34.25 * DAY);
    }
});

test("an overdue word retains learned status and a late successful review ends its cycle", () => {
    const history = [attempt("first", 0)];
    assert.equal(mastery(history).status, "learned");
    assert.equal(mastery(history).dueAt, start + 14 * DAY);
    history.push(attempt("late-review", 32));
    assert.equal(mastery(history).status, "learned");
    assert.equal(mastery(history).reviewedAt, start + 32 * DAY);
    assert.equal(mastery(history).dueAt, null);
    history.push(attempt("year-later", 365));
    assert.equal(mastery(history).dueAt, null);
});

test("old three-use and recurring-review histories are reinterpreted without changing their events or counts", () => {
    const record = {attempts: 6, correctCount: 6, status: "learned", mastery: {version: 2, dueAt: start + 85 * DAY},
        usageHistory: [attempt("first", 0), attempt("second", 1), attempt("third", 4),
            attempt("old-review-7", 11), attempt("old-review-14", 25), attempt("old-review-30", 55)]};
    const original = structuredClone(record);
    const result = getVocabularyMastery(record);
    assert.equal(result.version, 3);
    assert.equal(result.status, "learned");
    assert.equal(result.learnedAt, start);
    assert.equal(result.reviewedAt, start + 25 * DAY);
    assert.equal(result.dueAt, null);
    assert.equal(result.successfulUses, 2);
    assert.deepEqual(record, original);
    const previouslyWeak = getVocabularyMastery({status: "needsPractice", usageHistory: [
        attempt("old-error", 0, {outcome: "incorrect"}), attempt("old-correct", 1)]});
    assert.equal(previouslyWeak.status, "learned");
    assert.equal(previouslyWeak.dueAt, start + 15 * DAY);
});

test("merging device histories preserves the completed review and later errors", () => {
    const firstDevice = [attempt("first", 0)];
    const secondDevice = [attempt("first", 0), attempt("review", 14)];
    const completed = mergeVocabularyHistory(secondDevice, firstDevice);
    assert.equal(mastery(completed).dueAt, null);
    assert.equal(mastery(completed).reviewedAt, start + 14 * DAY);
    const error = [attempt("error", 15, {outcome: "incorrect"})];
    const merged = mergeVocabularyHistory(completed, error, firstDevice);
    assert.equal(mastery(merged).status, "needsPractice");
    assert.equal(mastery(merged).dueAt, start + 15 * DAY);
    assert.deepEqual(mastery(mergeVocabularyHistory(firstDevice, error, completed)), mastery(merged));
});

test("uncertain retries cannot move completed evidence to a later date or remove assistance", () => {
    const first = attempt("first", 0);
    const merged = mergeVocabularyHistory([first], [{...first, outcome: "uncertain", occurredAt: new Date(start + DAY).toISOString()}]);
    assert.equal(merged[0].occurredAt, first.occurredAt);
    const hinted = mergeVocabularyHistory([{...first, assisted: true}], [first]);
    assert.equal(mastery(hinted).successfulUses, 0);
});
