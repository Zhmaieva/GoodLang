import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import {
    canUseTranslationExercise, chooseTranslationTargets, readTranslationPractice, recordTranslationOutcome, recordTranslationShown,
    requestTranslationExercise,
} from "../src/services/translationPractice.js";

import {getLocalVocabularyWords, mergeVocabularyWords} from "../src/services/vocabularyService.js";
import {vocabularyLevelMetadata} from "../../../shared/vocabularyLevels.mjs";

const DAY = 86400000;
const now = 50 * DAY;

beforeEach(() => {
    const values = new Map();
    globalThis.localStorage = {
        getItem: (key) => values.get(key) ?? null,
        setItem: (key, value) => values.set(key, value),
        removeItem: (key) => values.delete(key),
    };
    globalThis.window = {localStorage: globalThis.localStorage};
});

const target = { id: "book:reserve", word: "book", meaning: "reserve", level: "A2" };
const task = { id: "one", focus: "word", rule: null, target, sentence: "Я забронював столик." };

test("word exercises update only vocabulary and duplicate submissions do not add mastery", () => {
    recordTranslationOutcome(task, { grammar: "incorrect", word: "correct" }, { now });
    recordTranslationOutcome(task, { grammar: "correct", word: "correct" }, { now });
    const state = readTranslationPractice();
    assert.deepEqual(state.grammar, {});
    assert.equal(state.vocabulary[target.id].lastIndependent.outcome, "correct");
    assert.equal(state.vocabulary[target.id].dueAt, now + 14 * DAY);
    assert.equal(state.vocabulary[target.id].history.length, 1);
});

test("one correct use schedules a single review after fourteen days and early uses do not postpone it", () => {
    recordTranslationOutcome(task, {grammar: "correct", word: "correct"}, {now});
    assert.equal(readTranslationPractice().vocabulary[target.id].status, "learned");
    assert.equal(readTranslationPractice().vocabulary[target.id].dueAt, now + 14 * DAY);
    recordTranslationOutcome({...task, id: "two"}, {grammar: "correct", word: "correct"}, {now: now + DAY});
    recordTranslationOutcome({...task, id: "early", sentence: "Я забронював квиток."},
        {grammar: "correct", word: "correct"}, {now: now + 2 * DAY});
    assert.equal(readTranslationPractice().vocabulary[target.id].stage, 1);
    assert.equal(readTranslationPractice().vocabulary[target.id].dueAt, now + 14 * DAY);
    recordTranslationOutcome({...task, id: "final-review", sentence: "Я забронював номер."},
        {grammar: "correct", word: "correct"}, {now: now + 14 * DAY});
    assert.equal(readTranslationPractice().vocabulary[target.id].stage, 2);
    assert.equal(readTranslationPractice().vocabulary[target.id].dueAt, null);
});

test("an alternative or a revealed answer is not independent evidence about an unused target", () => {
    recordTranslationOutcome(task, { grammar: "untested", word: "untested" }, { now });
    const otherSense = { ...target, id: "book:reading", meaning: "reading" };
    recordTranslationOutcome({ ...task, id: "reveal", target: otherSense }, { grammar: "seen", word: "seen" },
        { now, assisted: true });
    const state = readTranslationPractice();
    assert.equal(state.vocabulary[target.id].lastIndependent, undefined);
    assert.equal(state.vocabulary[otherSense.id].lastIndependent, undefined);
    assert.deepEqual(state.grammar, {});
    assert.equal(Object.keys(state.vocabulary).length, 2);
});

function seedMistakes() {
    mergeVocabularyWords([
        {...target, senseId: target.id, mistakeCount: 1},
        {word: "bag", senseId: "bag:container", meaning: "a container", level: "A1", mistakeCount: 1},
    ]);
}

