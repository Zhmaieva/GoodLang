import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {beforeEach, test} from "node:test";
import {GrammarRule} from "../src/utils/rules.js";
import {chooseTranslationTargets, canUseTranslationExercise, readTranslationPractice,
    recordTranslationShown, recordTranslationOutcome, requestTranslationExercise} from "../src/services/translationPractice.js";
import {getLocalVocabularyWords} from "../src/services/vocabularyService.js";
import {createTrainingTaskPrefetch} from "../src/services/trainingTaskPrefetch.js";
import {hasUnusedTargetPhrasalVerb, vocabularyExerciseInstruction} from "../src/services/phrasalVerbPractice.js";

const catalogue = JSON.parse(await readFile(new URL("../../../shared/phrasalVerbs.json", import.meta.url), "utf8"));
const DAY = 86400000;
const now = Date.now();
const settings = (extra = {}) => ({phrasalVerbs: catalogue, rulePool: ["PAST_SIMPLE", "WAS_WERE", "ARTICLES", "LETS"],
    now, random: () => 0, ...extra});
const shownGrammar = () => recordTranslationShown({id: "visible-grammar", focus: "grammar", rule: "PAST_SIMPLE",
    sentence: "Я вчора працювала."}, now);
const exercise = (selected, id, sentence = `Нове речення ${id}.`) => ({...selected, id, sentence});

beforeEach(() => {
    const values = new Map();
    globalThis.localStorage = {getItem: (key) => values.get(key) ?? null,
        setItem: (key, value) => values.set(key, String(value)), removeItem: (key) => values.delete(key)};
    globalThis.window = {localStorage};
});

test("the editable catalogue has 199 distinct bounded expressions and excludes the retired grammar category", () => {
    assert.equal(catalogue.length, 199);
    assert.equal(new Set(catalogue.map(({word}) => word)).size, 199);
    assert.equal(Object.values(GrammarRule).includes("PHRASAL_VERBS_COMMON"), false);
    assert.equal(catalogue.some(({word}) => word === "get it running"), false);
    for (const entry of catalogue) {
        assert.match(entry.word, /^[a-z]+(?: [a-z]+)+$/);
        assert.ok(entry.word.length <= 60);
        assert.ok(entry.meaning.length > 0 && entry.meaning.length <= 160);
        assert.ok([1, 2, 3].includes(entry.priority));
    }
});

test("grammar and catalogue words alternate without inserting untested expressions into Vocabulary", () => {
    const options = settings({phrasalVerbs: catalogue.slice(0, 4)});
    const focuses = [];
    const introduced = [];
    for (let index = 0; index < 8; index += 1) {
        const selected = chooseTranslationTargets(options);
        focuses.push(selected.focus);
        const current = exercise(selected, `alternating-${index}`);
        recordTranslationShown(current, now + index * 1000);
        assert.equal(getLocalVocabularyWords().length, introduced.length);
        if (selected.focus === "word") introduced.push(selected.target.word);
        recordTranslationOutcome(current, {meaning: "correct", [selected.focus === "word" ? "word" : "grammar"]: "correct",
            ...(selected.focus === "grammar" && {grammarChecks: [{rule: selected.rule, variantId: selected.variantId, outcome: "correct"}]})},
            {now: now + index * 1000});
    }
    assert.deepEqual(focuses, ["grammar", "word", "grammar", "word", "grammar", "word", "grammar", "word"]);
    assert.equal(new Set(introduced).size, 4);
    assert.equal(getLocalVocabularyWords().length, 4);
    assert.equal(chooseTranslationTargets({...options, now: now + DAY}).focus, "grammar");
});

