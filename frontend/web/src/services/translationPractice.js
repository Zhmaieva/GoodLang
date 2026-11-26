import {getLocalVocabularyWords, recordObservedVocabulary, recordVocabularyPracticeOutcome} from "./vocabularyService.js";
import {isVocabularyArticle} from "../../../../shared/vocabularyWords.mjs";

const STORAGE_KEY = "goodlang_translation_practice_v1";
const DAY = 86400000;
const INTERVALS = [1, 3, 7, 14, 30];
const MIX = ["review", "consolidate", "review", "new", "review", "review", "consolidate", "review", "new", "review"];
const LEVELS = ["A1", "A2", "B1", "B2"];
const wordId = (word, meaning) => `${word}:${meaning}`;

const WORDS = [
    ["A1", "home", "the place where you live"],
    ["A1", "bread", "food made from flour and baked"],
    ["A1", "water", "the liquid you drink"],
    ["A1", "key", "an object for opening a lock"],
    ["A1", "bus", "a road vehicle for passengers"],
    ["A1", "shop", "a place that sells things"],
    ["A1", "bag", "a container for carrying things"],
    ["A1", "phone", "a device for calling someone"],
    ["A1", "buy", "get something by paying for it"],
    ["A1", "need", "require something"],
    ["A1", "wait", "stay until something happens"],
    ["A1", "book", "a printed or digital work you read"],
    ["A1", "open", "move something so it is no longer closed"],
    ["A1", "help", "make something easier for someone"],
    ["A2", "lose", "be unable to find something you had"],
    ["A2", "borrow", "use something that you will give back"],
    ["A2", "umbrella", "something you hold to keep rain off"],
    ["A2", "receipt", "proof that a payment was made"],
    ["A2", "bill", "a request for payment"],
    ["A2", "book", "reserve a place or service in advance"],
    ["A2", "cancel", "decide that a planned event or booking will not happen"],
    ["A2", "turn on", "make a light or device start working"],
    ["A2", "pick up", "collect someone or something from a place"],
    ["A2", "run out of", "use up the supply of something"],
    ["A2", "miss", "fail to catch a bus or train"],
    ["A2", "lend", "let someone use something and get it back later"],
    ["B1", "reschedule", "arrange for an event to happen at a different time"],
    ["B1", "refund", "money returned for a purchase"],
    ["B1", "charge", "ask someone to pay a price or fee"],
    ["B1", "charge", "put electrical energy into a battery"],
    ["B1", "put off", "delay doing something"],
    ["B1", "sort out", "resolve a practical problem"],
    ["B1", "drop off", "take someone or something to a place and leave them there"],
    ["B1", "make up for", "do something to compensate for a problem"],
    ["B2", "work around", "find a way to deal with a practical obstacle"],
    ["B2", "follow up", "contact someone again after an earlier interaction"],
    ["B2", "rule out", "decide that something is impossible or unsuitable"],
    ["B2", "take over", "begin doing a task or job previously done by someone else"],
    ["B2", "fall through", "fail to happen as planned"],
    ["B2", "hold up", "cause a delay"],
].map(([level, word, meaning]) => ({ id: wordId(word, meaning), level, word, meaning }));

const empty = () => ({ grammar: {}, vocabulary: {}, recent: [], position: 0, nextFocus: "grammar" });

export function readTranslationPractice() {
    try {
        return { ...empty(), ...JSON.parse(localStorage.getItem(STORAGE_KEY)) };
    } catch {
        return empty();
    }
}

function savePractice(state) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
        // The current exercise remains usable if local storage is unavailable.
    }
}

export function recordTranslationShown({ id, focus = "grammar", rule, target, sentence }, now = Date.now()) {
    const state = readTranslationPractice();
    const existing = state.recent.find((item) => item.id === id);
    if (existing) return existing.help;
    state.recent = [...state.recent, {
        id, focus, rule: focus === "grammar" ? rule : null,
        targetId: focus === "word" ? target.id : null, sentence, shownAt: now,
    }].slice(-16);
    state.position += 1;
    state.nextFocus = focus === "grammar" ? "word" : "grammar";
    savePractice(state);
}

export function canUseTranslationExercise(exercise, state = readTranslationPractice()) {
    if (!["grammar", "word"].includes(exercise?.focus)) return false;
    if (exercise.focus === "word" && isVocabularyArticle(exercise.target?.word)) return false;
    const shown = state.recent.find(({ id }) => id === exercise.id);
    return shown ? state.recent.at(-1)?.id === exercise.id
        : exercise.focus === (state.nextFocus || "grammar");
}

export function recordTranslationHelp(id, help) {
    const state = readTranslationPractice();
    const shown = state.recent.find((item) => item.id === id);
    if (!shown) return;
    shown.help = help;
    savePractice(state);
}