test("generation replaces the bad sleep target before showing the exercise and overslept updates that same record", async () => {
    mergeVocabularyWords([{word: "sleep", definition: "oversleep; sleep longer than intended", attempts: 1, mistakeCount: 1}]);
    recordTranslationShown({id: "grammar-before-word", focus: "grammar", rule: "PAST_SIMPLE", sentence: "Інше речення."}, now);
    const corrected = {id: "oversleep:sleep longer than intended", word: "oversleep", meaning: "sleep longer than intended",
        translation: "проспать", level: "B1"};
    const result = await requestTranslationExercise({rulePool: ["PAST_SIMPLE"], locale: "ru-RU", now}, async (practice) => {
        assert.equal(practice.target.word, "sleep");
        return {allowed: true, textToTranslate: "Я проспал.", exercise: {id: "new-oversleep", focus: "word", target: corrected,
            examples: ["I overslept."], targetUses: [{word: "oversleep", fragment: "overslept"}]}};
    });
    assert.equal(getLocalVocabularyWords()[0].word, "oversleep");
    assert.equal(getLocalVocabularyWords()[0].attempts, 1);
    const exercise = {...result.exercise, sentence: result.textToTranslate};
    recordTranslationShown(exercise, now);
    recordTranslationOutcome(exercise, {meaning: "correct", word: "correct"}, {locale: "ru-RU", now: now + 1000});
    assert.equal(getLocalVocabularyWords().length, 1);
    assert.equal(getLocalVocabularyWords()[0].status, "learned");
    assert.equal(getLocalVocabularyWords()[0].attempts, 2);
});

test("a repaired sense already demonstrated correctly is not immediately tested again", async () => {
    mergeVocabularyWords([{word: "sleep", definition: "oversleep; sleep longer than intended", mistakeCount: 1}]);
    const previous = {id: "previous-correct", focus: "grammar", rule: "PAST_SIMPLE", sentence: "Я проспал."};
    recordTranslationShown(previous, now);
    recordTranslationOutcome(previous, {meaning: "correct", grammar: "correct", usedWords: [
        {word: "oversleep", meaning: "sleep longer than intended", translation: "проспать", level: "B1"},
    ]}, {now});
    const calls = [];
    const result = await requestTranslationExercise({rulePool: ["PAST_SIMPLE", "WAS_WERE"], locale: "ru-RU", now,
        random: () => 0}, async (practice) => {
        calls.push(practice.focus);
        if (practice.focus === "word") return {allowed: true, exercise: {focus: "word", target: {
            word: "oversleep", meaning: "sleep longer than intended", translation: "проспать", level: "B1",
        }}};
        return {allowed: true, exercise: practice};
    });
    assert.deepEqual(calls, ["word", "grammar"]);
    assert.equal(result.exercise.focus, "grammar");
    assert.equal(getLocalVocabularyWords()[0].status, "learned");
});

test("a queued word's earlier source sentences are avoided even after they leave the global recent list", () => {
    mergeVocabularyWords([{word: "oversleep", definition: "sleep longer than intended", mistakeCount: 1,
        usageHistory: [{id: "older-error", outcome: "incorrect", targeted: true, assisted: false,
            sentence: "Я проспал.", occurredAt: new Date(now - 2 * DAY).toISOString()}]}]);
    recordTranslationShown({id: "previous-grammar", focus: "grammar", rule: "PAST_SIMPLE", sentence: "Інше речення."}, now);
    const selected = chooseTranslationTargets({rulePool: ["PAST_SIMPLE"], now});
    assert.equal(selected.focus, "word");
    assert.ok(selected.recentSentences.includes("Я проспал."));
});

test("rejected vocabulary senses defer without blocking grammar or advancing learner results", async () => {
    mergeVocabularyWords([
        {word: "on the go", meaning: "intended: on the way / по дороге", mistakeCount: 1},
        {word: "stay long", meaning: "stay late or remain longer than expected", mistakeCount: 1},
        {word: "exit", meaning: "entrance; place where people go in", mistakeCount: 1},
    ]);
    recordTranslationShown({id: "last-grammar", focus: "grammar", rule: "PAST_SIMPLE", sentence: "Перше."}, now);
    const before = getLocalVocabularyWords();
    const settings = {rulePool: ["PAST_SIMPLE", "WAS_WERE"], knownWords: before, now, random: () => 0};
    const calls = [];
    const result = await requestTranslationExercise(settings, async (practice) => {
        calls.push(practice);
        if (practice.focus === "word") throw Object.assign(new Error("Quality check rejected this sense."), {code: "AI_PRACTICE_PAIR"});
        return {allowed: true, exercise: practice, textToTranslate: "Поезд опоздал."};
    });
    assert.deepEqual(calls.map((item) => item.focus), ["word", "word", "grammar"]);
    assert.equal(result.exercise.focus, "grammar");
    assert.deepEqual(getLocalVocabularyWords(), before);
    assert.equal(readTranslationPractice().position, 1);
    assert.deepEqual(readTranslationPractice().grammar, {});
    const saved = readTranslationPractice().generationDeferrals;
    assert.equal(Object.keys(saved).length, 2);
    assert.equal(saved[calls[0].target.id], now + 15 * 60 * 1000);
});