test("personal mistakes and due reviews take the word slot before any new phrasal verb", () => {
    shownGrammar();
    const needsPractice = {word: "bag", definition: "a container", mistakeCount: 1};
    const due = {word: "book", definition: "reserve a place", usageHistory: [{id: "known-book", outcome: "correct",
        targeted: true, occurredAt: new Date(now - 14 * DAY).toISOString(), sentence: "Я забронювала столик."}]};
    assert.equal(chooseTranslationTargets(settings({knownWords: [due, needsPractice]})).target.word, "bag");
    assert.equal(chooseTranslationTargets(settings({knownWords: [due]})).target.word, "book");
    assert.equal(chooseTranslationTargets(settings({knownWords: []})).target.word, "get up");
});

test("an expression already known under another definition is not introduced as a duplicate", () => {
    recordTranslationOutcome({id: "known-get-up", focus: "word", sentence: "Я встаю о сьомій.",
        target: {id: "get-up:existing", word: "get up", meaning: "rise from bed"}}, {meaning: "correct", word: "correct"}, {now});
    shownGrammar();
    const selected = chooseTranslationTargets(settings());
    assert.equal(selected.target.word, "wake up");
    assert.equal(selected.reason, "new");
    assert.equal(getLocalVocabularyWords().length, 1);
});

test("an alternative queues the expression and later practice retains its existing record", () => {
    const old = {id: "old-alternative", focus: "word", sentence: "Я встаю о сьомій.",
        target: {id: "get-up:existing", word: "get up", meaning: "rise from bed"}};
    recordTranslationOutcome(old, {meaning: "correct", word: "untested"}, {now});
    assert.equal(getLocalVocabularyWords()[0].status, "needsPractice");
    shownGrammar();
    const selected = chooseTranslationTargets(settings({phrasalVerbs: catalogue.slice(0, 1)}));
    assert.equal(selected.target.id, old.target.id);
    assert.equal(selected.reason, "review");
    recordTranslationOutcome(exercise(selected, "independent-get-up"), {meaning: "correct", word: "correct"}, {now: now + 1000});
    const words = getLocalVocabularyWords();
    assert.equal(words.length, 1);
    assert.equal(words[0].senseId, old.target.id);
    assert.equal(words[0].attempts, 2);
    assert.equal(words[0].status, "learned");
});

test("phrasal exercises request a phrasal verb without revealing the target expression", () => {
    const phrasal = {focus: "word", target: {word: "call off"}};
    const instruction = vocabularyExerciseInstruction(phrasal);
    assert.deepEqual(instruction, ["Використай фразове дієслово.", "Use a phrasal verb."]);
    assert.doesNotMatch(instruction.join(" "), /call off/);
    assert.deepEqual(vocabularyExerciseInstruction({focus: "word", target: {word: "book"}}),
        ["Практика словникового запасу.", "Vocabulary practice."]);
    assert.equal(hasUnusedTargetPhrasalVerb({focus: "grammar", target: phrasal.target},
        {meaning: "correct", word: "untested"}), false);
});

test("cancelled instead of call off queues the target alongside a separate picnic spelling error", () => {
    const target = {id: "call off:cancel a planned event or activity", word: "call off", meaning: "cancel a planned event or activity"};
    const current = {id: "cancelled-picknic", focus: "word", target, sentence: "Ми скасували пікнік."};
    const assessment = {meaning: "correct", word: "untested", wordLevel: "A2", wordTranslation: "скасовувати",
        otherWords: [{word: "picnic", meaning: "an occasion when people eat outdoors", translation: "пікнік", kind: "spelling", level: "A2"}],
        usedGrammar: [{rule: "PAST_SIMPLE", outcome: "correct", fragment: "cancelled"}],
        grammarChecks: [{rule: "PAST_SIMPLE", variantId: "regular", outcome: "correct"}]};
    const recorded = recordTranslationOutcome(current, assessment, {now});
    assert.equal(recorded.queuedPhrasalVerb, true);
    assert.equal(assessment.meaning, "correct");
    assert.equal(assessment.word, "untested");
    const words = getLocalVocabularyWords();
    assert.deepEqual(words.map(({word}) => word).sort(), ["call off", "picnic"]);
    assert.equal(words.find(({word}) => word === "call off").translations["uk-UA"], "скасовувати");
    assert.equal(words.find(({word}) => word === "picnic").translations["uk-UA"], "пікнік");
    for (const word of words) {
        assert.equal(word.status, "needsPractice");
        assert.equal(word.attempts, 1);
    }
    assert.equal(readTranslationPractice().grammar.PAST_SIMPLE.status, "in progress");
    assert.equal(readTranslationPractice().grammar.PAST_SIMPLE.history.length, 1);
    recordTranslationOutcome(current, assessment, {now: now + 1000});
    assert.equal(getLocalVocabularyWords().find(({word}) => word === "call off").attempts, 1);
    recordTranslationOutcome({...current, id: "called-off-correctly", sentence: "Вони скасували зустріч."},
        {meaning: "correct", word: "correct"}, {now: now + 2000});
    const learned = getLocalVocabularyWords().find(({word}) => word === "call off");
    assert.equal(learned.status, "learned");
    assert.equal(learned.attempts, 2);
    assert.equal(learned.mastery.dueAt, now + 2000 + 14 * DAY);
});