function updateSkill(previous, attempt) {
    const { outcome, assisted, at, sentence } = attempt;
    const history = [...(previous?.history || []), attempt].slice(-16);
    const currentStage = previous?.stage ?? 0;
    const prior = previous?.lastIndependent;
    const distinctReview = !prior || (at - prior.at >= DAY && prior.sentence !== sentence);
    let stage = currentStage;
    let dueAt = previous?.dueAt ?? at;
    let lastIndependent = prior;
    if (!assisted && outcome === "incorrect") {
        stage = Math.max(0, currentStage - 1);
        dueAt = at;
        lastIndependent = attempt;
    }
    if (!assisted && outcome === "correct" && (distinctReview || prior?.outcome === "incorrect")) {
        dueAt = at + INTERVALS[Math.max(0, currentStage - (distinctReview ? 0 : 1))] * DAY;
        if (distinctReview) stage = Math.min(currentStage + 1, INTERVALS.length - 1);
        lastIndependent = attempt;
    }
    if (assisted && outcome === "seen") dueAt = Math.max(dueAt, at + DAY);
    return { stage, dueAt, lastIndependent, history };
}

export function recordTranslationOutcome(task, result, {
    assisted = false, wordHint = false, now = Date.now(), locale = "uk-UA",
} = {}) {
    const state = readTranslationPractice();
    const updated = {};
    if (task.focus === "word" && result.word) {
        const observed = result.usedWords?.find((item) => item.word === task.target.word);
        const item = recordVocabularyPracticeOutcome(task, result.word, {assisted: assisted || wordHint, now, locale,
            translation: observed?.translation, recordId: observed?.recordId});
        if (item) {
            state.vocabulary[task.target.id] = {
                ...item.mastery, stage: item.mastery.successfulUses, target: task.target,
                history: item.usageHistory.slice(-16).map((entry) => ({
                    ...entry, at: Date.parse(entry.occurredAt),
                })),
            };
            updated.word = true;
        }
    }
    const observedWords = (result.usedWords || []).filter((item) => task.focus !== "word" || item.word !== task.target.word);
    if (observedWords.length) {
        recordObservedVocabulary(task, observedWords, {assisted, now, locale});
        updated.vocabulary = true;
    }
    const entries = task.focus === "word" ? [] : [["grammar", state.grammar, task.rule, result.grammar]];
    for (const [kind, records, key, outcome] of entries) {
        if (!outcome || records[key]?.history.some(({ id, outcome: saved }) => id === task.id && saved !== "uncertain")) continue;
        records[key] = updateSkill(records[key], {
            id: task.id,
            at: now,
            sentence: task.sentence,
            outcome,
            assisted: assisted || (kind === "word" && wordHint),
        });
        updated[kind] = true;
    }
    if (!assisted) {
        for (const item of result.otherWords ?? []) {
            const matching = WORDS.find(({ word, meaning }) => word === item.word && meaning === item.meaning);
            const target = matching ?? { id: wordId(item.word, item.meaning), word: item.word, meaning: item.meaning, level: task.level };
            const previous = state.vocabulary[target.id];
            if (previous?.history.some(({ id }) => id === task.id)) continue;
            const observation = recordVocabularyPracticeOutcome({...task, target},
                item.kind === "word_fit" ? "incorrect" : "untested", {now, targeted: false, locale});
            if (observation) state.vocabulary[target.id] = {
                ...observation.mastery, stage: observation.mastery.successfulUses, target,
                history: observation.usageHistory.slice(-16).map((entry) => ({...entry, at: Date.parse(entry.occurredAt)})),
            };
        }
    }
    savePractice(state);
    return updated;
}