test("a single rejected vocabulary target falls back to grammar until its retry delay expires", async () => {
    mergeVocabularyWords([{word: "on the go", meaning: "intended: on the way", mistakeCount: 1}]);
    recordTranslationShown({id: "previous", focus: "grammar", rule: "PAST_SIMPLE", sentence: "Перше."}, now);
    const settings = {rulePool: ["PAST_SIMPLE"], now, random: () => 0};
    const result = await requestTranslationExercise(settings, async (practice) => {
        if (practice.focus === "word") throw Object.assign(new Error("Unnatural example."), {code: "AI_PRACTICE_PAIR"});
        return practice;
    });
    assert.equal(result.focus, "grammar");
    assert.equal(chooseTranslationTargets({...settings, now: now + 1}).focus, "grammar");
    assert.equal(chooseTranslationTargets({...settings, now: now + 15 * 60 * 1000}).focus, "word");
});

test("provider or network failures are not treated as invalid words or hidden behind fallback tasks", async () => {
    seedMistakes();
    recordTranslationShown({id: "previous", focus: "grammar", rule: "PAST_SIMPLE", sentence: "Перше."}, now);
    const failure = Object.assign(new Error("Provider unavailable."), {code: "AI_AUTHENTICATION_FAILED"});
    let calls = 0;
    await assert.rejects(requestTranslationExercise({rulePool: ["PAST_SIMPLE"], now}, async () => {
        calls += 1;
        throw failure;
    }), failure);
    assert.equal(calls, 1);
    assert.deepEqual(readTranslationPractice().generationDeferrals, {});
});

test("grammar quality retries stay within the chosen pool and an empty queue retains its own status", async () => {
    const calls = [];
    const result = await requestTranslationExercise({rulePool: ["PAST_SIMPLE", "WAS_WERE"], now, random: () => 0}, async (practice) => {
        calls.push(practice.rule);
        if (calls.length === 1) throw Object.assign(new Error("Repeated sentence."), {code: "AI_PRACTICE_PAIR"});
        return practice;
    });
    assert.deepEqual(calls, ["PAST_SIMPLE", "WAS_WERE"]);
    assert.equal(result.rule, "WAS_WERE");
    await assert.rejects(requestTranslationExercise({rulePool: [], now}, () => assert.fail("No request expected")),
        {code: "PRACTICE_QUEUE_EMPTY"});
});

test("shown exercises alternate grammar and due words, with retries staying on the same focus", () => {
    seedMistakes();
    const settings = { rulePool: ["PAST_SIMPLE"], fixedRule: "PAST_SIMPLE", level: "A2", now, random: () => 0 };
    const first = chooseTranslationTargets(settings);
    assert.equal(first.focus, "grammar");
    assert.equal(first.rule, "PAST_SIMPLE");
    assert.equal(first.target, null);
    assert.deepEqual(chooseTranslationTargets(settings), first);
    recordTranslationShown({ ...first, id: "seen", sentence: "Недавнє речення." }, now);
    const next = chooseTranslationTargets(settings);
    assert.equal(next.focus, "word");
    assert.equal(next.rule, null);
    assert.ok(next.target.word);
    assert.deepEqual(next.recentSentences, ["Недавнє речення."]);
    const replacement = chooseTranslationTargets({ ...settings, excluded: [next] });
    assert.equal(replacement.focus, "word");
    assert.notEqual(replacement.target.id, next.target.id);
    recordTranslationShown({ ...next, id: "word", sentence: "Словникове речення." }, now);
    assert.equal(chooseTranslationTargets(settings).focus, "grammar");
    recordTranslationShown({ ...next, id: "word", sentence: "Словникове речення." }, now);
    assert.equal(readTranslationPractice().position, 2);
    assert.equal(chooseTranslationTargets(settings).focus, "grammar");
});