test("correct separated phrasal uses, uncertain checks, assistance and ordinary synonyms are not queued as unused phrasal verbs", () => {
    const current = {id: "separated-call-off", focus: "word", target: {id: "call-off:test", word: "call off", meaning: "cancel an event"},
        sentence: "Ми скасували пікнік."};
    assert.equal(hasUnusedTargetPhrasalVerb(current, {meaning: "correct", word: "correct",
        usedWords: [{word: "call off", fragment: "called the picnic off"}]}), false);
    assert.equal(hasUnusedTargetPhrasalVerb(current, {meaning: "incorrect", word: "untested",
        usedWords: [{word: "call off"}]}), false);
    for (const [id, assessment, options] of [
        ["uncertain-phrasal", {meaning: "uncertain", word: "uncertain"}, {}],
        ["revealed-phrasal", {meaning: "correct", word: "seen"}, {assisted: true}],
        ["hinted-phrasal", {meaning: "correct", word: "untested"}, {wordHint: true}],
    ]) {
        const recorded = recordTranslationOutcome({...current, id}, assessment, {now, ...options});
        assert.equal(recorded.queuedPhrasalVerb, undefined);
    }
    assert.equal(getLocalVocabularyWords()[0].status, "inProgress");
    recordTranslationOutcome({id: "ordinary-synonym", focus: "word", target: {id: "book:reserve", word: "book", meaning: "reserve a place"},
        sentence: "Я забронювала столик."}, {meaning: "correct", word: "untested"}, {now});
    assert.equal(getLocalVocabularyWords().find(({word}) => word === "book").status, "inProgress");
});

test("a catalogue error creates Needs practice and a corrected use follows the existing vocabulary review cycle", () => {
    shownGrammar();
    const selected = chooseTranslationTargets(settings());
    recordTranslationOutcome(exercise(selected, "phrasal-error"), {meaning: "incorrect", word: "incorrect"}, {now});
    assert.deepEqual(readTranslationPractice().grammar, {});
    assert.equal(getLocalVocabularyWords()[0].status, "needsPractice");
    assert.equal(chooseTranslationTargets(settings()).target.word, selected.target.word);
    recordTranslationOutcome(exercise(selected, "phrasal-correct"), {meaning: "correct", word: "correct"}, {now: now + 1000});
    recordTranslationOutcome(exercise(selected, "phrasal-correct"), {meaning: "correct", word: "correct"}, {now: now + 2000});
    const word = getLocalVocabularyWords()[0];
    assert.equal(word.status, "learned");
    assert.equal(word.attempts, 2);
    assert.equal(word.mastery.dueAt, now + 1000 + 14 * DAY);
    const review = chooseTranslationTargets(settings({now: now + 1000 + 14 * DAY}));
    assert.equal(review.target.word, selected.target.word);
    assert.equal(review.reason, "review");
});