export function chooseTranslationTargets({
    state = readTranslationPractice(), rulePool, fixedRule, grammarStats = [],
    knownWords = getLocalVocabularyWords(), level = "A1", previous = "", excluded = [], now = Date.now(), random = Math.random,
}) {
    const focus = state.nextFocus === "word" ? "word" : "grammar";
    const recent = state.recent.slice(-6);
    const recentWords = new Set(state.recent.filter(({ targetId }) => targetId).slice(-3).map(({ targetId }) => targetId));
    const recentRules = new Set(state.recent.filter(({ rule }) => rule).slice(-3).map(({ rule }) => rule));
    const afterBreak = state.recent.length > 0 && now - state.recent.at(-1).shownAt > 30 * DAY;
    const struggling = [...recent]
        .filter(({ rule, targetId }) => [state.grammar[rule], state.vocabulary[targetId]]
            .some((skill) => skill?.lastIndependent?.outcome === "incorrect" && skill.lastIndependent.at >= now - 7 * DAY))
        .length >= 2;
    const slot = MIX[state.position % MIX.length] ?? "review";
    const intent = afterBreak || (struggling && slot === "new") ? "consolidate" : slot;
    const status = (skill) => {
        if (!skill) return "new";
        if (!skill.lastIndependent && !skill.history.some((attempt) => attempt.outcome === "seen")) return "new";
        if (skill.dueAt > now) return "consolidate";
        return "review";
    };
    const order = intent === "new" ? ["new", "review", "consolidate"]
        : intent === "consolidate" ? ["consolidate", "review", "new"] : ["review", "consolidate", "new"];
    const pick = (items) => items[Math.floor(random() * items.length)];
    const recentSentences = [...new Set([previous, ...state.recent.slice(-4).reverse().map(({ sentence }) => sentence)].filter(Boolean))];
    const select = (items, skills) => {
        const candidates = items.map((item) => ({
            ...item,
            priority: 3 * order.indexOf(item.category) + Number(skills[item.key]?.dueAt > now)
                - Number(intent === "review" && item.weak && item.category === "review"),
        })).sort((a, b) => a.priority - b.priority);
        const best = candidates.filter(({ priority }) => priority === candidates[0]?.priority);
        return pick(best.slice(0, 12));
    };
    if (focus === "grammar") {
        const stats = new Map(grammarStats.map((item) => [item.rule, item]));
        const grammar = rulePool.map((rule) => {
            const skill = state.grammar[rule];
            const stat = stats.get(rule);
            const category = skill ? status(skill) : !stat?.attemptsNumber ? "new"
                : stat.accuracy < 70 ? "review" : "consolidate";
            return { key: rule, rule, category, weak: skill?.lastIndependent?.outcome === "incorrect" || category === "review" };
        });
        const rules = fixedRule
            ? grammar.filter(({ rule }) => rule === fixedRule)
            : grammar.filter(({ rule }) => !recentRules.has(rule));
        const candidates = rules.length ? rules : grammar;
        const eligible = candidates.filter(({ rule }) =>
            !excluded.some((item) => item.focus === "grammar" && item.rule === rule));
        const selected = select(eligible.length ? eligible : candidates, state.grammar);
        return selected ? { focus, rule: selected.rule, target: null, reason: selected.category, recentSentences } : null;
    }
    const baseLevel = Math.max(0, LEVELS.indexOf(level));
    const solidVocabulary = knownWords.filter(({mastery}) => mastery?.status === "learned");
    const supportedLevel = LEVELS.findLastIndex((candidate) =>
        solidVocabulary.filter((word) => word.level === candidate).length >= 3);
    const lexicalLevel = struggling || afterBreak ? Math.max(0, baseLevel - 1)
        : Math.max(baseLevel, Math.min(baseLevel + 1, supportedLevel + 1));
    const learnedTargets = Object.values(state.vocabulary)
        .filter((skill) => skill.target && skill.lastIndependent)
        .map((skill) => skill.target);
    const savedTargets = knownWords.filter((word) => word.meaning?.trim()).map((word) => ({
        id: word.senseId || wordId(word.word, word.definition || word.meaning), word: word.word,
        meaning: word.definition || word.meaning, level: word.level,
    }));
    const allowed = [...new Map([...WORDS, ...learnedTargets, ...savedTargets].map((word) => [word.id, word])).values()]
        .filter((word) => !isVocabularyArticle(word.word) && LEVELS.indexOf(word.level) <= lexicalLevel);
    const profile = new Map(knownWords.flatMap((word) => [word.senseId || word.word, ...(word.identityAliases || [])]
        .map((key) => [key, word])));
    const vocabularySkills = {};
    const lexical = allowed.map((target) => {
        const unambiguous = WORDS.filter(({ word }) => word === target.word).length === 1;
        const priorWord = profile.get(target.id) || (unambiguous && profile.get(target.word));
        const skill = priorWord?.mastery;
        if (skill) vocabularySkills[target.id] = skill;
        const category = skill?.dueAt > now ? "consolidate"
            : skill?.dueAt !== null && skill?.dueAt !== undefined ? "review" : "new";
        const weak = skill?.lastIndependent?.outcome === "incorrect";
        return { key: target.id, target, category, weak };
    }).filter(({ target }) => !excluded.some((item) => item.focus === "word" && item.target.id === target.id));
    const ready = lexical.filter(({target}) => !(vocabularySkills[target.id]?.dueAt > now));
    // Extra practice is possible if every available word is waiting. It never advances mastery early.
    const available = ready.length ? ready : lexical;
    const fresh = available.filter(({ target }) => !recentWords.has(target.id));
    const selected = select(fresh.length ? fresh : available, vocabularySkills);
    return selected ? { focus, rule: null, target: selected.target, reason: selected.category, recentSentences } : null;
}