test("grammar exercises do not record a hidden word target", () => {
    recordTranslationOutcome({id: "grammar", focus: "grammar", rule: "PRESENT_PERFECT", target: null,
        sentence: "Я загубив ключі."}, {grammar: "correct", word: "incorrect"}, {now});
    const state = readTranslationPractice();
    assert.equal(state.grammar.PRESENT_PERFECT.lastIndependent.outcome, "correct");
    assert.deepEqual(state.vocabulary, {});
});

test("the current cached exercise resumes, but stale exercises cannot break alternation", () => {
    seedMistakes();
    const settings = {rulePool: ["PAST_SIMPLE"], now, random: () => 0};
    const first = {...chooseTranslationTargets(settings), id: "first", sentence: "Перше."};
    assert.equal(canUseTranslationExercise(first), true);
    recordTranslationShown(first, now);
    assert.equal(canUseTranslationExercise(first), true);
    assert.equal(canUseTranslationExercise({...first, id: "stale"}), false);
    const word = {...chooseTranslationTargets(settings), id: "word", sentence: "Друге."};
    assert.equal(canUseTranslationExercise(word), true);
    recordTranslationShown(word, now);
    assert.equal(canUseTranslationExercise(first), false);
});

test("repeated Mixed Conditional mistakes leave three other rules before another attempt", () => {
    seedMistakes();
    const mixed = "MIXED_CONDITIONALS";
    const alternatives = ["CLEFT_SENTENCES", "HAD_BETTER", "WOULD_RATHER_PREFER"];
    const settings = { rulePool: [mixed, ...alternatives], level: "B2", now, random: () => 0 };
    for (let round = 0; round < 2; round += 1) {
        const selected = chooseTranslationTargets({ ...settings, fixedRule: mixed });
        const task = { ...selected, id: `error-${round}`, sentence: `Mixed Conditional ${round}` };
        recordTranslationShown(task, now);
        recordTranslationOutcome(task, { grammar: "incorrect", word: "correct" }, { now });
        for (let index = 0; index < 3; index += 1) {
            const word = chooseTranslationTargets(settings);
            assert.equal(word.focus, "word");
            recordTranslationShown({...word, id: `word-${round}-${index}`, sentence: `Word ${round}-${index}`}, now);
            const other = chooseTranslationTargets(settings);
            assert.notEqual(other.rule, mixed);
            recordTranslationShown({ ...other, id: `other-${round}-${index}`, sentence: `Other ${round}-${index}` }, now);
        }
        const word = chooseTranslationTargets(settings);
        recordTranslationShown({...word, id: `word-${round}-last`, sentence: `Last word ${round}`}, now);
        assert.equal(chooseTranslationTargets(settings).rule, mixed);
    }
});

const wordTurn = () => ({...readTranslationPractice(), nextFocus: "word"});
const pickWord = (at = now, extra = {}) => chooseTranslationTargets({
    state: wordTurn(), rulePool: ["PAST_SIMPLE"], now: at, random: () => 0, ...extra,
});
const grammarTask = (id) => ({id, focus: "grammar", rule: "PAST_SIMPLE", level: "A2", sentence: `Речення ${id}`});
const breadUse = {word: "bread", meaning: "food made from flour", translation: "хліб", level: "A1"};