test("new phrasal tasks can be cached before an answer, while arbitrary or completed targets cannot", () => {
    shownGrammar();
    const options = settings();
    const selected = exercise(chooseTranslationTargets(options), "cached-new-word");
    assert.equal(canUseTranslationExercise(selected, undefined, options), true);
    assert.deepEqual(getLocalVocabularyWords(), []);
    assert.equal(canUseTranslationExercise({...selected, target: {id: "home:place", word: "home", meaning: "a place to live"}},
        undefined, options), false);
    recordTranslationOutcome(selected, {meaning: "correct", word: "correct"}, {now});
    assert.equal(canUseTranslationExercise(selected, undefined, options), false);
    assert.equal(canUseTranslationExercise({id: "retired", focus: "grammar", rule: "PHRASAL_VERBS_COMMON"}, undefined, options), false);
});

test("priority tiers and recent expressions spread introductions across the catalogue", () => {
    shownGrammar();
    const options = settings({phrasalVerbs: [{word: "get up", meaning: "leave bed", priority: 2},
        {word: "wake up", meaning: "stop sleeping", priority: 1}, {word: "turn off", meaning: "stop a device", priority: 1}]});
    const first = chooseTranslationTargets(options);
    assert.equal(first.target.word, "wake up");
    recordTranslationShown(exercise(first, "first-expression"), now);
    recordTranslationShown({id: "another-grammar", focus: "grammar", rule: "WAS_WERE", sentence: "Ми були вдома."}, now);
    assert.equal(chooseTranslationTargets(options).target.word, "turn off");
    const excluded = [{focus: "word", target: first.target}];
    assert.equal(chooseTranslationTargets({...options, excluded}).target.word, "turn off");
});

test("failed catalogue generation defers the expression and still gives grammar a retry", async () => {
    shownGrammar();
    const calls = [];
    const result = await requestTranslationExercise(settings(), async (practice) => {
        calls.push(practice);
        if (practice.focus === "word") throw Object.assign(new Error("Rejected example"), {code: "AI_PRACTICE_PAIR"});
        return {allowed: true, exercise: practice};
    });
    assert.deepEqual(calls.map(({focus}) => focus), ["word", "word", "grammar"]);
    assert.notEqual(calls[0].target.word, calls[1].target.word);
    assert.equal(result.exercise.focus, "grammar");
    assert.equal(readTranslationPractice().generationDeferrals[calls[0].target.id], now + 15 * 60 * 1000);
    assert.deepEqual(getLocalVocabularyWords(), []);
});

test("remaining phrasal verbs can be introduced when grammar is complete and exhausted catalogues stop", async () => {
    const options = settings({rulePool: [], phrasalVerbs: catalogue.slice(0, 1)});
    const selected = chooseTranslationTargets(options);
    assert.equal(selected.focus, "word");
    recordTranslationOutcome(exercise(selected, "last-new-expression"), {meaning: "correct", word: "correct"}, {now});
    assert.equal(chooseTranslationTargets(options), null);
    await assert.rejects(requestTranslationExercise(options, () => assert.fail("No exercise should be generated")),
        {code: "PRACTICE_QUEUE_EMPTY"});
});

test("preparing a catalogue exercise ahead of time creates no vocabulary entry or extra shown exercise", async () => {
    shownGrammar();
    const before = readTranslationPractice();
    const buffer = createTrainingTaskPrefetch();
    let calls = 0;
    await buffer.start({cacheKey: "catalogue-prefetch", afterId: "visible-grammar", load: () => requestTranslationExercise(settings(), async (practice) => {
        calls += 1;
        return {allowed: true, taskType: 0, rules: [], textToTranslate: "Я прокидаюся рано.", exercise: {...practice, id: "ready-expression"}};
    })});
    assert.deepEqual(getLocalVocabularyWords(), []);
    assert.deepEqual(readTranslationPractice(), before);
    const prepared = await buffer.consume("catalogue-prefetch");
    assert.equal(prepared.exercise.focus, "word");
    assert.equal(calls, 1);
});