test("done it in place of booking queues the missing phrase once, preserves grammar, and learns it on a new correct use", () => {
    const exercise = {...grammarTask("vague-booking"), rule: "MIXED_CONDITIONALS",
        sentence: "Если бы я раньше записался, сейчас бы уже был у врача."};
    const missing = {word: "book an appointment", meaning: "arrange a time to see a doctor", kind: "omission",
        sourceFragment: "записался", fragment: "done it"};
    const assessment = {meaning: "incorrect", grammar: "correct", otherWords: [missing]};
    recordTranslationShown(exercise, now);
    recordTranslationOutcome(exercise, assessment, {now});
    recordTranslationOutcome(exercise, assessment, {now: now + 1000});
    const word = getLocalVocabularyWords().find((item) => item.word === missing.word);
    assert.equal(word.status, "needsPractice");
    assert.equal(word.previousMistakes, 1);
    assert.equal(word.attempts, 1);
    assert.equal(readTranslationPractice().grammar[exercise.rule].status, "learned");
    assert.equal(readTranslationPractice().grammar[exercise.rule].history[0].outcome, "correct");
    assert.equal(pickWord().target.word, missing.word);
    assert.equal(getLocalVocabularyWords().some(({word}) => word === "do it"), false);

    recordTranslationOutcome({...grammarTask("booking-fixed"), sentence: "Я вже записався на завтра."},
        {meaning: "correct", grammar: "correct", usedWords: [{word: missing.word, meaning: missing.meaning,
            translation: "записатися до лікаря", level: "A2"}]}, {now: now + 2000});
    const learned = getLocalVocabularyWords().find((item) => item.word === missing.word);
    assert.equal(learned.status, "learned");
    assert.equal(learned.mastery.dueAt, now + 2000 + 14 * DAY);
});

test("completely omitted content enters Needs practice, while a stylistic suggestion alone does not", () => {
    recordTranslationOutcome({...grammarTask("missing-carefully"), sentence: "Він уважно прочитав інструкцію."},
        {meaning: "incorrect", grammar: "correct", otherWords: [{word: "carefully", meaning: "with close attention",
            kind: "omission", sourceFragment: "уважно"}]}, {now});
    recordTranslationOutcome(grammarTask("valid-paraphrase"), {meaning: "correct", grammar: "correct",
        naturalAnswer: "I booked an appointment.", otherWords: []}, {now});
    const needsPractice = getLocalVocabularyWords().filter(({status}) => status === "needsPractice");
    assert.deepEqual(needsPractice.map(({word}) => word), ["carefully"]);
    assert.equal(pickWord().target.word, "carefully");
});

test("othervise in grammar queues otherwise once, and a correct new sentence learns it", () => {
    const exercise = {...grammarTask("otherwise-spelling"), sentence: "Поспішай, інакше запізнишся."};
    const assessment = {meaning: "correct", grammar: "correct", otherWords: [
        {word: "otherwise", meaning: "if not; in a different situation", kind: "spelling"},
    ]};
    recordTranslationShown(exercise, now);
    recordTranslationOutcome(exercise, assessment, {now});
    recordTranslationOutcome(exercise, assessment, {now: now + 1000});
    const word = getLocalVocabularyWords().find((item) => item.word === "otherwise");
    assert.equal(word.status, "needsPractice");
    assert.equal(word.attempts, 1);
    assert.equal(word.previousMistakes, 1);
    assert.equal(getLocalVocabularyWords().some((item) => item.word === "othervise"), false);
    const selected = pickWord();
    assert.equal(selected.target.word, "otherwise");
    recordTranslationOutcome({...selected, id: "otherwise-repeat", sentence: exercise.sentence},
        {meaning: "correct", word: "correct"}, {now: now + 2000});
    assert.equal(getLocalVocabularyWords().find((item) => item.word === "otherwise").status, "needsPractice");
    recordTranslationOutcome({...selected, id: "otherwise-fixed", sentence: "Одягни куртку, інакше змерзнеш."},
        {meaning: "correct", word: "correct"}, {now: now + 3000});
    const learned = getLocalVocabularyWords().find((item) => item.word === "otherwise");
    assert.equal(learned.status, "learned");
    assert.equal(learned.mastery.dueAt, now + 3000 + 14 * DAY);
});

test("an empty queue keeps serving grammar across consecutive shown exercises", () => {
    for (let index = 0; index < 8; index += 1) {
        const selected = chooseTranslationTargets({rulePool: ["PAST_SIMPLE"], now, random: () => 0});
        assert.equal(selected.focus, "grammar");
        assert.equal(selected.target, null);
        const exercise = {...selected, id: `empty-${index}`};
        assert.equal(canUseTranslationExercise(exercise, undefined, {now}), true);
        recordTranslationShown(exercise, now);
    }
    assert.equal(readTranslationPractice().position, 8);
});

test("a lexical error in grammar enters the queue and one correct use schedules a single fourteen-day review", () => {
    const exercise = grammarTask("lexical-error");
    recordTranslationShown(exercise, now);
    recordTranslationOutcome(exercise, {meaning: "incorrect", grammar: "correct", otherWords: [
        {word: "buy", meaning: "get something by paying", kind: "word_fit"},
    ]}, {now});
    const selected = chooseTranslationTargets({rulePool: ["PAST_SIMPLE"], now, random: () => 0});
    assert.equal(selected.focus, "word");
    assert.equal(selected.target.word, "buy");
    assert.equal(getLocalVocabularyWords()[0].status, "needsPractice");
    const wordExercise = {...selected, id: "buy-correct", sentence: "Я купив яблука."};
    const correctedAt = now + 1000;
    recordTranslationShown(wordExercise, correctedAt);
    recordTranslationOutcome(wordExercise, {meaning: "correct", word: "correct"}, {now: correctedAt});
    assert.equal(getLocalVocabularyWords()[0].status, "learned");
    assert.equal(pickWord(correctedAt + 14 * DAY - 1).focus, "grammar");
    assert.equal(pickWord(correctedAt + 14 * DAY).target.word, "buy");
});

test("grammar mistakes, hints and uncertain vocabulary do not create a word check", () => {
    recordTranslationOutcome(grammarTask("grammar-error"), {grammar: "incorrect", word: "incorrect"}, {now});
    recordTranslationOutcome(grammarTask("hinted"), {grammar: "correct", usedWords: [breadUse]}, {now, assisted: true});
    recordTranslationOutcome(grammarTask("uncertain"), {meaning: "uncertain", grammar: "uncertain",
        usedWords: [{word: "water", meaning: "a liquid"}], otherWords: [{word: "buy", meaning: "purchase", kind: "word_fit"}]}, {now});
    assert.equal(pickWord(now + 40 * DAY).focus, "grammar");
    assert.equal(getLocalVocabularyWords().some(({word}) => ["water", "buy"].includes(word)), false);
});

test("a successful grammar use learns a word and its fourteen-day grammar review removes it from the queue", () => {
    recordTranslationOutcome(grammarTask("bread-first"), {meaning: "correct", grammar: "correct", usedWords: [breadUse]}, {now});
    assert.equal(getLocalVocabularyWords()[0].status, "learned");
    assert.notEqual(pickWord(now + 14 * DAY - 1)?.focus, "word");
    const due = pickWord(now + 14 * DAY);
    assert.equal(due.target.word, "bread");
    const cachedWord = {...due, id: "prefetched-bread"};
    assert.equal(canUseTranslationExercise(cachedWord, wordTurn(), {now: now + 14 * DAY}), true);
    recordTranslationOutcome(grammarTask("bread-early"), {meaning: "correct", grammar: "correct", usedWords: [breadUse]}, {now: now + 1000});
    assert.equal(getLocalVocabularyWords()[0].mastery.dueAt, now + 14 * DAY);
    recordTranslationOutcome(grammarTask("bread-review"), {meaning: "correct", grammar: "incorrect", usedWords: [breadUse]}, {now: now + 14 * DAY});
    assert.equal(canUseTranslationExercise(cachedWord, wordTurn(), {now: now + 14 * DAY}), false);
    assert.equal(getLocalVocabularyWords()[0].status, "learned");
    assert.equal(getLocalVocabularyWords()[0].mastery.reviewedAt, now + 14 * DAY);
    assert.equal(getLocalVocabularyWords()[0].mastery.dueAt, null);
    assert.equal(getLocalVocabularyWords()[0].attempts, 3);
    for (const day of [14, 30, 365]) assert.equal(pickWord(now + day * DAY).focus, "grammar");
});

test("returning after 32 days gives one overdue review and then stops scheduling that word", () => {
    recordTranslationOutcome(grammarTask("learn"), {meaning: "correct", grammar: "correct", usedWords: [breadUse]}, {now});
    const returnedAt = now + 32 * DAY;
    const selected = pickWord(returnedAt);
    assert.equal(selected.target.word, "bread");
    recordTranslationOutcome({...selected, id: "late-review", sentence: "Я печу хліб."}, {meaning: "correct", word: "correct"}, {now: returnedAt});
    assert.equal(getLocalVocabularyWords()[0].status, "learned");
    assert.equal(getLocalVocabularyWords()[0].mastery.reviewedAt, returnedAt);
    assert.equal(getLocalVocabularyWords()[0].mastery.dueAt, null);
    for (const day of [0, 14, 30, 365]) assert.equal(pickWord(returnedAt + day * DAY).focus, "grammar");
});

test("starter words and saved stale vocabulary tasks are rejected even if the old task was shown", () => {
    const home = {id: "old-home", focus: "word", target: {id: "home:place", word: "home", meaning: "the place where you live"}};
    recordTranslationShown(home, now);
    assert.equal(canUseTranslationExercise(home, undefined, {now}), false);
    assert.equal(pickWord().focus, "grammar");
    mergeVocabularyWords([{word: "home", definition: "the place where you live", attempts: 1, correctCount: 1, status: "needsPractice"}]);
    assert.equal(canUseTranslationExercise(home, wordTurn(), {now}), false);
    assert.equal(pickWord().focus, "grammar");
});

test("legacy mistakes without dated events are due; unassessed correct records are not", () => {
    mergeVocabularyWords([{word: "home", meaning: "a place", attempts: 1, correctCount: 1},
        {word: "reschedule", meaning: "arrange another time", ...vocabularyLevelMetadata("B2"), previousMistakes: 1}]);
    const selected = pickWord(now, {level: "A1"});
    assert.equal(selected.target.word, "reschedule");
    assert.equal(selected.target.level, "B2");
    const replacement = pickWord(now, {excluded: [selected]});
    assert.equal(replacement.focus, "grammar");
    assert.equal(readTranslationPractice().position, 0);
});

test("cached exercises follow queue changes without confusing different meanings of the same word", () => {
    recordTranslationOutcome({...task, id: "book-error"}, {word: "incorrect"}, {now});
    const selected = pickWord();
    const wordExercise = {...selected, id: "cached-reserve"};
    assert.equal(canUseTranslationExercise(wordExercise, wordTurn(), {now}), true);
    const otherSense = {...wordExercise, target: {...selected.target, id: "book:reading", meaning: "a work you read"}};
    assert.equal(canUseTranslationExercise(otherSense, wordTurn(), {now}), false);
    const grammar = {...grammarTask("cached-grammar")};
    assert.equal(canUseTranslationExercise(grammar, wordTurn(), {now}), false);
    recordTranslationOutcome({...wordExercise, id: "book-fixed", sentence: "Я забронював номер."}, {word: "correct"}, {now});
    assert.equal(canUseTranslationExercise(wordExercise, wordTurn(), {now}), false);
    assert.equal(canUseTranslationExercise(grammar, wordTurn(), {now}), true);
});

test("a legacy mistake recorded only by its date is still available for a word exercise", () => {
    mergeVocabularyWords([{word: "wait", meaning: "stay until something happens", lastMistakeAt: new Date(now).toISOString()}]);
    assert.equal(getLocalVocabularyWords()[0].status, "needsPractice");
    assert.equal(pickWord().target.word, "wait");
});

test("a completed vocabulary task cannot reopen as a fresh check even while the word remains due", () => {
    recordTranslationShown(task, now);
    recordTranslationOutcome(task, {meaning: "incorrect", word: "incorrect"}, {now});
    assert.equal(getLocalVocabularyWords()[0].attempts, 1);
    assert.equal(canUseTranslationExercise(task, undefined, {now: now + 1000}), false);
    const replacement = {...task, id: "fresh-check"};
    assert.equal(canUseTranslationExercise(replacement, wordTurn(), {now: now + 1000}), true);
});

test("completed grammar checks are not resumed, while an uncertain check remains retryable", () => {
    const first = grammarTask("completed-grammar");
    recordTranslationShown(first, now);
    recordTranslationOutcome(first, {meaning: "correct", grammar: "correct"}, {now});
    assert.equal(canUseTranslationExercise(first, undefined, {now}), false);
    const retry = grammarTask("uncertain-grammar");
    recordTranslationShown(retry, now + 1000);
    recordTranslationOutcome(retry, {meaning: "uncertain", grammar: "uncertain"}, {now: now + 1000});
    assert.equal(canUseTranslationExercise(retry, undefined, {now: now + 1000}), true);
    recordTranslationOutcome(retry, {meaning: "correct", grammar: "correct"}, {now: now + 2000});
    assert.equal(canUseTranslationExercise(retry, undefined, {now: now + 2000}), false);
});

test("a fresh accepted on-the-bus check increments attempts from one to two across a stale sync", () => {
    const bus = {word: "on the bus", id: "on the bus:in or travelling by a bus",
        meaning: "in or travelling by a bus", level: "A2"};
    const original = {...grammarTask("original-bus-error"), focus: "word", target: bus};
    recordTranslationShown(original, now);
    recordTranslationOutcome(original, {meaning: "incorrect", word: "incorrect"}, {now});
    const stale = getLocalVocabularyWords();
    assert.equal(stale[0].attempts, 1);
    assert.equal(canUseTranslationExercise(original, undefined, {now: now + 1000}), false);
    const exercise = {...pickWord(now + 1000), id: "fresh-bus-check",
        sentence: "Я сейчас в автобусе, немного задержусь."};
    assert.equal(exercise.target.word, "on the bus");
    recordTranslationShown(exercise, now + 1000);
    const accepted = {meaning: "correct", word: "correct", usedWords: [
        {word: bus.word, meaning: bus.meaning, translation: "в автобусе; на автобусе", level: "A2"},
    ]};
    recordTranslationOutcome(exercise, accepted, {locale: "ru-RU", now: now + 2000});
    recordTranslationOutcome(exercise, accepted, {locale: "ru-RU", now: now + 3000});
    mergeVocabularyWords(stale, "ru-RU");
    const words = getLocalVocabularyWords("ru-RU");
    assert.equal(words.length, 1);
    assert.equal(words[0].attempts, 2);
    assert.equal(words[0].correctCount, 1);
    assert.equal(words[0].mastery.successfulUses, 1);
    assert.equal(words[0].status, "learned");
    assert.equal(canUseTranslationExercise(exercise, undefined, {now: now + 3000}), false);
});

test("a grammar correction closes a lexical mistake, and its one follow-up can also happen in grammar", () => {
    const buy = {word: "buy", meaning: "get something by paying", translation: "купити", level: "A1"};
    recordTranslationOutcome(grammarTask("buy-error"), {meaning: "incorrect", grammar: "correct",
        otherWords: [{...buy, kind: "word_fit"}]}, {now});
    assert.equal(pickWord().target.word, "buy");
    const correctedAt = now + 1000;
    recordTranslationOutcome(grammarTask("buy-correct"), {meaning: "correct", grammar: "correct", usedWords: [buy]}, {now: correctedAt});
    assert.equal(getLocalVocabularyWords()[0].status, "learned");
    assert.equal(getLocalVocabularyWords()[0].attempts, 2);
    assert.equal(pickWord(correctedAt + 14 * DAY - 1).focus, "grammar");
    assert.equal(pickWord(correctedAt + 14 * DAY).target.word, "buy");
    recordTranslationOutcome(grammarTask("buy-review"), {meaning: "correct", grammar: "correct", usedWords: [buy]}, {now: correctedAt + 14 * DAY});
    recordTranslationOutcome(grammarTask("buy-later-use"), {meaning: "correct", grammar: "correct", usedWords: [buy]}, {now: correctedAt + 365 * DAY});
    assert.equal(getLocalVocabularyWords()[0].mastery.dueAt, null);
    assert.equal(getLocalVocabularyWords()[0].attempts, 4);
    assert.notEqual(pickWord(correctedAt + 365 * DAY)?.focus, "word");
});
