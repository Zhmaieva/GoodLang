// Generated pure learning logic. Run npm run generate; no browser rendering is bundled.
import {storage as localStorage} from "../services/storage.mjs";

// ../../shared/vocabularyMastery.mjs
var VOCABULARY_MASTERY_VERSION = 3;
var DAY = 864e5;
var REVIEW_INTERVAL = 14 * DAY;
var OUTCOMES = /* @__PURE__ */ new Set(["correct", "incorrect", "untested", "uncertain", "seen"]);
function normalizePracticeSentence(value) {
  return String(value ?? "").toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}
function mergeVocabularyHistory(...histories) {
  const entries = /* @__PURE__ */ new Map();
  for (const history of histories) {
    for (const item of Array.isArray(history) ? history : []) {
      if (!item || typeof item !== "object") continue;
      const time = new Date(item.occurredAt ?? item.at).getTime();
      if (!Number.isFinite(time)) continue;
      const outcome = OUTCOMES.has(item.outcome) ? item.outcome : typeof item.correct === "boolean" ? item.correct ? "correct" : "incorrect" : "uncertain";
      const id = String(item.id ?? `legacy:${time}:${outcome}:${item.sentence ?? ""}`);
      const prior = entries.get(id);
      const latest = prior && (outcome === "uncertain" && prior.outcome !== "uncertain" || ["untested", "seen"].includes(outcome) && ["correct", "incorrect"].includes(prior.outcome)) ? prior : item;
      const resolvedOutcome = latest === prior ? prior.outcome : outcome;
      const assisted = item.assisted === true || prior?.assisted === true;
      entries.set(id, {
        id,
        outcome: resolvedOutcome,
        occurredAt: latest === prior ? prior.occurredAt : new Date(time).toISOString(),
        sentence: String(latest.sentence ?? ""),
        assisted,
        targeted: latest.targeted === true,
        ...!assisted && ["correct", "incorrect"].includes(resolvedOutcome) ? { correct: resolvedOutcome === "correct" } : {}
      });
    }
  }
  return [...entries.values()].sort((a, b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt) || a.id.localeCompare(b.id));
}
function getVocabularyMastery(record = {}) {
  let hadMistake = Number(record.mistakeCount ?? record.previousMistakes) > 0 || Boolean(record.lastMistakeAt && Number.isFinite(new Date(record.lastMistakeAt).getTime()));
  let successfulUses = 0;
  let learnedAt = null;
  let dueAt = null;
  let reviewedAt = null;
  let lastIndependent;
  const sentences = /* @__PURE__ */ new Set();
  for (const attempt of mergeVocabularyHistory(record.usageHistory)) {
    if (attempt.assisted) continue;
    const at = Date.parse(attempt.occurredAt);
    const sentence = normalizePracticeSentence(attempt.sentence);
    if (attempt.outcome === "incorrect") {
      hadMistake = true;
      successfulUses = 0;
      learnedAt = null;
      dueAt = at;
      reviewedAt = null;
      sentences.clear();
      if (sentence) sentences.add(sentence);
      lastIndependent = { outcome: "incorrect", at, sentence: attempt.sentence };
    }
    if (attempt.outcome !== "correct" || !attempt.targeted || !sentence || reviewedAt !== null || sentences.has(sentence) || dueAt !== null && at < dueAt) continue;
    sentences.add(sentence);
    lastIndependent = { outcome: "correct", at, sentence: attempt.sentence };
    successfulUses += 1;
    if (learnedAt === null) {
      learnedAt = at;
      dueAt = at + REVIEW_INTERVAL;
    } else {
      reviewedAt = at;
      dueAt = null;
    }
  }
  return {
    version: VOCABULARY_MASTERY_VERSION,
    status: learnedAt !== null ? "learned" : hadMistake ? "needsPractice" : "inProgress",
    successfulUses,
    learnedAt,
    dueAt,
    reviewedAt,
    reviewStep: reviewedAt !== null ? 1 : 0,
    lastIndependent
  };
}

// ../../shared/vocabularyWords.mjs
function isVocabularyArticle(value) {
  const word = String(value ?? "").trim().toLowerCase().replace(/^[^a-z]+|[^a-z]+$/gi, "");
  return word === "a" || word === "an" || word === "the";
}
function isVocabularyPersonalName(record) {
  if (record?.isPersonalName === true || record?.lexicalCategory === "personal_name") return true;
  const meaning = String(record?.definition || record?.meaning || "").trim().toLowerCase();
  return /^(?:(?:a|an|the)\s+)?(?:female|male|woman'?s|man'?s|girl'?s|boy'?s)\s+(?:(?:given|first|personal)\s+)?name\b/.test(meaning) || /^(?:(?:a|an|the)\s+)?(?:given|first|personal|proper)\s+name\s+(?:for|of|corresponding|used|equivalent)\b/.test(meaning);
}
function isVocabularyExcluded(record) {
  return isVocabularyArticle(record?.word) || isVocabularyPersonalName(record);
}
function getVocabularyTranslation(record, locale = "uk-UA") {
  const translations = record?.translations || {};
  const language = locale.toLowerCase().split("-")[0];
  const value = translations[locale] || translations[language] || Object.entries(translations).find(([key]) => key.toLowerCase().split("-")[0] === language)?.[1];
  return typeof value === "string" ? value.trim() : "";
}

// ../../shared/vocabularyLevels.mjs
var VOCABULARY_LEVEL_VERSION = 1;
var LEVELS = /* @__PURE__ */ new Set(["A1", "A2", "B1", "B2", "C1", "C2"]);
function normalizeVocabularyLevel(value) {
  const level = typeof value === "string" ? value.trim().toUpperCase() : "";
  return LEVELS.has(level) ? level : null;
}
function vocabularyLevelMetadata(value) {
  const level = normalizeVocabularyLevel(value);
  const assessed = level !== null;
  return { level, levelSource: assessed ? "lexical" : null, levelVersion: assessed ? VOCABULARY_LEVEL_VERSION : 0 };
}
function hasVocabularyLevelAssessment(record) {
  return record?.levelSource === "lexical" && record.levelVersion === VOCABULARY_LEVEL_VERSION && normalizeVocabularyLevel(record.level) !== null;
}
function getVocabularyLevelMetadata(record) {
  if (String(record?.word || "").trim().toLowerCase() === "early" && !isVocabularyPersonalName(record)) return vocabularyLevelMetadata("A1");
  return hasVocabularyLevelAssessment(record) ? vocabularyLevelMetadata(record.level) : vocabularyLevelMetadata(void 0);
}
var VOCABULARY_LEVEL_GUIDANCE = `Assign CEFR to the English word or phrase in its specific intended
sense, independently of the exercise's grammar, sentence complexity, learner level, or an old saved level.
Use A1, A2, B1, B2, C1, or C2; return null when the lexical level cannot be established confidently.
Calibration: "early" meaning near the beginning or before the expected time is A1; "be late" meaning arrive after the expected time is A1; "exit" meaning a way out is A2;
"lie" meaning be in a flat position is A2, and meaning be located in a place is B1;
"mean" meaning intend is B1, while meaning express or signify is A2.
Different senses of a headword may have different levels. Proper names do not have a vocabulary CEFR level.
Never substitute the exercise or learner level when the word's level is missing or uncertain.`;

// ../../shared/vocabularyUsage.mjs
var normalize = (value) => String(value ?? "").toLowerCase().replace(/[’‘]/g, "'").trim();
function vocabularyUsageFamily(record = {}) {
  if (normalize(record.word) !== "lie") return null;
  const meaning = normalize(record.definition || record.meaning);
  const position = /\b(flat|horizontal|reclin\w*|located|situated|position|rest|resting)\b|\blie down\b|\blying down\b|\bin bed\b|\bstretched out\b|леж|лягти/.test(meaning);
  const untruth = /\b(untrue|untruth\w*|false\w*|dishonest\w*|deceiv\w*)\b|\bnot\b.*\b(true|truth)\b|\btell\b.*\blie\b|брех|лгать|обман/.test(meaning);
  if (position === untruth) return null;
  return position ? "lie:position" : "lie:untruth";
}
function sameVocabularyUsageFamily(left, right) {
  const family = vocabularyUsageFamily(left);
  return Boolean(family && family === vocabularyUsageFamily(right));
}
function differentVocabularyUsageFamilies(left, right) {
  const a = vocabularyUsageFamily(left);
  const b = vocabularyUsageFamily(right);
  return Boolean(a && b && a !== b);
}
var IRREGULAR_FORMS = {
  be: ["be", "am", "is", "are", "was", "were", "been", "being"],
  have: ["have", "has", "had", "having"],
  do: ["do", "does", "did", "done", "doing"],
  lie: ["lie", "lies", "lay", "lain", "lying", "lied"],
  sleep: ["sleep", "sleeps", "slept", "sleeping"],
  oversleep: ["oversleep", "oversleeps", "overslept", "oversleeping"],
  go: ["go", "goes", "went", "gone", "going"],
  come: ["come", "comes", "came", "coming"],
  get: ["get", "gets", "got", "gotten", "getting"],
  take: ["take", "takes", "took", "taken", "taking"],
  make: ["make", "makes", "made", "making"],
  buy: ["buy", "buys", "bought", "buying"],
  bring: ["bring", "brings", "brought", "bringing"],
  think: ["think", "thinks", "thought", "thinking"],
  say: ["say", "says", "said", "saying"],
  tell: ["tell", "tells", "told", "telling"],
  see: ["see", "sees", "saw", "seen", "seeing"],
  read: ["read", "reads", "reading"],
  write: ["write", "writes", "wrote", "written", "writing"],
  eat: ["eat", "eats", "ate", "eaten", "eating"],
  drink: ["drink", "drinks", "drank", "drunk", "drinking"],
  run: ["run", "runs", "ran", "running"],
  sit: ["sit", "sits", "sat", "sitting"],
  stand: ["stand", "stands", "stood", "standing"],
  leave: ["leave", "leaves", "left", "leaving"],
  find: ["find", "finds", "found", "finding"],
  feel: ["feel", "feels", "felt", "feeling"],
  give: ["give", "gives", "gave", "given", "giving"],
  keep: ["keep", "keeps", "kept", "keeping"],
  know: ["know", "knows", "knew", "known", "knowing"],
  put: ["put", "puts", "putting"],
  wear: ["wear", "wears", "wore", "worn", "wearing"]
};
function vocabularyWordForms(word) {
  const [head, ...tail] = normalize(word).split(/\s+/);
  if (!head) return [];
  const forms2 = IRREGULAR_FORMS[head] || [
    head,
    /[^aeiou]y$/.test(head) ? `${head.slice(0, -1)}ies` : /(?:s|sh|ch|x|z|o)$/.test(head) ? `${head}es` : `${head}s`,
    /[^aeiou]y$/.test(head) ? `${head.slice(0, -1)}ied` : `${head}${head.endsWith("e") ? "d" : "ed"}`,
    head.endsWith("ie") ? `${head.slice(0, -2)}ying` : `${head.replace(/(?<!e)e$/, "")}ing`
  ];
  return forms2.map((form) => [form, ...tail].join(" "));
}
function containsForm(source, form) {
  for (let index = source.indexOf(form); index >= 0; index = source.indexOf(form, index + 1)) {
    if (!/[\p{L}\p{N}'-]/u.test(source[index - 1] || "") && !/[\p{L}\p{N}'-]/u.test(source[index + form.length] || "")) return true;
  }
  return false;
}
function containsVocabularyWord(text, word) {
  const source = normalize(text).replace(/\s+/g, " ");
  return vocabularyWordForms(word).some((form) => containsForm(source, form) || containsForm(source, `${form}'s`));
}

// ../../shared/vocabularyRecords.mjs
var vocabularyRecordKey = (record) => record.senseId || String(record.word ?? "").trim().toLowerCase();
var normalized = (value) => String(value ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
var number = (value) => Math.max(0, Number(value) || 0);
var aliases = (record) => [.../* @__PURE__ */ new Set([vocabularyRecordKey(record), ...record.identityAliases || []])].sort();
var meanings = (record) => new Set([record.definition, record.meaning, ...Object.values(record.translations || {})].map(normalized).filter((value) => value && value !== normalized(record.word)));
function legacyVocabularyTargetCorrection(record = {}) {
  if (normalized(record?.word) !== "sleep" || ![
    "oversleep",
    "oversleep sleep longer than intended",
    "sleep longer than intended"
  ].includes(normalized(record.definition || record.meaning))) return null;
  return {
    id: "oversleep:sleep longer than intended",
    word: "oversleep",
    meaning: "sleep longer than intended",
    translations: { uk: "\u043F\u0440\u043E\u0441\u043F\u0430\u0442\u0438", "uk-UA": "\u043F\u0440\u043E\u0441\u043F\u0430\u0442\u0438", ru: "\u043F\u0440\u043E\u0441\u043F\u0430\u0442\u044C", "ru-RU": "\u043F\u0440\u043E\u0441\u043F\u0430\u0442\u044C" }
  };
}
function repairLegacyVocabularyRecord(record) {
  const target = legacyVocabularyTargetCorrection(record);
  return target ? { ...correctVocabularyRecord(record, target), translations: target.translations } : record;
}
function correctionSources(record) {
  return (Array.isArray(record.targetCorrections) ? record.targetCorrections : []).filter((source) => source && typeof source.word === "string" && typeof source.definition === "string").map((source) => ({ word: source.word, senseId: String(source.senseId || source.word), definition: source.definition }));
}
function correctsRecord(corrected, original) {
  return correctionSources(corrected).some((source) => normalized(source.word) === normalized(original.word) && aliases(original).includes(source.senseId) && meanings(original).has(normalized(source.definition)));
}
function correctVocabularyRecord(record, target, { locale = "uk-UA" } = {}) {
  const word = String(target?.word ?? "").trim().toLowerCase();
  const definition = String(target?.meaning ?? "").trim();
  if (!/^[a-z]+(?:[ '-][a-z]+)*$/.test(word) || word.length > 60 || isVocabularyArticle(word) || !definition || definition.length > 160 || normalized(word) === normalized(record.word)) return null;
  const source = { word: record.word, senseId: vocabularyRecordKey(record), definition: record.definition || record.meaning || "" };
  const senseId = typeof target.id === "string" && target.id ? target.id : `${word}:${definition}`;
  const history = mergeVocabularyHistory(record.usageHistory);
  return {
    ...record,
    word,
    senseId,
    definition,
    meaning: definition,
    translations: target.translation ? { [locale]: target.translation } : {},
    ...Object.hasOwn(target, "levelVersion") ? getVocabularyLevelMetadata(target) : vocabularyLevelMetadata(target.level),
    targetCorrections: [...correctionSources(record), source],
    identityAliases: [.../* @__PURE__ */ new Set([...aliases(record), `${source.word}:${source.definition}`, senseId])].sort(),
    baselineCounts: baselineCounts(record, history),
    usageHistory: history,
    _synced: false
  };
}
function findVocabularyRecord(records, probe) {
  const word = normalized(probe.word);
  const candidates = records.filter((record) => normalized(record.word) === word && !differentVocabularyUsageFamilies(record, probe));
  if (probe.senseId) {
    const exact = candidates.find((record) => aliases(record).includes(probe.senseId));
    if (exact) return exact;
  }
  const values = meanings(probe);
  const matching = candidates.filter((record) => [...meanings(record)].some((value) => values.has(value)));
  if (matching.length === 1) return matching[0];
  const related = candidates.filter((record) => sameVocabularyUsageFamily(record, probe));
  return related.length === 1 ? related[0] : null;
}
function baselineCounts(record, history) {
  if (Array.isArray(record.baselineCounts)) return record.baselineCounts;
  return [{
    key: vocabularyRecordKey(record),
    attempts: Math.max(0, number(record.attempts) - history.filter((entry) => typeof entry.correct === "boolean").length),
    correctCount: Math.max(0, number(record.correctCount) - history.filter((entry) => entry.correct === true).length),
    mistakeCount: Math.max(0, number(record.mistakeCount ?? record.previousMistakes) - history.filter((entry) => entry.correct === false).length)
  }];
}
function mergeRecords(records) {
  const ordered = [...records].sort((a, b) => correctionSources(b).length - correctionSources(a).length || Number(Boolean(b.senseId)) - Number(Boolean(a.senseId)) || vocabularyRecordKey(a).localeCompare(vocabularyRecordKey(b)) || (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0));
  const base = ordered[0];
  const assessed = ordered.filter((record) => normalized(record.word) === normalized(base.word) && hasVocabularyLevelAssessment(record)).sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0))[0];
  const history = mergeVocabularyHistory(...ordered.map((record) => record.usageHistory));
  const baselines = /* @__PURE__ */ new Map();
  for (const record of ordered) {
    for (const counts of baselineCounts(record, mergeVocabularyHistory(record.usageHistory))) {
      const previous = baselines.get(counts.key) || {};
      baselines.set(counts.key, {
        key: counts.key,
        attempts: Math.max(number(previous.attempts), number(counts.attempts)),
        correctCount: Math.max(number(previous.correctCount), number(counts.correctCount)),
        mistakeCount: Math.max(number(previous.mistakeCount), number(counts.mistakeCount))
      });
    }
  }
  const baseline = [...baselines.values()].sort((a, b) => a.key.localeCompare(b.key));
  const count = (key, predicate) => baseline.reduce((sum, entry) => sum + entry[key], 0) + history.filter(predicate).length;
  const latest = (key) => ordered.map((record) => record[key]).filter((value) => Number.isFinite(new Date(value).getTime())).sort((a, b) => new Date(b) - new Date(a))[0];
  return {
    ...Object.assign({}, ...ordered.slice().reverse()),
    word: String(base.word).trim().toLowerCase(),
    senseId: base.senseId || null,
    ...getVocabularyLevelMetadata({ ...base, ...assessed, word: base.word }),
    definition: base.definition || base.meaning || "",
    translations: Object.assign({}, ...ordered.slice().reverse().filter((record) => normalized(record.word) === normalized(base.word)).map((record) => record.translations)),
    targetCorrections: [...new Map(ordered.flatMap(correctionSources).map((source) => [JSON.stringify(source), source])).values()],
    identityAliases: [...new Set(ordered.flatMap(aliases))].sort(),
    baselineCounts: baseline,
    usageHistory: history,
    attempts: count("attempts", (entry) => typeof entry.correct === "boolean"),
    correctCount: count("correctCount", (entry) => entry.correct === true),
    mistakeCount: count("mistakeCount", (entry) => entry.correct === false),
    lastPracticeAt: [latest("lastPracticeAt"), history.at(-1)?.occurredAt].filter(Boolean).sort((a, b) => new Date(b) - new Date(a))[0],
    updatedAt: latest("updatedAt"),
    _synced: ordered.some((record) => record._synced === false) ? false : base._synced
  };
}
function mergeVocabularyRecords(records = []) {
  const groups2 = [];
  const ordered = records.filter((record) => record?.word).map(repairLegacyVocabularyRecord).sort((a, b) => correctionSources(b).length - correctionSources(a).length || Number(Boolean(b.senseId)) - Number(Boolean(a.senseId)));
  for (const record of ordered) {
    const sameWord = groups2.filter((group) => normalized(group.word) === normalized(record.word));
    const recordAliases = new Set(aliases(record));
    const exact = sameWord.find((group) => !differentVocabularyUsageFamilies(group, record) && aliases(group).some((key) => recordAliases.has(key)));
    const matching = groups2.find((group) => correctsRecord(group, record) || correctsRecord(record, group)) || exact || findVocabularyRecord(sameWord, record);
    if (matching) groups2[groups2.indexOf(matching)] = mergeRecords([matching, record]);
    else groups2.push(mergeRecords([record]));
  }
  const seen = /* @__PURE__ */ new Set();
  const duplicateKeys = /* @__PURE__ */ new Set();
  for (const group of groups2) {
    const key = vocabularyRecordKey(group);
    if (seen.has(key)) duplicateKeys.add(key);
    seen.add(key);
  }
  return groups2.map((group) => {
    const family = vocabularyUsageFamily(group);
    return family && duplicateKeys.has(vocabularyRecordKey(group)) ? {
      ...group,
      senseId: family,
      identityAliases: [.../* @__PURE__ */ new Set([...aliases(group), family])].sort()
    } : group;
  });
}

// ../web/src/utils/catalogueLevels.js
var CATALOGUE_LEVEL_FILTERS = [
  { id: "all", label: "All" },
  { id: "beginner", label: "A1\u2013A2" },
  { id: "intermediate", label: "B1\u2013B2" },
  { id: "advanced", label: "C1\u2013C2" }
];
var GROUPS = { beginner: ["A1", "A2"], intermediate: ["B1", "B2"], advanced: ["C1", "C2"] };
var matchesCatalogueLevel = (level, filter) => filter === "all" || Boolean(GROUPS[filter]?.includes(String(level ?? "").toUpperCase()));

// ../web/src/services/vocabularyService.js
var STORAGE_KEY = "goodlang_vocabulary_local";
var STORAGE_VERSION_KEY = "goodlang_vocabulary_local_version";
var STORAGE_VERSION = "8";
var LOCAL_STOP_WORDS = /* @__PURE__ */ new Set([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "been",
  "being",
  "but",
  "by",
  "can",
  "could",
  "did",
  "do",
  "does",
  "for",
  "from",
  "had",
  "has",
  "have",
  "he",
  "her",
  "him",
  "his",
  "i",
  "if",
  "in",
  "is",
  "it",
  "its",
  "may",
  "might",
  "more",
  "must",
  "my",
  "not",
  "now",
  "of",
  "on",
  "or",
  "our",
  "she",
  "should",
  "so",
  "than",
  "that",
  "the",
  "their",
  "them",
  "there",
  "they",
  "this",
  "to",
  "was",
  "we",
  "were",
  "will",
  "with",
  "would",
  "you",
  "your"
]);
function canUseStorage() {
  return true;
}
function normalizeWord(value) {
  return String(value ?? "").trim().toLowerCase().replace(/[“”]/g, '"').replace(/[’‘]/g, "'").replace(/^[^a-z]+|[^a-z]+$/gi, "");
}
function createVocabularyEventId() {
  return globalThis.crypto?.randomUUID?.() || `vocabulary-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}
function readMap() {
  if (!canUseStorage()) return {};
  try {
    if (localStorage.getItem(STORAGE_VERSION_KEY) !== STORAGE_VERSION) {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.setItem(STORAGE_VERSION_KEY, STORAGE_VERSION);
      return {};
    }
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const merged = Object.fromEntries(mergeVocabularyRecords(Object.values(parsed)).map((record) => [vocabularyRecordKey(record), record]));
    if (JSON.stringify(merged) !== JSON.stringify(parsed)) {
      for (const [key, record] of Object.entries(merged)) {
        if (JSON.stringify(record) !== JSON.stringify(parsed[key])) record._synced = false;
      }
      writeMap(merged);
    }
    return merged;
  } catch {
    return {};
  }
}
function writeMap(value) {
  if (!canUseStorage()) return;
  try {
    localStorage.setItem(STORAGE_VERSION_KEY, STORAGE_VERSION);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch {
  }
}
function getLastMistakeLabel(value) {
  if (!value) return "Ages ago";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Ages ago";
  const elapsedDays = Math.floor((Date.now() - date.getTime()) / 864e5);
  if (elapsedDays <= 0) return "Today";
  if (elapsedDays === 1) return "Yesterday";
  if (elapsedDays <= 7) return "Last week";
  return "Ages ago";
}
function toVocabularyItem(record, locale = record.displayLocale) {
  const word = normalizeWord(record.word);
  const displayLocale = locale || record.displayLocale || "uk-UA";
  const mastery = getVocabularyMastery(record);
  const status = mastery.status;
  const attempts = Math.max(0, Number(record.attempts) || 0);
  const correctCount = Math.max(0, Number(record.correctCount) || 0);
  const usageHistory = mergeVocabularyHistory(record.usageHistory);
  const lastPracticeAt = usageHistory.at(-1)?.occurredAt || record.lastPracticeAt || record.updatedAt || record.createdAt || null;
  return {
    id: `local-${record.senseId ?? word}`,
    senseId: record.senseId || null,
    definition: record.definition || record.meaning || "",
    identityAliases: record.identityAliases,
    targetCorrections: record.targetCorrections,
    baselineCounts: record.baselineCounts,
    word,
    meaning: record.translations?.[displayLocale] || record.translations?.[String(displayLocale).split("-")[0]] || record.translations?.uk || record.meaning || "",
    translations: record.translations || {},
    ...getVocabularyLevelMetadata(record),
    status,
    displayStatus: status,
    mastery,
    usageHistory,
    attempts,
    correctCount,
    previousMistakes: Number(record.mistakeCount) || 0,
    correctStreak: Number(record.correctStreak) || 0,
    lastPracticeAt,
    lastMistake: getLastMistakeLabel(usageHistory.findLast((entry) => entry.correct === false)?.occurredAt ?? record.lastMistakeAt),
    lastMistakeAt: usageHistory.findLast((entry) => entry.correct === false)?.occurredAt ?? record.lastMistakeAt ?? null,
    example: record.example || "",
    source: "local",
    updatedAt: record.updatedAt
  };
}
function getLocalVocabularyWords(locale = null) {
  return Object.values(readMap()).filter((record) => !isVocabularyExcluded(record)).map((record) => toVocabularyItem(record, locale || record.displayLocale)).filter((item) => item.word && item.displayStatus);
}
function correctLocalVocabularyTarget(original, target, { locale = "uk-UA", now = Date.now() } = {}) {
  const records = Object.values(readMap());
  const previous = findVocabularyRecord(records, { word: original.word, senseId: original.id, definition: original.meaning });
  if (!previous) return getLocalVocabularyWords(locale).find((item) => item.word === target.word && item.identityAliases?.includes(original.id)) ?? null;
  const corrected = correctVocabularyRecord(previous, target, { locale });
  if (!corrected) return null;
  corrected.lastPracticeAt = previous.lastPracticeAt || previous.usageHistory?.at(-1)?.occurredAt || previous.updatedAt || previous.createdAt;
  corrected.updatedAt = new Date(now).toISOString();
  corrected.displayLocale = locale;
  const merged = mergeVocabularyRecords([...records.filter((item) => item !== previous), corrected]);
  writeMap(Object.fromEntries(merged.map((item) => [vocabularyRecordKey(item), item])));
  return getLocalVocabularyWords(locale).find((item) => item.word === corrected.word && item.identityAliases?.includes(vocabularyRecordKey(previous))) ?? null;
}
function buildLocalVocabularySummary(words = []) {
  const safeWords = Array.isArray(words) ? words.filter((word) => !isVocabularyExcluded(word)) : [];
  const count = (status) => safeWords.filter((word) => (word.displayStatus || word.status) === status).length;
  const records = Object.values(readMap()).filter((record) => !isVocabularyExcluded(record));
  const bands = [
    { value: "Advanced", label: "C1\u2013C2", filter: "advanced" },
    { value: "Intermediate", label: "B1\u2013B2", filter: "intermediate" },
    { value: "Beginner", label: "A1\u2013A2", filter: "beginner" }
  ];
  const scoredBands = bands.map((band) => {
    const evidence = /* @__PURE__ */ new Map();
    for (const record of records) {
      if (!hasVocabularyLevelAssessment(record) || !matchesCatalogueLevel(record.level, band.filter)) continue;
      const word = normalizeWord(record.word);
      if (!word) continue;
      const latest = mergeVocabularyHistory(record.usageHistory).findLast((attempt) => ["correct", "incorrect"].includes(attempt.outcome));
      const attempts = Math.max(0, Number(record.attempts) || 0);
      if (!latest && !attempts) continue;
      const correct = latest ? latest.outcome === "correct" : Number(record.correctStreak) > 0 || Number(record.correctCount) === attempts;
      const at = Date.parse(latest?.occurredAt || record.lastPracticeAt || record.updatedAt || record.createdAt) || 0;
      const previous = evidence.get(word);
      if (!previous || at > previous.at || at === previous.at && !correct) evidence.set(word, { correct, at });
    }
    const testedWords = evidence.size;
    const correctWords = [...evidence.values()].filter((item) => item.correct).length;
    return { ...band, testedWords, correctWords, accuracy: testedWords ? correctWords / testedWords : 0 };
  });
  const earnedLevel = scoredBands.find((band) => band.testedWords >= 10 && band.accuracy >= 0.5);
  const vocabularyLevel = earnedLevel ? {
    value: earnedLevel.value,
    note: `${earnedLevel.label} \xB7 ${earnedLevel.correctWords} of ${earnedLevel.testedWords} words correct`,
    progress: Math.round(earnedLevel.accuracy * 100)
  } : { value: "Still assessing", note: "At least 10 different words in a level group are needed", progress: 0 };
  return {
    vocabularyLevel,
    learnedWords: { value: count("learned"), note: "Stable in recent tasks" },
    needsPractice: { value: count("needsPractice"), note: "Should return in the queue" },
    recovered: { value: count("recovered"), note: "Was weak, now correct" }
  };
}
function saveLocalVocabularyEvaluation({
  words = [],
  translations = {},
  locale = "uk",
  exerciseId = null,
  sentence = "",
  assisted = false,
  targeted = false,
  now = Date.now()
} = {}) {
  const current = readMap();
  const timestamp = new Date(now).toISOString();
  for (const evaluation of Array.isArray(words) ? words : []) {
    if (evaluation?.isRealEnglishWord !== true) continue;
    const word = normalizeWord(evaluation?.word);
    if (!word || isVocabularyExcluded(evaluation)) continue;
    const requestedSense = typeof evaluation.senseId === "string" ? evaluation.senseId : null;
    const translation = evaluation.translation || (typeof translations[word] === "string" ? translations[word] : translations[word]?.[locale]);
    const definition = evaluation.definition || evaluation.meaning || "";
    const matched = evaluation.recordId && findVocabularyRecord(Object.values(current), { word, senseId: evaluation.recordId, definition }) || findVocabularyRecord(Object.values(current), {
      word,
      senseId: requestedSense,
      definition,
      translations: translation ? { [locale]: translation } : {}
    }) || (!requestedSense && !definition && !translation ? current[word] : null);
    const senseId = matched?.senseId || requestedSense || (!matched && Object.values(current).some((item) => item.word === word) && definition ? `${word}:${definition}` : null);
    const key = senseId || (matched ? vocabularyRecordKey(matched) : word);
    const existing = matched ?? current[key] ?? {
      word,
      attempts: 0,
      correctCount: 0,
      mistakeCount: 0,
      correctStreak: 0,
      translations: {},
      createdAt: timestamp,
      ...senseId && { senseId, meaning: evaluation.meaning }
    };
    const outcome = evaluation.outcome || (evaluation.correct === true ? "correct" : "incorrect");
    const previousHistory = mergeVocabularyHistory(existing.usageHistory);
    const assessed = Object.hasOwn(evaluation, "levelVersion") ? getVocabularyLevelMetadata(evaluation) : vocabularyLevelMetadata(evaluation.level);
    const levelMetadata = hasVocabularyLevelAssessment(existing) && existing.level !== null ? getVocabularyLevelMetadata(existing) : hasVocabularyLevelAssessment(assessed) ? assessed : getVocabularyLevelMetadata(existing);
    if (exerciseId && previousHistory.some((entry) => entry.id === exerciseId && entry.outcome !== "uncertain")) {
      if (JSON.stringify(getVocabularyLevelMetadata(existing)) !== JSON.stringify(levelMetadata)) {
        Object.assign(existing, levelMetadata, { updatedAt: timestamp, _synced: false });
        current[vocabularyRecordKey(existing)] = existing;
      }
      continue;
    }
    const previousKey = vocabularyRecordKey(existing);
    existing.senseId = senseId;
    existing.definition = matched?.definition && /[a-z]/i.test(matched.definition) ? matched.definition : definition || existing.definition || existing.meaning || "";
    existing.meaning = existing.meaning || evaluation.meaning || "";
    existing.identityAliases = [.../* @__PURE__ */ new Set([
      ...existing.identityAliases || [],
      previousKey,
      key,
      ...requestedSense ? [requestedSense] : []
    ])].sort();
    const evidence = !assisted && ["correct", "incorrect"].includes(outcome);
    const correct = outcome === "correct";
    if (evidence) {
      existing.attempts = (Number(existing.attempts) || 0) + 1;
      existing.correctCount = (Number(existing.correctCount) || 0) + Number(correct);
      existing.mistakeCount = (Number(existing.mistakeCount) || 0) + Number(!correct);
      existing.correctStreak = correct ? (Number(existing.correctStreak) || 0) + 1 : 0;
    }
    Object.assign(existing, levelMetadata);
    existing.usageHistory = mergeVocabularyHistory(previousHistory, [{
      id: exerciseId || createVocabularyEventId(),
      outcome,
      assisted,
      targeted,
      sentence,
      occurredAt: timestamp
    }]);
    existing.lastPracticeAt = timestamp;
    existing.updatedAt = timestamp;
    existing._synced = false;
    existing.displayLocale = String(locale || "uk-UA");
    existing.translations = { ...existing.translations, ...translation ? { [existing.displayLocale]: translation } : {} };
    if (evidence && !correct) existing.lastMistakeAt = timestamp;
    current[key] = existing;
    if (matched && previousKey !== key) delete current[previousKey];
  }
  writeMap(current);
  return getLocalVocabularyWords();
}
function recordVocabularyPracticeOutcome(task, outcome, {
  assisted = false,
  now = Date.now(),
  targeted = true,
  locale = "uk-UA",
  translation = "",
  recordId,
  level
} = {}) {
  const previous = findVocabularyRecord(Object.values(readMap()), {
    word: task.target.word,
    senseId: task.target.id,
    definition: task.target.meaning
  });
  const duplicate = previous?.usageHistory?.some((entry) => entry.id === task.id && entry.outcome !== "uncertain");
  const lexicalLevel = level !== void 0 ? level : hasVocabularyLevelAssessment(previous) ? previous.level : hasVocabularyLevelAssessment(task.target) ? task.target.level : void 0;
  saveLocalVocabularyEvaluation({
    words: [{
      word: task.target.word,
      senseId: task.target.id,
      meaning: task.target.meaning,
      level: lexicalLevel,
      isRealEnglishWord: true,
      outcome,
      translation,
      recordId
    }],
    exerciseId: task.id,
    sentence: task.sentence,
    assisted,
    targeted,
    locale,
    now
  });
  if (duplicate) return null;
  return findVocabularyRecord(getLocalVocabularyWords(locale), {
    word: task.target.word,
    senseId: task.target.id,
    definition: task.target.meaning
  });
}
function recordObservedVocabulary(task, words, { locale = "uk-UA", now = Date.now(), assisted = false } = {}) {
  saveLocalVocabularyEvaluation({
    words: words.map((item) => ({ ...item, isRealEnglishWord: true, correct: true })),
    exerciseId: task.id,
    sentence: task.sentence,
    locale,
    now,
    assisted,
    targeted: true
  });
}
function buildVocabularyContext(answer, source, targetWord, locale) {
  return getLocalVocabularyWords(locale).filter((item) => {
    const word = item.word.toLowerCase();
    return word === targetWord || containsVocabularyWord(answer, word) || typeof item.meaning === "string" && item.meaning && String(source).toLowerCase().includes(item.meaning.toLowerCase());
  }).sort((a, b) => Number(b.word === targetWord) - Number(a.word === targetWord)).slice(0, 24).map((item) => ({
    recordId: item.senseId || item.word,
    word: item.word,
    meaning: item.definition || item.meaning,
    translation: item.meaning
  }));
}
function saveVocabularySenseTranslations(translations, locale, { now = Date.now() } = {}) {
  const current = readMap();
  for (const [senseId, value] of Object.entries(translations || {})) {
    const translation = typeof value === "string" ? value : value?.translation;
    const record = Object.values(current).find((item) => vocabularyRecordKey(item) === senseId || item.identityAliases?.includes(senseId));
    if (!record || typeof translation !== "string" || !translation.trim()) continue;
    if (value?.word && normalizeWord(value.word) !== normalizeWord(record.word)) continue;
    record.lastPracticeAt ||= record.usageHistory?.at(-1)?.occurredAt || record.updatedAt || record.createdAt || null;
    record.translations = { ...record.translations, [locale]: translation.trim() };
    if (hasVocabularyLevelAssessment(value) && (!hasVocabularyLevelAssessment(record) || record.level === null)) {
      Object.assign(record, getVocabularyLevelMetadata(value));
    }
    if (value?.recordId && Object.values(current).some((item) => item.word === record.word && (vocabularyRecordKey(item) === value.recordId || item.identityAliases?.includes(value.recordId)))) {
      record.identityAliases = [.../* @__PURE__ */ new Set([...record.identityAliases || [], value.recordId])].sort();
    }
    record._synced = false;
    record.updatedAt = new Date(now).toISOString();
  }
  writeMap(current);
  return getLocalVocabularyWords(locale);
}
function saveLocalVocabularyTranslations(translations = {}, locale = null) {
  const current = readMap();
  for (const [rawWord, values] of Object.entries(translations || {})) {
    const word = normalizeWord(rawWord);
    if (!word || isVocabularyArticle(word) || !current[word]) continue;
    current[word].translations = {
      ...current[word].translations || {},
      ...values && typeof values === "object" ? values : {}
    };
    if (locale) current[word].displayLocale = locale;
    current[word]._synced = false;
  }
  writeMap(current);
  return getLocalVocabularyWords();
}
function saveLocalVocabularyCandidates(candidates = []) {
  if (!Array.isArray(candidates) || candidates.length === 0) return getLocalVocabularyWords();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const current = readMap();
  for (const candidate of candidates) {
    const word = normalizeWord(candidate?.word);
    if (!word || LOCAL_STOP_WORDS.has(word) || isVocabularyExcluded(candidate)) continue;
    const existing = current[word] ?? {
      word,
      attempts: 0,
      correctCount: 0,
      mistakeCount: 0,
      correctStreak: 0,
      createdAt: now
    };
    const isCorrect = candidate?.isCorrect === true || Number(candidate?.score) >= 100;
    const meaning = candidate?.meaning || "";
    existing.word = word;
    existing.meaning = meaning || existing.meaning || "";
    Object.assign(existing, getVocabularyLevelMetadata(existing));
    existing.example = candidate?.example || existing.example || "";
    existing.attempts = (Number(existing.attempts) || 0) + 1;
    existing.lastPracticeAt = candidate?.occurredAt || now;
    existing.updatedAt = now;
    existing._synced = false;
    existing.usageHistory = mergeVocabularyHistory(existing.usageHistory, [{
      id: candidate.id || createVocabularyEventId(),
      occurredAt: existing.lastPracticeAt,
      outcome: isCorrect ? "correct" : "incorrect",
      sentence: candidate.example || "",
      targeted: false,
      assisted: candidate.assisted === true
    }]);
    if (isCorrect) {
      existing.correctCount = (Number(existing.correctCount) || 0) + 1;
      existing.correctStreak = (Number(existing.correctStreak) || 0) + 1;
    } else {
      existing.mistakeCount = (Number(existing.mistakeCount) || 0) + 1;
      existing.correctStreak = 0;
      existing.lastMistakeAt = candidate?.occurredAt || now;
    }
    current[word] = existing;
  }
  writeMap(current);
  return getLocalVocabularyWords();
}
function mergeVocabularyWords(remoteWords = [], locale = "uk-UA") {
  const remote = (Array.isArray(remoteWords) ? remoteWords : []).filter((word) => word?.word && !isVocabularyExcluded(word));
  const records = mergeVocabularyRecords([...Object.values(readMap()), ...remote]);
  const current = Object.fromEntries(records.map((record) => [vocabularyRecordKey(record), { ...record, displayLocale: locale }]));
  writeMap(current);
  return getLocalVocabularyWords(locale);
}
function getLocalVocabularyRecords() {
  return Object.values(readMap()).filter((record) => record?.word && !isVocabularyExcluded(record));
}
function markLocalVocabularySynced(sentRecords = getLocalVocabularyRecords()) {
  const current = readMap();
  for (const record of sentRecords) {
    const key = record.senseId || normalizeWord(record.word);
    if (JSON.stringify(current[key]) === JSON.stringify(record)) current[key]._synced = true;
  }
  writeMap(current);
}

// ../../shared/grammarVariants.mjs
var v = (id, uk, en, instruction = en) => Object.freeze({ id, uk, en, instruction });
var forms = () => [
  v("affirmative", "\u0421\u0442\u0432\u0435\u0440\u0434\u0436\u0435\u043D\u043D\u044F", "Affirmative", "Use an affirmative statement demonstrating this construction."),
  v("negative", "\u0417\u0430\u043F\u0435\u0440\u0435\u0447\u0435\u043D\u043D\u044F", "Negative", "Use a natural negative form of this construction."),
  v("question", "\u0417\u0430\u043F\u0438\u0442\u0430\u043D\u043D\u044F", "Question", "Use a direct question demonstrating this construction.")
];
var GRAMMAR_VARIANTS = Object.freeze(Object.fromEntries(Object.entries({
  TO_BE: [v("am", "am", "am"), v("is", "is", "is"), v("are", "are", "are"), ...forms().slice(1)],
  THERE_IS_ARE: [v("singular", "There is \u2014 \u043E\u0434\u043D\u0438\u043D\u0430", "There is \u2014 singular"), v("plural", "There are \u2014 \u043C\u043D\u043E\u0436\u0438\u043D\u0430", "There are \u2014 plural"), ...forms().slice(1)],
  HAVE_HAVE_GOT: [v("have", "Have / has", "Have / has"), v("have_got", "Have / has got", "Have / has got"), ...forms().slice(1)],
  POSSESSIVE_S: [v("singular", "\u041E\u0434\u0438\u043D \u0432\u043B\u0430\u0441\u043D\u0438\u043A: \u2019s", "Singular owner: \u2019s"), v("plural", "\u041A\u0456\u043B\u044C\u043A\u0430 \u0432\u043B\u0430\u0441\u043D\u0438\u043A\u0456\u0432: s\u2019", "Plural owners: s\u2019")],
  POSSESSIVE_ADJECTIVES: [v("my_our", "My / our", "My / our"), v("your", "Your", "Your"), v("his_her_its", "His / her / its", "His / her / its"), v("their", "Their", "Their")],
  ARTICLES: [
    v("indefinite", "\u041D\u0435\u043E\u0437\u043D\u0430\u0447\u0435\u043D\u0438\u0439 \u0430\u0440\u0442\u0438\u043A\u043B\u044C: a / an", "Indefinite article: a / an", "Use a/an with a singular countable noun introduced for the first time."),
    v("definite", "\u041E\u0437\u043D\u0430\u0447\u0435\u043D\u0438\u0439 \u0430\u0440\u0442\u0438\u043A\u043B\u044C: the", "Definite article: the", "Use the for a specific, identifiable noun; give brief source context if needed."),
    v("zero", "\u041D\u0443\u043B\u044C\u043E\u0432\u0438\u0439 \u0430\u0440\u0442\u0438\u043A\u043B\u044C", "Zero article", "Use a bare plural or uncountable noun in a general sense, with no article. Quote the noun phrase as evidence.")
  ],
  DEMONSTRATIVES: [
    v("this", "This \u2014 \u0446\u0435\u0439 / \u0446\u044F / \u0446\u0435", "This \u2014 near, singular"),
    v("that", "That \u2014 \u0442\u043E\u0439 / \u0442\u0430 / \u0442\u0435", "That \u2014 distant, singular"),
    v("these", "These \u2014 \u0446\u0456", "These \u2014 near, plural"),
    v("those", "Those \u2014 \u0442\u0456", "Those \u2014 distant, plural")
  ],
  PERSONAL_PRONOUNS: [v("subject", "\u041F\u0456\u0434\u043C\u0435\u0442: I / he / we\u2026", "Subject pronouns"), v("object", "\u0414\u043E\u0434\u0430\u0442\u043E\u043A: me / him / us\u2026", "Object pronouns")],
  SIMPLE_ADJ: [v("before_noun", "\u041F\u0440\u0438\u043A\u043C\u0435\u0442\u043D\u0438\u043A \u043F\u0435\u0440\u0435\u0434 \u0456\u043C\u0435\u043D\u043D\u0438\u043A\u043E\u043C", "Adjective before a noun"), v("after_be", "\u041F\u0440\u0438\u043A\u043C\u0435\u0442\u043D\u0438\u043A \u043F\u0456\u0441\u043B\u044F be", "Adjective after be")],
  PRESENT_SIMPLE_FREQ: [v("affirmative", "\u0421\u0442\u0432\u0435\u0440\u0434\u0436\u0435\u043D\u043D\u044F", "Affirmative", "Use a Present Simple affirmative statement, preferably he/she/it with the third-person -s ending."), ...forms().slice(1)],
  YES_NO_Q: [v("be", "\u0417\u0430\u043F\u0438\u0442\u0430\u043D\u043D\u044F \u0437 be", "Questions with be"), v("do", "\u0417\u0430\u043F\u0438\u0442\u0430\u043D\u043D\u044F \u0437 do / does / did", "Questions with do / does / did"), v("modal", "\u0417\u0430\u043F\u0438\u0442\u0430\u043D\u043D\u044F \u0437 \u043C\u043E\u0434\u0430\u043B\u044C\u043D\u0438\u043C \u0434\u0456\u0454\u0441\u043B\u043E\u0432\u043E\u043C", "Questions with a modal verb")],
  WH_Q: [
    v("subject", "\u0417\u0430\u043F\u0438\u0442\u0430\u043D\u043D\u044F \u0434\u043E \u043F\u0456\u0434\u043C\u0435\u0442\u0430", "Subject questions", "Ask who/what performs an action; use no do-support for the subject question."),
    v("object", "\u0417\u0430\u043F\u0438\u0442\u0430\u043D\u043D\u044F \u0434\u043E \u0434\u043E\u0434\u0430\u0442\u043A\u0430", "Object questions", "Ask a wh-question with do/does/did and a separate subject."),
    v("be", "Wh-\u0437\u0430\u043F\u0438\u0442\u0430\u043D\u043D\u044F \u0437 be", "Wh-questions with be")
  ],
  IMPERATIVES: [v("positive", "\u0421\u0442\u0432\u0435\u0440\u0434\u0436\u0443\u0432\u0430\u043B\u044C\u043D\u0438\u0439 \u043D\u0430\u043A\u0430\u0437 / \u043F\u0440\u043E\u0445\u0430\u043D\u043D\u044F", "Positive imperative"), v("negative", "\u0417\u0430\u043F\u0435\u0440\u0435\u0447\u043D\u0438\u0439 \u043D\u0430\u043A\u0430\u0437 / \u043F\u0440\u043E\u0445\u0430\u043D\u043D\u044F", "Negative imperative with don't")],
  CAN_CANT: forms(),
  COUNT_UNCOUNT: [v("countable", "\u0417\u043B\u0456\u0447\u0443\u0432\u0430\u043D\u0456 \u0456\u043C\u0435\u043D\u043D\u0438\u043A\u0438", "Countable nouns"), v("uncountable", "\u041D\u0435\u0437\u043B\u0456\u0447\u0443\u0432\u0430\u043D\u0456 \u0456\u043C\u0435\u043D\u043D\u0438\u043A\u0438", "Uncountable nouns")],
  BE_FROM_NATIONALITY: [v("from", "Be from + \u043A\u0440\u0430\u0457\u043D\u0430", "Be from + country"), v("nationality", "Be + \u043D\u0430\u0446\u0456\u043E\u043D\u0430\u043B\u044C\u043D\u0456\u0441\u0442\u044C", "Be + nationality adjective")],
  PRESENT_CONT_NOW: forms(),
  PREP_PLACE: [v("in", "In", "In"), v("on", "On", "On"), v("under", "Under", "Under"), v("next_to", "Next to", "Next to")],
  PREP_TIME: [v("at", "At \u2014 \u0442\u043E\u0447\u043D\u0438\u0439 \u0447\u0430\u0441", "At \u2014 clock times"), v("on", "On \u2014 \u0434\u043D\u0456 / \u0434\u0430\u0442\u0438", "On \u2014 days / dates"), v("in", "In \u2014 \u043C\u0456\u0441\u044F\u0446\u0456 / \u0440\u043E\u043A\u0438 / \u0447\u0430\u0441\u0442\u0438\u043D\u0438 \u0434\u043D\u044F", "In \u2014 months / years / parts of the day")],
  ORDINALS_DATES: [v("ordinal", "\u041F\u043E\u0440\u044F\u0434\u043A\u043E\u0432\u0456 \u0447\u0438\u0441\u043B\u0456\u0432\u043D\u0438\u043A\u0438", "Ordinal numbers"), v("date", "\u041A\u0430\u043B\u0435\u043D\u0434\u0430\u0440\u043D\u0456 \u0434\u0430\u0442\u0438", "Calendar dates")],
  WOULD_LIKE_TO: forms(),
  LETS: [v("positive", "Let's + \u0434\u0456\u0454\u0441\u043B\u043E\u0432\u043E", "Let's + verb"), v("negative", "Let's not + \u0434\u0456\u0454\u0441\u043B\u043E\u0432\u043E", "Let's not + verb")],
  TOO_VERY: [v("too", "Too \u2014 \u043D\u0430\u0434\u043C\u0456\u0440\u043D\u0456\u0441\u0442\u044C", "Too \u2014 excessive degree"), v("very", "Very \u2014 \u043F\u0456\u0434\u0441\u0438\u043B\u0435\u043D\u043D\u044F", "Very \u2014 emphasis")],
  PAST_SIMPLE: [v("regular", "\u0421\u0442\u0432\u0435\u0440\u0434\u0436\u0435\u043D\u043D\u044F: \u043F\u0440\u0430\u0432\u0438\u043B\u044C\u043D\u0456 \u0434\u0456\u0454\u0441\u043B\u043E\u0432\u0430", "Affirmative: regular verbs"), v("irregular", "\u0421\u0442\u0432\u0435\u0440\u0434\u0436\u0435\u043D\u043D\u044F: \u043D\u0435\u043F\u0440\u0430\u0432\u0438\u043B\u044C\u043D\u0456 \u0434\u0456\u0454\u0441\u043B\u043E\u0432\u0430", "Affirmative: irregular verbs"), ...forms().slice(1)],
  WAS_WERE: [v("was", "Was", "Was"), v("were", "Were", "Were"), ...forms().slice(1)],
  PAST_CONTINUOUS: forms(),
  GOING_TO_PLANS: forms(),
  WILL_PREDICTIONS: forms(),
  BE_GOING_TO_VS_WILL: [v("plan", "Going to \u2014 \u043F\u043E\u043F\u0435\u0440\u0435\u0434\u043D\u0456\u0439 \u043D\u0430\u043C\u0456\u0440", "Going to \u2014 prior intention"), v("decision", "Will \u2014 \u0441\u043F\u043E\u043D\u0442\u0430\u043D\u043D\u0435 \u0440\u0456\u0448\u0435\u043D\u043D\u044F", "Will \u2014 spontaneous decision"), v("evidence", "Going to \u2014 \u043F\u0440\u043E\u0433\u043D\u043E\u0437 \u0437\u0430 \u043E\u0437\u043D\u0430\u043A\u0430\u043C\u0438", "Going to \u2014 prediction based on evidence")],
  MUST_MUSTNT: [v("obligation", "Must \u2014 \u043D\u0435\u043E\u0431\u0445\u0456\u0434\u043D\u0456\u0441\u0442\u044C", "Must \u2014 obligation"), v("prohibition", "Mustn't \u2014 \u0437\u0430\u0431\u043E\u0440\u043E\u043D\u0430", "Mustn't \u2014 prohibition")],
  SHOULD_SHOULDNT: [v("positive", "Should \u2014 \u043F\u043E\u0440\u0430\u0434\u0430", "Should \u2014 positive advice"), v("negative", "Shouldn't \u2014 \u043D\u0435\u0433\u0430\u0442\u0438\u0432\u043D\u0430 \u043F\u043E\u0440\u0430\u0434\u0430", "Shouldn't \u2014 negative advice"), v("question", "Should \u2014 \u0437\u0430\u043F\u0438\u0442\u0430\u043D\u043D\u044F", "Should \u2014 question")],
  HAVE_TO_DONT_HAVE_TO: [v("obligation", "Have to \u2014 \u043D\u0435\u043E\u0431\u0445\u0456\u0434\u043D\u0456\u0441\u0442\u044C", "Have to \u2014 obligation"), v("no_obligation", "Don't have to \u2014 \u043D\u0435\u043C\u0430\u0454 \u043D\u0435\u043E\u0431\u0445\u0456\u0434\u043D\u043E\u0441\u0442\u0456", "Don't have to \u2014 no obligation"), v("question", "Do I have to\u2026?", "Do I have to\u2026?")],
  MAY_MIGHT: [v("may", "May \u2014 \u043C\u043E\u0436\u043B\u0438\u0432\u0456\u0441\u0442\u044C", "May \u2014 possibility"), v("might", "Might \u2014 \u043C\u043E\u0436\u043B\u0438\u0432\u0456\u0441\u0442\u044C", "Might \u2014 possibility")],
  COMPARATIVES: [v("er", "\u041A\u043E\u0440\u043E\u0442\u043A\u0456 \u043F\u0440\u0438\u043A\u043C\u0435\u0442\u043D\u0438\u043A\u0438: -er", "Short adjectives: -er"), v("more", "\u0414\u043E\u0432\u0433\u0456 \u043F\u0440\u0438\u043A\u043C\u0435\u0442\u043D\u0438\u043A\u0438: more", "Long adjectives: more"), v("irregular", "\u041D\u0435\u043F\u0440\u0430\u0432\u0438\u043B\u044C\u043D\u0456 \u0444\u043E\u0440\u043C\u0438: better / worse", "Irregular forms: better / worse")],
  SUPERLATIVES: [v("est", "\u041A\u043E\u0440\u043E\u0442\u043A\u0456 \u043F\u0440\u0438\u043A\u043C\u0435\u0442\u043D\u0438\u043A\u0438: -est", "Short adjectives: -est"), v("most", "\u0414\u043E\u0432\u0433\u0456 \u043F\u0440\u0438\u043A\u043C\u0435\u0442\u043D\u0438\u043A\u0438: most", "Long adjectives: most"), v("irregular", "\u041D\u0435\u043F\u0440\u0430\u0432\u0438\u043B\u044C\u043D\u0456 \u0444\u043E\u0440\u043C\u0438: best / worst", "Irregular forms: best / worst")],
  ADVERBS_FREQUENCY_OFTEN_NEVER: [v("before_verb", "\u041F\u0440\u0438\u0441\u043B\u0456\u0432\u043D\u0438\u043A \u043F\u0435\u0440\u0435\u0434 \u043E\u0441\u043D\u043E\u0432\u043D\u0438\u043C \u0434\u0456\u0454\u0441\u043B\u043E\u0432\u043E\u043C", "Adverb before the main verb"), v("after_be", "\u041F\u0440\u0438\u0441\u043B\u0456\u0432\u043D\u0438\u043A \u043F\u0456\u0441\u043B\u044F be", "Adverb after be"), v("never", "Never \u0431\u0435\u0437 \u043F\u043E\u0434\u0432\u0456\u0439\u043D\u043E\u0433\u043E \u0437\u0430\u043F\u0435\u0440\u0435\u0447\u0435\u043D\u043D\u044F", "Never without a double negative")],
  QUANTIFIERS_SOME_ANY_A_LOT_MUCH_MANY: [v("some", "Some", "Some"), v("any", "Any", "Any"), v("a_lot_of", "A lot of", "A lot of"), v("much", "Much + \u043D\u0435\u0437\u043B\u0456\u0447\u0443\u0432\u0430\u043D\u0438\u0439 \u0456\u043C\u0435\u043D\u043D\u0438\u043A", "Much + uncountable noun"), v("many", "Many + \u0437\u043B\u0456\u0447\u0443\u0432\u0430\u043D\u0438\u0439 \u0456\u043C\u0435\u043D\u043D\u0438\u043A", "Many + countable noun")],
  LIKE_LOVE_HATE_ING: [v("like", "Like + -ing", "Like + -ing"), v("love", "Love + -ing", "Love + -ing"), v("hate", "Hate + -ing", "Hate + -ing")],
  ZERO_CONDITIONAL: [v("general", "\u0417\u0430\u0433\u0430\u043B\u044C\u043D\u0430 \u0437\u0430\u043A\u043E\u043D\u043E\u043C\u0456\u0440\u043D\u0456\u0441\u0442\u044C", "General truth: if + present, present"), v("habit", "\u041F\u043E\u0432\u0442\u043E\u0440\u044E\u0432\u0430\u043D\u0430 \u0441\u0438\u0442\u0443\u0430\u0446\u0456\u044F", "Habitual result: if/when + present, present")],
  FIRST_CONDITIONAL: [v("positive", "\u0420\u0435\u0430\u043B\u044C\u043D\u0430 \u0443\u043C\u043E\u0432\u0430 \u0456 \u0440\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442", "Real future condition: if + present, will"), v("negative", "\u0417\u0430\u043F\u0435\u0440\u0435\u0447\u043D\u0430 \u0443\u043C\u043E\u0432\u0430 / \u0440\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442", "Negative first conditional"), v("unless", "Unless \u2014 \u044F\u043A\u0449\u043E \u043D\u0435", "Unless \u2014 if not")],
  TIME_CLAUSE_FUTURE: [v("when", "When + Present Simple", "When + Present Simple for future time"), v("before_after", "Before / after + Present Simple", "Before / after + Present Simple for future time"), v("until", "Until + Present Simple", "Until + Present Simple for future time")],
  HOW_OFTEN_LONG_MUCH: [v("often", "How often", "How often \u2014 frequency"), v("long", "How long", "How long \u2014 duration"), v("much", "How much", "How much \u2014 amount or price")],
  BECAUSE_SO_BUT_ALTHOUGH: [v("because", "Because \u2014 \u043F\u0440\u0438\u0447\u0438\u043D\u0430", "Because \u2014 reason"), v("so", "So \u2014 \u043D\u0430\u0441\u043B\u0456\u0434\u043E\u043A", "So \u2014 result"), v("but", "But \u2014 \u043F\u0440\u043E\u0442\u0438\u0441\u0442\u0430\u0432\u043B\u0435\u043D\u043D\u044F", "But \u2014 contrast"), v("although", "Although \u2014 \u043F\u043E\u0441\u0442\u0443\u043F\u043A\u0430", "Although \u2014 concession")],
  BEFORE_AFTER_ING: [v("before", "Before + -ing", "Before + -ing"), v("after", "After + -ing", "After + -ing")],
  BE_GOOD_AT_INTERESTED_IN_ING: [v("good_at", "Be good at + -ing", "Be good at + -ing"), v("interested_in", "Be interested in + -ing", "Be interested in + -ing")],
  MAKE_DO_DIFFERENCE: [v("make", "Make + \u0442\u0438\u043F\u043E\u0432\u0430 \u0441\u043F\u043E\u043B\u0443\u043A\u0430", "Make + an ordinary collocation"), v("do", "Do + \u0442\u0438\u043F\u043E\u0432\u0430 \u0441\u043F\u043E\u043B\u0443\u043A\u0430", "Do + an ordinary collocation"), v("take", "Take + \u0442\u0438\u043F\u043E\u0432\u0430 \u0441\u043F\u043E\u043B\u0443\u043A\u0430", "Take + an ordinary collocation")],
  PRESENT_PERFECT: forms(),
  SINCE_FOR: [v("since", "Since \u2014 \u043F\u043E\u0447\u0430\u0442\u043E\u043A \u043F\u0435\u0440\u0456\u043E\u0434\u0443", "Since \u2014 starting point"), v("for", "For \u2014 \u0442\u0440\u0438\u0432\u0430\u043B\u0456\u0441\u0442\u044C", "For \u2014 duration")],
  PRESENT_PERFECT_CONT: forms(),
  ALREADY_YET_JUST: [v("already", "Already", "Already"), v("yet", "Yet", "Yet"), v("just", "Just", "Just")],
  PAST_PERFECT: forms(),
  USED_TO: forms(),
  BE_USED_TO_GET_USED_TO: [v("be_used_to", "Be used to + \u0456\u043C\u0435\u043D\u043D\u0438\u043A / -ing", "Be used to + noun / -ing"), v("get_used_to", "Get used to + \u0456\u043C\u0435\u043D\u043D\u0438\u043A / -ing", "Get used to + noun / -ing")],
  SECOND_CONDITIONAL: [v("positive", "\u0423\u044F\u0432\u043D\u0430 \u0443\u043C\u043E\u0432\u0430 \u0456 \u0440\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442", "Imaginary condition: if + past, would"), v("negative", "\u0417\u0430\u043F\u0435\u0440\u0435\u0447\u043D\u0430 \u0443\u043C\u043E\u0432\u0430 / \u0440\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442", "Negative second conditional"), v("were", "If I were you", "If I were you \u2014 advice")],
  THIRD_CONDITIONAL: [v("positive", "\u041D\u0435\u0440\u0435\u0430\u043B\u0456\u0437\u043E\u0432\u0430\u043D\u0430 \u0443\u043C\u043E\u0432\u0430 \u0432 \u043C\u0438\u043D\u0443\u043B\u043E\u043C\u0443", "Past counterfactual: if + past perfect, would have"), v("negative", "\u0417\u0430\u043F\u0435\u0440\u0435\u0447\u043D\u0430 \u0443\u043C\u043E\u0432\u0430 / \u0440\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442", "Negative third conditional")],
  WISH_PAST_PAST_PERFECT: [v("present", "Wish + Past \u2014 \u0442\u0435\u043F\u0435\u0440\u0456\u0448\u043D\u0454", "Wish + past \u2014 unreal present"), v("past", "Wish + Past Perfect \u2014 \u043C\u0438\u043D\u0443\u043B\u0435", "Wish + past perfect \u2014 past regret")],
  MODAL_PERFECTS: [v("should_have", "Should have + V3", "Should have + past participle"), v("could_have", "Could have + V3", "Could have + past participle")],
  GERUND_VS_INFINITIVE: [v("gerund", "\u0414\u0456\u0454\u0441\u043B\u043E\u0432\u043E + -ing", "Verb followed by -ing"), v("infinitive", "\u0414\u0456\u0454\u0441\u043B\u043E\u0432\u043E + to-infinitive", "Verb followed by to-infinitive"), v("meaning", "\u0417\u043C\u0456\u043D\u0430 \u0437\u043D\u0430\u0447\u0435\u043D\u043D\u044F: remember / stop\u2026", "Meaning changes with -ing vs to, e.g. remember or stop")],
  PASSIVE_VOICE_ALL_TENSES: [v("present", "Present Simple Passive", "Present Simple Passive"), v("past", "Past Simple Passive", "Past Simple Passive"), v("future", "Future Passive", "Future Passive"), v("perfect", "Present Perfect Passive", "Present Perfect Passive"), v("modal", "\u041C\u043E\u0434\u0430\u043B\u044C\u043D\u0435 \u0434\u0456\u0454\u0441\u043B\u043E\u0432\u043E + be + V3", "Modal + be + past participle")],
  GET_PAST_PARTICIPLE: [v("event", "Get-passive: \u043F\u043E\u0434\u0456\u044F", "Get-passive describing an event"), v("negative", "Get-passive: \u0437\u0430\u043F\u0435\u0440\u0435\u0447\u0435\u043D\u043D\u044F", "Negative get-passive")],
  REPORTED_SPEECH: [v("statement", "\u041F\u0435\u0440\u0435\u0434\u0430\u0432\u0430\u043D\u043D\u044F \u0442\u0432\u0435\u0440\u0434\u0436\u0435\u043D\u043D\u044F", "Reporting a statement with appropriate tense backshift"), v("command", "\u041F\u0435\u0440\u0435\u0434\u0430\u0432\u0430\u043D\u043D\u044F \u043F\u0440\u043E\u0445\u0430\u043D\u043D\u044F / \u043D\u0430\u043A\u0430\u0437\u0443", "Reporting a request or command with told/asked + object + to")],
  QUESTION_TAGS: [v("positive_statement", "\u0421\u0442\u0432\u0435\u0440\u0434\u0436\u0435\u043D\u043D\u044F + \u0437\u0430\u043F\u0435\u0440\u0435\u0447\u043D\u0438\u0439 \u0445\u0432\u043E\u0441\u0442\u0438\u043A", "Positive statement + negative tag"), v("negative_statement", "\u0417\u0430\u043F\u0435\u0440\u0435\u0447\u0435\u043D\u043D\u044F + \u0441\u0442\u0432\u0435\u0440\u0434\u0436\u0443\u0432\u0430\u043B\u044C\u043D\u0438\u0439 \u0445\u0432\u043E\u0441\u0442\u0438\u043A", "Negative statement + positive tag")],
  TOO_ENOUGH_SO_SUCH: [v("too", "Too + \u043F\u0440\u0438\u043A\u043C\u0435\u0442\u043D\u0438\u043A", "Too + adjective"), v("enough", "\u041F\u0440\u0438\u043A\u043C\u0435\u0442\u043D\u0438\u043A + enough", "Adjective + enough"), v("so", "So + \u043F\u0440\u0438\u043A\u043C\u0435\u0442\u043D\u0438\u043A", "So + adjective"), v("such", "Such + \u0456\u043C\u0435\u043D\u043D\u0438\u043A\u043E\u0432\u0430 \u0433\u0440\u0443\u043F\u0430", "Such + noun phrase")],
  RELATIVE_CLAUSES: [v("who", "Who \u2014 \u043B\u044E\u0434\u0438", "Who \u2014 people"), v("which", "Which \u2014 \u0440\u0435\u0447\u0456", "Which \u2014 things"), v("that", "That \u2014 \u0443\u0442\u043E\u0447\u043D\u0435\u043D\u043D\u044F", "That \u2014 defining relative clause"), v("where", "Where \u2014 \u043C\u0456\u0441\u0446\u0435", "Where \u2014 place"), v("non_defining", "\u0414\u043E\u0434\u0430\u0442\u043A\u043E\u0432\u0430 \u0456\u043D\u0444\u043E\u0440\u043C\u0430\u0446\u0456\u044F \u0437 \u043A\u043E\u043C\u0430\u043C\u0438", "Non-defining relative clause with commas")],
  REFLEXIVE_PRONOUNS: [v("singular", "Myself / yourself / himself / herself\u2026", "Singular reflexive pronouns"), v("plural", "Ourselves / yourselves / themselves", "Plural reflexive pronouns")],
  ADVERBS_OF_MANNER: [v("ly", "\u041F\u0440\u0438\u0441\u043B\u0456\u0432\u043D\u0438\u043A\u0438 \u043D\u0430 -ly", "Regular -ly adverbs of manner"), v("irregular", "\u041D\u0435\u043F\u0440\u0430\u0432\u0438\u043B\u044C\u043D\u0456 \u0444\u043E\u0440\u043C\u0438: well / fast / hard", "Irregular adverbs: well / fast / hard")],
  IN_ORDER_TO_SO_THAT: [v("in_order_to", "In order to + \u0434\u0456\u0454\u0441\u043B\u043E\u0432\u043E", "In order to + verb"), v("so_that", "So that + \u0440\u0435\u0447\u0435\u043D\u043D\u044F", "So that + clause")],
  MODALS_OF_PROBABILITY: [v("must", "Must \u2014 \u0443\u043F\u0435\u0432\u043D\u0435\u043D\u0438\u0439 \u0432\u0438\u0441\u043D\u043E\u0432\u043E\u043A", "Must \u2014 strong positive deduction"), v("might", "Might / may / could \u2014 \u043C\u043E\u0436\u043B\u0438\u0432\u0456\u0441\u0442\u044C", "Might / may / could \u2014 possibility"), v("cant", "Can't \u2014 \u043D\u0435\u043C\u043E\u0436\u043B\u0438\u0432\u0456\u0441\u0442\u044C", "Can't \u2014 strong negative deduction")],
  BE_SUPPOSED_TO: forms(),
  LET_MAKE_ALLOW: [v("let", "Let + \u0434\u043E\u0434\u0430\u0442\u043E\u043A + \u0434\u0456\u0454\u0441\u043B\u043E\u0432\u043E", "Let + object + bare infinitive"), v("make", "Make + \u0434\u043E\u0434\u0430\u0442\u043E\u043A + \u0434\u0456\u0454\u0441\u043B\u043E\u0432\u043E", "Make + object + bare infinitive"), v("allow", "Allow + \u0434\u043E\u0434\u0430\u0442\u043E\u043A + to", "Allow + object + to-infinitive")],
  REPORTED_QUESTIONS: [v("wh", "\u041D\u0435\u043F\u0440\u044F\u043C\u0435 wh-\u0437\u0430\u043F\u0438\u0442\u0430\u043D\u043D\u044F", "Reported wh-question with statement word order"), v("yes_no", "\u041D\u0435\u043F\u0440\u044F\u043C\u0435 \u0437\u0430\u043F\u0438\u0442\u0430\u043D\u043D\u044F \u0437 if / whether", "Reported yes/no question with if / whether")],
  CAUSATIVE_HAVE_GET: [v("have", "Have something done", "Have + object + past participle"), v("get", "Get something done", "Get + object + past participle")],
  EACH_OTHER_ONE_ANOTHER: [v("each_other", "Each other", "Each other"), v("one_another", "One another", "One another")],
  SO_DO_I_NEITHER_DO_I: [v("so", "So + \u0434\u043E\u043F\u043E\u043C\u0456\u0436\u043D\u0435 \u0434\u0456\u0454\u0441\u043B\u043E\u0432\u043E + \u043F\u0456\u0434\u043C\u0435\u0442", "Positive agreement: so + auxiliary + subject"), v("neither", "Neither + \u0434\u043E\u043F\u043E\u043C\u0456\u0436\u043D\u0435 \u0434\u0456\u0454\u0441\u043B\u043E\u0432\u043E + \u043F\u0456\u0434\u043C\u0435\u0442", "Negative agreement: neither + auxiliary + subject")],
  ENOUGH_TOO_MUCH_MANY: [v("enough", "Enough + \u0456\u043C\u0435\u043D\u043D\u0438\u043A", "Enough + noun"), v("too_much", "Too much + \u043D\u0435\u0437\u043B\u0456\u0447\u0443\u0432\u0430\u043D\u0438\u0439 \u0456\u043C\u0435\u043D\u043D\u0438\u043A", "Too much + uncountable noun"), v("too_many", "Too many + \u0437\u043B\u0456\u0447\u0443\u0432\u0430\u043D\u0438\u0439 \u0456\u043C\u0435\u043D\u043D\u0438\u043A", "Too many + countable noun")],
  CLEFT_SENTENCES: [v("it", "It is / was \u2026 that \u2026", "It-cleft"), v("what", "What \u2026 is \u2026", "What-cleft")],
  MIXED_CONDITIONALS: [v("past_present", "\u041C\u0438\u043D\u0443\u043B\u0430 \u0443\u043C\u043E\u0432\u0430 \u2192 \u0442\u0435\u043F\u0435\u0440\u0456\u0448\u043D\u0456\u0439 \u0440\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442", "Past condition \u2192 present result"), v("present_past", "\u0422\u0435\u043F\u0435\u0440\u0456\u0448\u043D\u044F \u0443\u043C\u043E\u0432\u0430 \u2192 \u043C\u0438\u043D\u0443\u043B\u0438\u0439 \u0440\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442", "Present condition \u2192 past result")],
  THIRD_CONDITIONAL_VARIATIONS: [v("could", "Could have \u0443 \u0440\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442\u0456", "Third conditional with could have"), v("might", "Might have \u0443 \u0440\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442\u0456", "Third conditional with might have")],
  ADV_PASSIVES_REPORTING_VERBS: [v("impersonal", "It is said / believed that\u2026", "Impersonal reporting passive: it is said/believed that"), v("personal", "He is said / believed to\u2026", "Personal reporting passive: subject + is said/believed + to")],
  PARTICIPLE_CLAUSES: [v("active", "\u0410\u043A\u0442\u0438\u0432\u043D\u0430 \u0447\u0430\u0441\u0442\u0438\u043D\u0430 \u043D\u0430 -ing", "Active -ing participle clause"), v("passive", "\u041F\u0430\u0441\u0438\u0432\u043D\u0430 \u0447\u0430\u0441\u0442\u0438\u043D\u0430 \u0437 V3", "Passive past-participle clause")],
  REDUCED_RELATIVE_CLAUSES: [v("active", "\u0421\u043A\u043E\u0440\u043E\u0447\u0435\u043D\u043D\u044F \u0434\u043E -ing", "Active relative clause reduced to -ing"), v("passive", "\u0421\u043A\u043E\u0440\u043E\u0447\u0435\u043D\u043D\u044F \u0434\u043E V3", "Passive relative clause reduced to a past participle")],
  COMPLEX_PREPOSITIONS: [v("due_to", "Due to", "Due to"), v("thanks_to", "Thanks to", "Thanks to"), v("instead_of", "Instead of", "Instead of")],
  DESPITE_IN_SPITE_OF_ING: [v("despite", "Despite + \u0456\u043C\u0435\u043D\u043D\u0438\u043A / -ing", "Despite + noun / -ing"), v("in_spite_of", "In spite of + \u0456\u043C\u0435\u043D\u043D\u0438\u043A / -ing", "In spite of + noun / -ing")],
  WOULD_RATHER_PREFER: [v("rather", "Would rather + \u0434\u0456\u0454\u0441\u043B\u043E\u0432\u043E", "Would rather + bare infinitive"), v("prefer", "Would prefer to + \u0434\u0456\u0454\u0441\u043B\u043E\u0432\u043E", "Would prefer to + infinitive")],
  HAD_BETTER: [v("positive", "Had better + \u0434\u0456\u0454\u0441\u043B\u043E\u0432\u043E", "Had better + bare infinitive"), v("negative", "Had better not + \u0434\u0456\u0454\u0441\u043B\u043E\u0432\u043E", "Had better not + bare infinitive")],
  ADVANCED_MODALS_OF_DEDUCTION: [v("must_have", "Must have + V3", "Must have + past participle \u2014 past deduction"), v("might_have", "Might have + V3", "Might have + past participle \u2014 past possibility"), v("cant_have", "Can't have + V3", "Can't have + past participle \u2014 past impossibility")],
  COMPLEX_NOUN_PHRASES: [v("noun_modifier", "\u0406\u043C\u0435\u043D\u043D\u0438\u043A \u044F\u043A \u043E\u0437\u043D\u0430\u0447\u0435\u043D\u043D\u044F", "Noun used as a premodifier"), v("postmodifier", "\u0423\u0442\u043E\u0447\u043D\u0435\u043D\u043D\u044F \u043F\u0456\u0441\u043B\u044F \u0456\u043C\u0435\u043D\u043D\u0438\u043A\u0430", "Noun phrase with a prepositional postmodifier")],
  INDIRECT_SPEECH_QUESTION_FORMS: [v("wh", "\u0412\u0432\u0456\u0447\u043B\u0438\u0432\u0435 wh-\u0437\u0430\u043F\u0438\u0442\u0430\u043D\u043D\u044F", "Polite embedded wh-question, e.g. Could you tell me where\u2026"), v("yes_no", "\u0412\u0432\u0456\u0447\u043B\u0438\u0432\u0435 \u0437\u0430\u043F\u0438\u0442\u0430\u043D\u043D\u044F \u0437 if / whether", "Polite embedded yes/no question, e.g. I was wondering if\u2026")],
  PREP_DIRECTION: [v("to", "To \u2014 \u043D\u0430\u043F\u0440\u044F\u043C\u043E\u043A", "To \u2014 destination"), v("into", "Into \u2014 \u0432\u0441\u0435\u0440\u0435\u0434\u0438\u043D\u0443", "Into \u2014 movement inside"), v("out_of", "Out of \u2014 \u043D\u0430\u0437\u043E\u0432\u043D\u0456", "Out of \u2014 movement outside"), v("across", "Across \u2014 \u0447\u0435\u0440\u0435\u0437 \u043F\u043E\u0432\u0435\u0440\u0445\u043D\u044E", "Across \u2014 movement over a surface"), v("through", "Through \u2014 \u043A\u0440\u0456\u0437\u044C", "Through \u2014 movement within and out")],
  CORRELATIVE_CONJUNCTIONS: [v("either_or", "Either \u2026 or \u2026", "Either \u2026 or \u2026"), v("neither_nor", "Neither \u2026 nor \u2026", "Neither \u2026 nor \u2026"), v("both_and", "Both \u2026 and \u2026", "Both \u2026 and \u2026")]
}).map(([rule, variants]) => [rule, Object.freeze(variants)])));
var EMPTY = Object.freeze([]);
var getGrammarVariants = (rule) => GRAMMAR_VARIANTS[rule] || EMPTY;
var getGrammarVariant = (rule, id) => getGrammarVariants(rule).find((variant) => variant.id === id);
var grammarVariantLabel = (rule, id, locale = "uk-UA") => {
  const variant = getGrammarVariant(rule, id);
  return variant?.[String(locale).startsWith("uk") ? "uk" : "en"] || "";
};
function grammarVariantEvidenceFits(rule, id, fragment) {
  if (!getGrammarVariant(rule, id) || typeof fragment !== "string" || !fragment.trim()) return false;
  const words = fragment.toLowerCase().match(/[a-z]+/g) || [];
  if (rule === "DEMONSTRATIVES") return words.includes(id);
  if (rule === "ARTICLES" && id === "indefinite") return words.includes("a") || words.includes("an");
  if (rule === "ARTICLES" && id === "definite") return words.includes("the");
  return true;
}
function normalizeGrammarVariants(items, rule) {
  const result = /* @__PURE__ */ new Map();
  for (const item of Array.isArray(items) ? items.slice(0, 12) : []) {
    if (typeof item?.id !== "string" || !/^[a-z][a-z0-9_]{0,59}$/.test(item.id) || !["correct", "incorrect"].includes(item.outcome) || rule && !getGrammarVariant(rule, item.id)) continue;
    const prior = result.get(item.id);
    result.set(item.id, { id: item.id, outcome: prior?.outcome === "incorrect" ? "incorrect" : item.outcome });
  }
  return [...result.values()].sort((a, b) => a.id.localeCompare(b.id));
}

// ../../shared/grammarMastery.mjs
var GRAMMAR_MASTERY_VERSION = 3;
var REVIEW_INTERVAL2 = 14 * 864e5;
var OUTCOMES2 = /* @__PURE__ */ new Set(["correct", "incorrect", "untested", "uncertain", "seen"]);
function grammarAnswerMetadata(answer = {}) {
  const variants = normalizeGrammarVariants(answer.variants, answer.rule);
  return {
    ...variants.length ? { variants } : {},
    ...typeof answer.practiceId === "string" && answer.practiceId.trim() ? { practiceId: answer.practiceId.trim().slice(0, 200) } : {},
    ...typeof answer.sentence === "string" && answer.sentence.trim() ? { sentence: answer.sentence.trim().slice(0, 2e3) } : {},
    ...typeof answer.assisted === "boolean" ? { assisted: answer.assisted } : {}
  };
}
function normalizeAttempt(item, id = item?.id) {
  if (!item || typeof item !== "object") return null;
  const at = new Date(item.occurredAt ?? item.at ?? item.date).getTime();
  if (!Number.isFinite(at)) return null;
  const outcome = OUTCOMES2.has(item.outcome) ? item.outcome : Number.isFinite(item.score) ? item.score === 100 ? "correct" : "incorrect" : "uncertain";
  return {
    id: String(id ?? `legacy:${at}:${outcome}`),
    at,
    outcome,
    sentence: String(item.sentence ?? ""),
    assisted: item.assisted === true,
    ...grammarAnswerMetadata({ variants: ["correct", "incorrect"].includes(outcome) ? item.variants : [] })
  };
}
function reconcileGrammarHistory({ history = [], answers = [] } = {}) {
  const entries = /* @__PURE__ */ new Map();
  const represented = /* @__PURE__ */ new Set();
  const put = (attempt) => {
    if (!attempt) return;
    const prior = entries.get(attempt.id);
    const resolved = prior && prior.outcome !== "uncertain" ? prior : attempt;
    const variants = normalizeGrammarVariants([...prior?.variants || [], ...attempt.variants || []]);
    entries.set(attempt.id, {
      ...resolved,
      assisted: prior?.assisted === true || attempt.assisted,
      ...variants.length ? { variants } : {}
    });
  };
  for (const item of Array.isArray(history) ? history : []) put(normalizeAttempt(item));
  const linked = /* @__PURE__ */ new Set();
  for (const answer of Array.isArray(answers) ? answers : []) {
    let attempt = normalizeAttempt(answer, answer?.practiceId ?? `answer:${answer?.id ?? answer?.date}`);
    if (!attempt) continue;
    if (!answer.practiceId && !entries.has(attempt.id)) {
      const match = [...entries.values()].filter((item) => !linked.has(item.id) && !item.id.startsWith("answer:") && item.outcome === attempt.outcome && (!attempt.sentence.trim() || normalizePracticeSentence(attempt.sentence) === normalizePracticeSentence(item.sentence)) && Math.abs(item.at - attempt.at) < 2e3).sort((a, b) => Math.abs(a.at - attempt.at) - Math.abs(b.at - attempt.at))[0];
      if (match) {
        linked.add(match.id);
        attempt = {
          ...match,
          assisted: match.assisted || attempt.assisted,
          variants: normalizeGrammarVariants([...match.variants || [], ...attempt.variants || []])
        };
      }
    }
    if (!attempt.sentence.trim() && !answer.practiceId) {
      attempt.sentence = `Legacy answer ${attempt.id}`;
    }
    represented.add(attempt.id);
    put(attempt);
  }
  return { history: [...entries.values()].sort((a, b) => a.at - b.at || a.id.localeCompare(b.id)), represented };
}
function mergeGrammarHistory(record) {
  return reconcileGrammarHistory(record).history;
}
function getMissingGrammarAnswers({ rule, level = null, ...record }) {
  const { history, represented } = reconcileGrammarHistory(record);
  return history.filter((attempt) => !represented.has(attempt.id) && ["correct", "incorrect"].includes(attempt.outcome)).map((attempt) => ({
    id: `grammar:${rule}:${attempt.id}`,
    rule,
    level,
    score: attempt.outcome === "correct" ? 100 : 0,
    date: new Date(attempt.at).toISOString(),
    deviceId: null,
    practiceId: attempt.id,
    sentence: attempt.sentence,
    assisted: attempt.assisted,
    ...grammarAnswerMetadata({ ...attempt, rule })
  }));
}
function singleMastery(history) {
  let hadMistake = false;
  let learnedAt = null;
  let reviewedAt = null;
  let dueAt = null;
  let lastIndependent;
  const sentences = /* @__PURE__ */ new Set();
  for (const attempt of history) {
    const { at, outcome, assisted } = attempt;
    const sentence = normalizePracticeSentence(attempt.sentence);
    if (outcome === "incorrect") {
      hadMistake = true;
      learnedAt = null;
      reviewedAt = null;
      dueAt = at;
      sentences.clear();
      if (sentence) sentences.add(sentence);
      lastIndependent = attempt;
      continue;
    }
    if (assisted || outcome === "seen") {
      if (sentence) sentences.add(sentence);
      continue;
    }
    if (outcome !== "correct" || !sentence || sentences.has(sentence)) continue;
    sentences.add(sentence);
    if (learnedAt !== null && (dueAt === null || at < dueAt)) continue;
    lastIndependent = attempt;
    if (learnedAt === null) {
      learnedAt = at;
      dueAt = hadMistake ? at + REVIEW_INTERVAL2 : null;
    } else {
      reviewedAt = at;
      dueAt = null;
    }
  }
  const successfulUses = learnedAt === null ? 0 : reviewedAt === null ? 1 : 2;
  return {
    version: GRAMMAR_MASTERY_VERSION,
    status: learnedAt !== null ? "learned" : hadMistake ? "needs practice" : "not defined",
    learnedAt,
    reviewedAt,
    dueAt,
    successfulUses,
    stage: successfulUses,
    lastIndependent,
    history
  };
}
function getGrammarMastery(record = {}) {
  const history = mergeGrammarHistory(record);
  const definitions = getGrammarVariants(record.rule);
  if (!definitions.length) return singleMastery(history);
  const variants = definitions.map((definition) => {
    const attempts = history.flatMap((attempt) => {
      const evidence = normalizeGrammarVariants(attempt.variants, record.rule).find(({ id }) => id === definition.id);
      return evidence ? [{ ...attempt, outcome: evidence.outcome }] : [];
    });
    return {
      ...definition,
      ...singleMastery(attempts),
      tested: attempts.some(({ assisted, outcome }) => outcome === "incorrect" || !assisted && outcome === "correct")
    };
  });
  const learned = variants.filter(({ status }) => status === "learned").length;
  const tested = variants.filter((variant) => variant.tested).length;
  const complete = learned === variants.length;
  const legacy = singleMastery(history.filter((attempt) => !normalizeGrammarVariants(attempt.variants, record.rule).length));
  const classifiedAt = Math.max(-Infinity, ...history.filter((attempt) => !attempt.assisted && normalizeGrammarVariants(attempt.variants, record.rule).length).map(({ at }) => at));
  const legacyPending = legacy.status === "needs practice" && (!complete || legacy.lastIndependent.at >= classifiedAt);
  const weak = variants.some(({ status }) => status === "needs practice") || legacyPending;
  const due = variants.map(({ dueAt }) => dueAt).filter((value) => value !== null);
  const independent = variants.map(({ lastIndependent }) => lastIndependent).filter(Boolean).sort((a, b) => b.at - a.at)[0];
  return {
    version: GRAMMAR_MASTERY_VERSION,
    status: weak ? "needs practice" : complete ? "learned" : tested || legacy.status === "learned" ? "in progress" : "not defined",
    coverage: { tested, learned, total: variants.length },
    variants,
    legacyReview: complete && legacyPending,
    learnedAt: complete ? Math.max(...variants.map(({ learnedAt }) => learnedAt)) : null,
    reviewedAt: complete ? Math.max(0, ...variants.map(({ reviewedAt }) => reviewedAt || 0)) || null : null,
    dueAt: due.length ? Math.min(...due) : null,
    successfulUses: complete ? Math.min(...variants.map(({ successfulUses }) => successfulUses)) : 0,
    stage: learned,
    lastIndependent: independent || legacy.lastIndependent,
    history
  };
}

// ../web/src/utils/rules.js
var GrammarRule = Object.freeze({
  // --- A1 ---
  TO_BE: "TO_BE",
  THERE_IS_ARE: "THERE_IS_ARE",
  HAVE_HAVE_GOT: "HAVE_HAVE_GOT",
  POSSESSIVE_S: "POSSESSIVE_S",
  POSSESSIVE_ADJECTIVES: "POSSESSIVE_ADJECTIVES",
  ARTICLES: "ARTICLES",
  DEMONSTRATIVES: "DEMONSTRATIVES",
  PERSONAL_PRONOUNS: "PERSONAL_PRONOUNS",
  SIMPLE_ADJ: "SIMPLE_ADJ",
  PRESENT_SIMPLE_FREQ: "PRESENT_SIMPLE_FREQ",
  YES_NO_Q: "YES_NO_Q",
  WH_Q: "WH_Q",
  IMPERATIVES: "IMPERATIVES",
  CAN_CANT: "CAN_CANT",
  COUNT_UNCOUNT: "COUNT_UNCOUNT",
  BE_FROM_NATIONALITY: "BE_FROM_NATIONALITY",
  PRESENT_CONT_NOW: "PRESENT_CONT_NOW",
  PREP_PLACE: "PREP_PLACE",
  PREP_TIME: "PREP_TIME",
  ORDINALS_DATES: "ORDINALS_DATES",
  WOULD_LIKE_TO: "WOULD_LIKE_TO",
  LETS: "LETS",
  TOO_VERY: "TOO_VERY",
  // --- A2 ---
  PAST_SIMPLE: "PAST_SIMPLE",
  WAS_WERE: "WAS_WERE",
  PAST_CONTINUOUS: "PAST_CONTINUOUS",
  GOING_TO_PLANS: "GOING_TO_PLANS",
  WILL_PREDICTIONS: "WILL_PREDICTIONS",
  BE_GOING_TO_VS_WILL: "BE_GOING_TO_VS_WILL",
  MUST_MUSTNT: "MUST_MUSTNT",
  SHOULD_SHOULDNT: "SHOULD_SHOULDNT",
  HAVE_TO_DONT_HAVE_TO: "HAVE_TO_DONT_HAVE_TO",
  MAY_MIGHT: "MAY_MIGHT",
  COMPARATIVES: "COMPARATIVES",
  SUPERLATIVES: "SUPERLATIVES",
  ADVERBS_FREQUENCY_OFTEN_NEVER: "ADVERBS_FREQUENCY_OFTEN_NEVER",
  QUANTIFIERS_SOME_ANY_A_LOT_MUCH_MANY: "QUANTIFIERS_SOME_ANY_A_LOT_MUCH_MANY",
  LIKE_LOVE_HATE_ING: "LIKE_LOVE_HATE_ING",
  ZERO_CONDITIONAL: "ZERO_CONDITIONAL",
  FIRST_CONDITIONAL: "FIRST_CONDITIONAL",
  TIME_CLAUSE_FUTURE: "TIME_CLAUSE_FUTURE",
  HOW_OFTEN_LONG_MUCH: "HOW_OFTEN_LONG_MUCH",
  BECAUSE_SO_BUT_ALTHOUGH: "BECAUSE_SO_BUT_ALTHOUGH",
  BEFORE_AFTER_ING: "BEFORE_AFTER_ING",
  BE_GOOD_AT_INTERESTED_IN_ING: "BE_GOOD_AT_INTERESTED_IN_ING",
  MAKE_DO_DIFFERENCE: "MAKE_DO_DIFFERENCE",
  // --- B1 ---
  PRESENT_PERFECT: "PRESENT_PERFECT",
  SINCE_FOR: "SINCE_FOR",
  PRESENT_PERFECT_CONT: "PRESENT_PERFECT_CONT",
  ALREADY_YET_JUST: "ALREADY_YET_JUST",
  PAST_PERFECT: "PAST_PERFECT",
  USED_TO: "USED_TO",
  BE_USED_TO_GET_USED_TO: "BE_USED_TO_GET_USED_TO",
  SECOND_CONDITIONAL: "SECOND_CONDITIONAL",
  THIRD_CONDITIONAL: "THIRD_CONDITIONAL",
  WISH_PAST_PAST_PERFECT: "WISH_PAST_PAST_PERFECT",
  MODAL_PERFECTS: "MODAL_PERFECTS",
  GERUND_VS_INFINITIVE: "GERUND_VS_INFINITIVE",
  PASSIVE_VOICE_ALL_TENSES: "PASSIVE_VOICE_ALL_TENSES",
  GET_PAST_PARTICIPLE: "GET_PAST_PARTICIPLE",
  REPORTED_SPEECH: "REPORTED_SPEECH",
  QUESTION_TAGS: "QUESTION_TAGS",
  TOO_ENOUGH_SO_SUCH: "TOO_ENOUGH_SO_SUCH",
  RELATIVE_CLAUSES: "RELATIVE_CLAUSES",
  REFLEXIVE_PRONOUNS: "REFLEXIVE_PRONOUNS",
  ADVERBS_OF_MANNER: "ADVERBS_OF_MANNER",
  IN_ORDER_TO_SO_THAT: "IN_ORDER_TO_SO_THAT",
  MODALS_OF_PROBABILITY: "MODALS_OF_PROBABILITY",
  BE_SUPPOSED_TO: "BE_SUPPOSED_TO",
  LET_MAKE_ALLOW: "LET_MAKE_ALLOW",
  REPORTED_QUESTIONS: "REPORTED_QUESTIONS",
  CAUSATIVE_HAVE_GET: "CAUSATIVE_HAVE_GET",
  EACH_OTHER_ONE_ANOTHER: "EACH_OTHER_ONE_ANOTHER",
  SO_DO_I_NEITHER_DO_I: "SO_DO_I_NEITHER_DO_I",
  ENOUGH_TOO_MUCH_MANY: "ENOUGH_TOO_MUCH_MANY",
  // --- B2 ---
  CLEFT_SENTENCES: "CLEFT_SENTENCES",
  MIXED_CONDITIONALS: "MIXED_CONDITIONALS",
  THIRD_CONDITIONAL_VARIATIONS: "THIRD_CONDITIONAL_VARIATIONS",
  ADV_PASSIVES_REPORTING_VERBS: "ADV_PASSIVES_REPORTING_VERBS",
  PARTICIPLE_CLAUSES: "PARTICIPLE_CLAUSES",
  REDUCED_RELATIVE_CLAUSES: "REDUCED_RELATIVE_CLAUSES",
  COMPLEX_PREPOSITIONS: "COMPLEX_PREPOSITIONS",
  DESPITE_IN_SPITE_OF_ING: "DESPITE_IN_SPITE_OF_ING",
  WOULD_RATHER_PREFER: "WOULD_RATHER_PREFER",
  HAD_BETTER: "HAD_BETTER",
  ADVANCED_MODALS_OF_DEDUCTION: "ADVANCED_MODALS_OF_DEDUCTION",
  COMPLEX_NOUN_PHRASES: "COMPLEX_NOUN_PHRASES",
  INDIRECT_SPEECH_QUESTION_FORMS: "INDIRECT_SPEECH_QUESTION_FORMS",
  PREP_DIRECTION: "PREP_DIRECTION",
  CORRELATIVE_CONJUNCTIONS: "CORRELATIVE_CONJUNCTIONS"
});
var RULE_LABELS = Object.freeze({
  // A1
  TO_BE: "To be (am / is / are)",
  THERE_IS_ARE: "There is / There are",
  HAVE_HAVE_GOT: "Have / have got",
  POSSESSIVE_S: "Possessive 's",
  POSSESSIVE_ADJECTIVES: "Possessive adjectives",
  ARTICLES: "Articles (a / an / the)",
  DEMONSTRATIVES: "Demonstratives (this, that, these, those)",
  PERSONAL_PRONOUNS: "Personal pronouns",
  SIMPLE_ADJ: "Simple adjectives",
  PRESENT_SIMPLE_FREQ: "Present Simple",
  YES_NO_Q: "Yes/No questions",
  WH_Q: "Wh-questions",
  IMPERATIVES: "Imperatives",
  CAN_CANT: "Can / can\u2019t",
  COUNT_UNCOUNT: "Countable / uncountable nouns",
  BE_FROM_NATIONALITY: "Be from (nationality)",
  PRESENT_CONT_NOW: "Present Continuous (now)",
  PREP_PLACE: "Prepositions of place (in/on/under/next to)",
  PREP_TIME: "Prepositions of time",
  ORDINALS_DATES: "Ordinal numbers + dates",
  WOULD_LIKE_TO: "Would like to + verb",
  LETS: "Let\u2019s + verb",
  TOO_VERY: "Too / very",
  // A2
  PAST_SIMPLE: "Past Simple (regular/irregular)",
  WAS_WERE: "Was / were",
  PAST_CONTINUOUS: "Past Continuous",
  GOING_TO_PLANS: "Going to (plans)",
  WILL_PREDICTIONS: "Will (predictions)",
  BE_GOING_TO_VS_WILL: "Be going to vs will",
  MUST_MUSTNT: "Must / mustn\u2019t",
  SHOULD_SHOULDNT: "Should / shouldn\u2019t",
  HAVE_TO_DONT_HAVE_TO: "Have to / don\u2019t have to",
  MAY_MIGHT: "May / might",
  COMPARATIVES: "Comparatives (adj + -er / more)",
  SUPERLATIVES: "Superlatives (adj + -est / most)",
  ADVERBS_FREQUENCY_OFTEN_NEVER: "Adverbs of frequency (often, never)",
  QUANTIFIERS_SOME_ANY_A_LOT_MUCH_MANY: "Quantifiers (some, any, a lot of, much, many)",
  LIKE_LOVE_HATE_ING: "Like / love / hate + -ing",
  ZERO_CONDITIONAL: "Zero Conditional",
  FIRST_CONDITIONAL: "1st Conditional",
  TIME_CLAUSE_FUTURE: "Time clause future",
  HOW_OFTEN_LONG_MUCH: "How often / How long / How much",
  BECAUSE_SO_BUT_ALTHOUGH: "Because / so / but / although",
  BEFORE_AFTER_ING: "Before / after + -ing",
  BE_GOOD_AT_INTERESTED_IN_ING: "Be good at / interested in + -ing",
  MAKE_DO_DIFFERENCE: "Make / do / take difference",
  // B1
  PRESENT_PERFECT: "Present Perfect (have + V3)",
  SINCE_FOR: "Since / for",
  PRESENT_PERFECT_CONT: "Present Perfect Continuous",
  ALREADY_YET_JUST: "Already / yet / just",
  PAST_PERFECT: "Past Perfect",
  USED_TO: "Used to + V",
  BE_USED_TO_GET_USED_TO: "Be used to / get used to",
  SECOND_CONDITIONAL: "2nd Conditional",
  THIRD_CONDITIONAL: "3rd Conditional",
  WISH_PAST_PAST_PERFECT: "Wish + Past / Past Perfect",
  MODAL_PERFECTS: "Modal perfects (should have, could have)",
  GERUND_VS_INFINITIVE: "Gerund vs infinitive",
  PASSIVE_VOICE_ALL_TENSES: "Passive Voice",
  GET_PAST_PARTICIPLE: "Get + past participle",
  REPORTED_SPEECH: "Reported speech",
  QUESTION_TAGS: "Question tags",
  TOO_ENOUGH_SO_SUCH: "Too / enough / so / such",
  RELATIVE_CLAUSES: "Relative clauses (who, which, that, where)",
  REFLEXIVE_PRONOUNS: "Reflexive pronouns (myself, yourself)",
  ADVERBS_OF_MANNER: "Adverbs of manner",
  IN_ORDER_TO_SO_THAT: "In order to / so that",
  MODALS_OF_PROBABILITY: "Modal verbs of probability (must, might, can\u2019t)",
  BE_SUPPOSED_TO: "Be supposed to",
  LET_MAKE_ALLOW: "Let / make / allow",
  REPORTED_QUESTIONS: "Reported questions",
  CAUSATIVE_HAVE_GET: "Causative have/get",
  EACH_OTHER_ONE_ANOTHER: "Each other / one another",
  SO_DO_I_NEITHER_DO_I: "So do I / Neither do I",
  ENOUGH_TOO_MUCH_MANY: "Enough / too much / too many",
  // B2
  CLEFT_SENTENCES: "Cleft sentences (It is / What \u2026 is \u2026)",
  MIXED_CONDITIONALS: "Mixed conditionals",
  THIRD_CONDITIONAL_VARIATIONS: "3rd Conditional variations",
  ADV_PASSIVES_REPORTING_VERBS: "Advanced passives (with reporting verbs)",
  PARTICIPLE_CLAUSES: "Participle clauses",
  REDUCED_RELATIVE_CLAUSES: "Reduced relative clauses",
  COMPLEX_PREPOSITIONS: "Complex prepositions (due to, thanks to)",
  DESPITE_IN_SPITE_OF_ING: "Despite / in spite of + -ing",
  WOULD_RATHER_PREFER: "Would rather / prefer",
  HAD_BETTER: "Had better + verb",
  ADVANCED_MODALS_OF_DEDUCTION: "Advanced modals of deduction",
  COMPLEX_NOUN_PHRASES: "Complex noun phrases",
  INDIRECT_SPEECH_QUESTION_FORMS: "Question forms in indirect speech",
  CORRELATIVE_CONJUNCTIONS: "Correlative conjunctions (either...or / neither...nor / both...and)",
  PREP_DIRECTION: "Prepositions of direction"
});
var LEVEL_RULES = Object.freeze({
  A1: [
    GrammarRule.TO_BE,
    GrammarRule.THERE_IS_ARE,
    GrammarRule.HAVE_HAVE_GOT,
    GrammarRule.POSSESSIVE_S,
    GrammarRule.POSSESSIVE_ADJECTIVES,
    GrammarRule.ARTICLES,
    GrammarRule.DEMONSTRATIVES,
    GrammarRule.PERSONAL_PRONOUNS,
    GrammarRule.SIMPLE_ADJ,
    GrammarRule.PRESENT_SIMPLE_FREQ,
    GrammarRule.YES_NO_Q,
    GrammarRule.WH_Q,
    GrammarRule.IMPERATIVES,
    GrammarRule.CAN_CANT,
    GrammarRule.COUNT_UNCOUNT,
    GrammarRule.BE_FROM_NATIONALITY,
    GrammarRule.PRESENT_CONT_NOW,
    GrammarRule.PREP_PLACE,
    GrammarRule.PREP_TIME,
    GrammarRule.ORDINALS_DATES,
    GrammarRule.WOULD_LIKE_TO,
    GrammarRule.LETS,
    GrammarRule.TOO_VERY
  ],
  A2: [
    GrammarRule.PAST_SIMPLE,
    GrammarRule.WAS_WERE,
    GrammarRule.PAST_CONTINUOUS,
    GrammarRule.GOING_TO_PLANS,
    GrammarRule.WILL_PREDICTIONS,
    GrammarRule.BE_GOING_TO_VS_WILL,
    GrammarRule.MUST_MUSTNT,
    GrammarRule.SHOULD_SHOULDNT,
    GrammarRule.HAVE_TO_DONT_HAVE_TO,
    GrammarRule.MAY_MIGHT,
    GrammarRule.COMPARATIVES,
    GrammarRule.SUPERLATIVES,
    GrammarRule.ADVERBS_FREQUENCY_OFTEN_NEVER,
    GrammarRule.QUANTIFIERS_SOME_ANY_A_LOT_MUCH_MANY,
    GrammarRule.LIKE_LOVE_HATE_ING,
    GrammarRule.ZERO_CONDITIONAL,
    GrammarRule.FIRST_CONDITIONAL,
    GrammarRule.TIME_CLAUSE_FUTURE,
    GrammarRule.HOW_OFTEN_LONG_MUCH,
    GrammarRule.BECAUSE_SO_BUT_ALTHOUGH,
    GrammarRule.BEFORE_AFTER_ING,
    GrammarRule.BE_GOOD_AT_INTERESTED_IN_ING,
    GrammarRule.MAKE_DO_DIFFERENCE
  ],
  B1: [
    GrammarRule.PRESENT_PERFECT,
    GrammarRule.SINCE_FOR,
    GrammarRule.PRESENT_PERFECT_CONT,
    GrammarRule.ALREADY_YET_JUST,
    GrammarRule.PAST_PERFECT,
    GrammarRule.USED_TO,
    GrammarRule.BE_USED_TO_GET_USED_TO,
    GrammarRule.SECOND_CONDITIONAL,
    GrammarRule.THIRD_CONDITIONAL,
    GrammarRule.WISH_PAST_PAST_PERFECT,
    GrammarRule.MODAL_PERFECTS,
    GrammarRule.GERUND_VS_INFINITIVE,
    GrammarRule.PASSIVE_VOICE_ALL_TENSES,
    GrammarRule.GET_PAST_PARTICIPLE,
    GrammarRule.REPORTED_SPEECH,
    GrammarRule.QUESTION_TAGS,
    GrammarRule.TOO_ENOUGH_SO_SUCH,
    GrammarRule.RELATIVE_CLAUSES,
    GrammarRule.REFLEXIVE_PRONOUNS,
    GrammarRule.ADVERBS_OF_MANNER,
    GrammarRule.IN_ORDER_TO_SO_THAT,
    GrammarRule.MODALS_OF_PROBABILITY,
    GrammarRule.BE_SUPPOSED_TO,
    GrammarRule.LET_MAKE_ALLOW,
    GrammarRule.REPORTED_QUESTIONS,
    GrammarRule.CAUSATIVE_HAVE_GET,
    GrammarRule.EACH_OTHER_ONE_ANOTHER,
    GrammarRule.SO_DO_I_NEITHER_DO_I,
    GrammarRule.ENOUGH_TOO_MUCH_MANY
  ],
  B2: [
    GrammarRule.MIXED_CONDITIONALS,
    GrammarRule.ADV_PASSIVES_REPORTING_VERBS,
    GrammarRule.PARTICIPLE_CLAUSES,
    GrammarRule.REDUCED_RELATIVE_CLAUSES,
    GrammarRule.COMPLEX_PREPOSITIONS,
    GrammarRule.DESPITE_IN_SPITE_OF_ING,
    GrammarRule.WOULD_RATHER_PREFER,
    GrammarRule.HAD_BETTER,
    GrammarRule.ADVANCED_MODALS_OF_DEDUCTION,
    GrammarRule.COMPLEX_NOUN_PHRASES,
    GrammarRule.INDIRECT_SPEECH_QUESTION_FORMS,
    GrammarRule.PREP_DIRECTION,
    GrammarRule.CORRELATIVE_CONJUNCTIONS
  ],
  C1: [
    GrammarRule.CLEFT_SENTENCES,
    GrammarRule.THIRD_CONDITIONAL_VARIATIONS
  ]
});

// ../web/src/services/grammarService.js
function readStored(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
function repairGrammarAnswers(answers, state = readStored("goodlang_translation_practice_v1", {})) {
  const repaired = [];
  const positions = /* @__PURE__ */ new Map();
  for (const answer of Array.isArray(answers) ? answers : []) {
    const key = answer?.practiceId && answer.rule ? `${answer.rule}:${answer.practiceId}` : null;
    const index = key ? positions.get(key) : void 0;
    if (index !== void 0) {
      const prior = repaired[index];
      const original = prior.id?.startsWith("grammar:") && !answer.id?.startsWith("grammar:") ? answer : prior;
      repaired[index] = {
        ...original,
        assisted: prior.assisted === true || answer.assisted === true,
        ...prior.variants?.length || answer.variants?.length ? { variants: normalizeGrammarVariants([...prior.variants || [], ...answer.variants || []], answer.rule) } : {}
      };
      continue;
    }
    if (key) positions.set(key, repaired.length);
    repaired.push(answer);
  }
  const levels = new Map(Object.entries(LEVEL_RULES).flatMap(([level, rules]) => rules.map((rule) => [rule, level])));
  for (const [rule, skill] of Object.entries(state?.grammar ?? {})) {
    if (!levels.has(rule)) continue;
    repaired.push(...getMissingGrammarAnswers({
      rule,
      level: levels.get(rule),
      history: skill?.history,
      answers: repaired.filter((answer) => answer?.rule === rule)
    }));
  }
  return Array.isArray(answers) && repaired.length === answers.length && repaired.every((answer, index) => answer === answers[index]) ? answers : repaired;
}
function getGrammarMasteries(answers = readStored("answers_data", []), state = readStored("goodlang_translation_practice_v1", {})) {
  const byRule = /* @__PURE__ */ new Map();
  for (const answer of Array.isArray(answers) ? answers : []) {
    if (!answer?.rule) continue;
    if (!byRule.has(answer.rule)) byRule.set(answer.rule, []);
    byRule.get(answer.rule).push(answer);
  }
  const localGrammar = state?.grammar ?? {};
  const rules = /* @__PURE__ */ new Set([...byRule.keys(), ...Object.keys(localGrammar)]);
  return Object.fromEntries([...rules].map((rule) => [rule, getGrammarMastery({
    rule,
    answers: byRule.get(rule),
    history: localGrammar[rule]?.history
  })]));
}

// ../../shared/grammarPriorities.mjs
var GRAMMAR_PRIORITY_GROUPS = Object.freeze({
  common: Object.freeze({ weight: 80, rules: Object.freeze([
    "TO_BE",
    "THERE_IS_ARE",
    "HAVE_HAVE_GOT",
    "POSSESSIVE_S",
    "POSSESSIVE_ADJECTIVES",
    "ARTICLES",
    "DEMONSTRATIVES",
    "PERSONAL_PRONOUNS",
    "SIMPLE_ADJ",
    "PRESENT_SIMPLE_FREQ",
    "YES_NO_Q",
    "WH_Q",
    "IMPERATIVES",
    "CAN_CANT",
    "COUNT_UNCOUNT",
    "BE_FROM_NATIONALITY",
    "PRESENT_CONT_NOW",
    "PREP_PLACE",
    "PREP_TIME",
    "ORDINALS_DATES",
    "WOULD_LIKE_TO",
    "LETS",
    "TOO_VERY",
    "PAST_SIMPLE",
    "WAS_WERE",
    "PAST_CONTINUOUS",
    "GOING_TO_PLANS",
    "WILL_PREDICTIONS",
    "BE_GOING_TO_VS_WILL",
    "MUST_MUSTNT",
    "SHOULD_SHOULDNT",
    "HAVE_TO_DONT_HAVE_TO",
    "MAY_MIGHT",
    "COMPARATIVES",
    "SUPERLATIVES",
    "ADVERBS_FREQUENCY_OFTEN_NEVER",
    "QUANTIFIERS_SOME_ANY_A_LOT_MUCH_MANY",
    "LIKE_LOVE_HATE_ING",
    "ZERO_CONDITIONAL",
    "FIRST_CONDITIONAL",
    "TIME_CLAUSE_FUTURE",
    "HOW_OFTEN_LONG_MUCH",
    "BECAUSE_SO_BUT_ALTHOUGH",
    "BEFORE_AFTER_ING",
    "BE_GOOD_AT_INTERESTED_IN_ING",
    "MAKE_DO_DIFFERENCE",
    "PRESENT_PERFECT",
    "SINCE_FOR",
    "PRESENT_PERFECT_CONT",
    "ALREADY_YET_JUST",
    "USED_TO",
    "BE_USED_TO_GET_USED_TO",
    "SECOND_CONDITIONAL",
    "GERUND_VS_INFINITIVE",
    "REPORTED_SPEECH",
    "QUESTION_TAGS",
    "TOO_ENOUGH_SO_SUCH",
    "RELATIVE_CLAUSES",
    "REFLEXIVE_PRONOUNS",
    "ADVERBS_OF_MANNER",
    "MODALS_OF_PROBABILITY",
    "BE_SUPPOSED_TO",
    "LET_MAKE_ALLOW",
    "REPORTED_QUESTIONS",
    "EACH_OTHER_ONE_ANOTHER",
    "SO_DO_I_NEITHER_DO_I",
    "ENOUGH_TOO_MUCH_MANY",
    "COMPLEX_PREPOSITIONS",
    "DESPITE_IN_SPITE_OF_ING",
    "WOULD_RATHER_PREFER",
    "HAD_BETTER",
    "PREP_DIRECTION"
  ]) }),
  extended: Object.freeze({ weight: 15, rules: Object.freeze([
    "PAST_PERFECT",
    "THIRD_CONDITIONAL",
    "WISH_PAST_PAST_PERFECT",
    "MODAL_PERFECTS",
    "PASSIVE_VOICE_ALL_TENSES",
    "GET_PAST_PARTICIPLE",
    "IN_ORDER_TO_SO_THAT",
    "CAUSATIVE_HAVE_GET",
    "CLEFT_SENTENCES",
    "MIXED_CONDITIONALS",
    "ADVANCED_MODALS_OF_DEDUCTION",
    "COMPLEX_NOUN_PHRASES",
    "INDIRECT_SPEECH_QUESTION_FORMS",
    "CORRELATIVE_CONJUNCTIONS"
  ]) }),
  specialist: Object.freeze({ weight: 5, rules: Object.freeze([
    "THIRD_CONDITIONAL_VARIATIONS",
    "ADV_PASSIVES_REPORTING_VERBS",
    "PARTICIPLE_CLAUSES",
    "REDUCED_RELATIVE_CLAUSES"
  ]) })
});
var groups = Object.keys(GRAMMAR_PRIORITY_GROUPS);
var groupForRule = new Map(groups.flatMap((group) => GRAMMAR_PRIORITY_GROUPS[group].rules.map((rule) => [rule, group])));
var grammarPriorityGroup = (rule) => groupForRule.get(rule);
function availablePracticalGrammar(candidates) {
  const seen = /* @__PURE__ */ new Set();
  const known = candidates.filter(({ rule }) => {
    if (!groupForRule.has(rule) || seen.has(rule)) return false;
    seen.add(rule);
    return true;
  });
  return known.filter((item) => item.eligible !== false);
}
function selectPracticalGrammar(candidates, { recentRules = [], random = Math.random } = {}) {
  const available = availablePracticalGrammar(candidates);
  const buckets = groups.map((name) => ({
    ...GRAMMAR_PRIORITY_GROUPS[name],
    items: available.filter(({ rule }) => groupForRule.get(rule) === name)
  })).filter(({ items }) => items.length);
  if (!buckets.length) return null;
  const draw = () => Math.max(0, Math.min(1 - Number.EPSILON, Number(random()) || 0));
  let remaining = draw() * buckets.reduce((sum, { weight }) => sum + weight, 0);
  let bucket = buckets.at(-1);
  for (const candidate of buckets) {
    remaining -= candidate.weight;
    if (remaining < 0) {
      bucket = candidate;
      break;
    }
  }
  const priority = Math.min(...bucket.items.map((item) => item.priority ?? 0));
  const urgent = bucket.items.filter((item) => (item.priority ?? 0) === priority);
  const fresh = urgent.filter(({ rule }) => !recentRules.includes(rule));
  const oldest = Math.min(...urgent.map(({ rule }) => recentRules.indexOf(rule)));
  const choices = fresh.length ? fresh : urgent.filter(({ rule }) => recentRules.indexOf(rule) === oldest);
  return choices[Math.floor(draw() * choices.length)];
}

// ../../shared/phrasalVerbs.json
var phrasalVerbs_default = [
  {
    word: "get up",
    meaning: "leave your bed after sleeping",
    priority: 1
  },
  {
    word: "wake up",
    meaning: "stop sleeping",
    priority: 1
  },
  {
    word: "turn on",
    meaning: "make a device or light start working",
    priority: 1
  },
  {
    word: "turn off",
    meaning: "make a device or light stop working",
    priority: 1
  },
  {
    word: "put on",
    meaning: "dress yourself in an item of clothing",
    priority: 1
  },
  {
    word: "take off",
    meaning: "remove an item of clothing",
    priority: 1
  },
  {
    word: "pick up",
    meaning: "collect someone or something from a place",
    priority: 1
  },
  {
    word: "put down",
    meaning: "place something you are holding onto a surface",
    priority: 1
  },
  {
    word: "sit down",
    meaning: "move into a sitting position",
    priority: 1
  },
  {
    word: "stand up",
    meaning: "rise into a standing position",
    priority: 1
  },
  {
    word: "lie down",
    meaning: "move into a resting position with your body flat",
    priority: 1
  },
  {
    word: "look for",
    meaning: "try to find someone or something",
    priority: 1
  },
  {
    word: "look after",
    meaning: "take care of someone or something",
    priority: 1
  },
  {
    word: "find out",
    meaning: "learn information that you did not know",
    priority: 1
  },
  {
    word: "give up",
    meaning: "stop trying or stop doing an activity",
    priority: 1
  },
  {
    word: "come back",
    meaning: "return to the place where someone is",
    priority: 1
  },
  {
    word: "go back",
    meaning: "return to a place you were before",
    priority: 1
  },
  {
    word: "go out",
    meaning: "leave home for a social activity",
    priority: 1
  },
  {
    word: "come in",
    meaning: "enter the place where the speaker is",
    priority: 1
  },
  {
    word: "get in",
    meaning: "enter a car or another small enclosed space",
    priority: 1
  },
  {
    word: "get out",
    meaning: "leave a car or another enclosed space",
    priority: 1
  },
  {
    word: "get on",
    meaning: "enter a bus, train or other public transport",
    priority: 1
  },
  {
    word: "get off",
    meaning: "leave a bus, train or other public transport",
    priority: 1
  },
  {
    word: "call back",
    meaning: "phone someone who called you earlier",
    priority: 1
  },
  {
    word: "call off",
    meaning: "cancel a planned event or activity",
    priority: 1
  },
  {
    word: "put off",
    meaning: "delay doing something until later",
    priority: 1
  },
  {
    word: "run out of",
    meaning: "have no more of something left",
    priority: 1
  },
  {
    word: "hang out",
    meaning: "spend relaxed time with other people",
    priority: 1
  },
  {
    word: "come over",
    meaning: "visit someone at their home",
    priority: 1
  },
  {
    word: "write down",
    meaning: "record information in writing",
    priority: 1
  },
  {
    word: "fill in",
    meaning: "write the required information in a form",
    priority: 1
  },
  {
    word: "fill out",
    meaning: "complete a form with the required information",
    priority: 1
  },
  {
    word: "check in",
    meaning: "register your arrival at a hotel or airport",
    priority: 1
  },
  {
    word: "check out",
    meaning: "leave a hotel after settling your account",
    priority: 1
  },
  {
    word: "sign up",
    meaning: "register to join an activity or service",
    priority: 1
  },
  {
    word: "log in",
    meaning: "enter your details to access an online account",
    priority: 1
  },
  {
    word: "log out",
    meaning: "end your session in an online account",
    priority: 1
  },
  {
    word: "set up",
    meaning: "prepare or arrange something so it can be used",
    priority: 1
  },
  {
    word: "clean up",
    meaning: "make a dirty or untidy place clean",
    priority: 1
  },
  {
    word: "tidy up",
    meaning: "put things into their proper places",
    priority: 1
  },
  {
    word: "wash up",
    meaning: "wash the dishes after a meal",
    priority: 1
  },
  {
    word: "eat out",
    meaning: "have a meal in a restaurant instead of at home",
    priority: 1
  },
  {
    word: "throw away",
    meaning: "get rid of something by putting it in the rubbish",
    priority: 1
  },
  {
    word: "try on",
    meaning: "put on clothing briefly to see whether it fits",
    priority: 1
  },
  {
    word: "try out",
    meaning: "use or test something to see whether you like it",
    priority: 1
  },
  {
    word: "bring back",
    meaning: "return something to the place it came from",
    priority: 1
  },
  {
    word: "take back",
    meaning: "return something to the place you got it from",
    priority: 1
  },
  {
    word: "give back",
    meaning: "return something to the person it belongs to",
    priority: 1
  },
  {
    word: "work out",
    meaning: "find a solution by thinking about a problem",
    priority: 1
  },
  {
    word: "sort out",
    meaning: "deal with a problem and put things in order",
    priority: 1
  },
  {
    word: "figure out",
    meaning: "understand something after thinking about it",
    priority: 2
  },
  {
    word: "deal with",
    meaning: "take action to manage a problem or situation",
    priority: 2
  },
  {
    word: "look up",
    meaning: "find information in a reference source",
    priority: 2
  },
  {
    word: "look into",
    meaning: "investigate a problem or situation",
    priority: 2
  },
  {
    word: "look around",
    meaning: "explore a place to see what is there",
    priority: 2
  },
  {
    word: "look out",
    meaning: "be careful because there may be danger",
    priority: 2
  },
  {
    word: "watch out",
    meaning: "be alert to possible danger",
    priority: 2
  },
  {
    word: "calm down",
    meaning: "become less upset or excited",
    priority: 2
  },
  {
    word: "slow down",
    meaning: "move or do something less quickly",
    priority: 2
  },
  {
    word: "speed up",
    meaning: "move or do something more quickly",
    priority: 2
  },
  {
    word: "keep up with",
    meaning: "stay at the same pace or standard as someone",
    priority: 2
  },
  {
    word: "catch up with",
    meaning: "reach someone who is ahead of you",
    priority: 2
  },
  {
    word: "carry on",
    meaning: "continue doing something",
    priority: 2
  },
  {
    word: "go on",
    meaning: "continue an activity or situation",
    priority: 2
  },
  {
    word: "move on",
    meaning: "leave a situation behind and start something new",
    priority: 2
  },
  {
    word: "hold on",
    meaning: "wait for a short time",
    priority: 2
  },
  {
    word: "hang on",
    meaning: "wait briefly",
    priority: 2
  },
  {
    word: "hang up",
    meaning: "end a phone call",
    priority: 2
  },
  {
    word: "break down",
    meaning: "stop working because of a fault",
    priority: 2
  },
  {
    word: "break up",
    meaning: "end a romantic relationship",
    priority: 2
  },
  {
    word: "make up",
    meaning: "become friendly again after an argument",
    priority: 2
  },
  {
    word: "turn up",
    meaning: "increase the level of sound, heat or another setting",
    priority: 2
  },
  {
    word: "turn down",
    meaning: "reduce the level of sound, heat or another setting",
    priority: 2
  },
  {
    word: "turn out",
    meaning: "have a particular result that becomes clear later",
    priority: 2
  },
  {
    word: "end up",
    meaning: "reach a situation that was not originally planned",
    priority: 2
  },
  {
    word: "grow up",
    meaning: "develop from a child into an adult",
    priority: 2
  },
  {
    word: "bring up",
    meaning: "mention a subject in a conversation",
    priority: 2
  },
  {
    word: "show up",
    meaning: "arrive at a place where you are expected",
    priority: 2
  },
  {
    word: "turn around",
    meaning: "change direction to face the opposite way",
    priority: 2
  },
  {
    word: "come along",
    meaning: "go somewhere with another person",
    priority: 2
  },
  {
    word: "join in",
    meaning: "take part in an activity that other people are doing",
    priority: 2
  },
  {
    word: "drop off",
    meaning: "take someone or something to a place and leave them there",
    priority: 2
  },
  {
    word: "drop by",
    meaning: "visit someone briefly without a formal arrangement",
    priority: 2
  },
  {
    word: "pop in",
    meaning: "make a short informal visit",
    priority: 2
  },
  {
    word: "stop by",
    meaning: "visit a place briefly while going somewhere else",
    priority: 2
  },
  {
    word: "stay in",
    meaning: "remain at home instead of going out",
    priority: 2
  },
  {
    word: "stay up",
    meaning: "go to bed later than usual",
    priority: 2
  },
  {
    word: "sleep in",
    meaning: "sleep until later in the morning than usual",
    priority: 2
  },
  {
    word: "nod off",
    meaning: "fall asleep without intending to",
    priority: 2
  },
  {
    word: "doze off",
    meaning: "fall into a light sleep",
    priority: 2
  },
  {
    word: "do up",
    meaning: "fasten buttons or another fastening",
    priority: 2
  },
  {
    word: "zip up",
    meaning: "close something using its zip",
    priority: 2
  },
  {
    word: "wrap up",
    meaning: "cover something in paper or another material",
    priority: 2
  },
  {
    word: "pack up",
    meaning: "put your belongings together before leaving",
    priority: 2
  },
  {
    word: "clear up",
    meaning: "make a place tidy by removing things left around",
    priority: 2
  },
  {
    word: "clear out",
    meaning: "empty a place by removing things you no longer need",
    priority: 2
  },
  {
    word: "put away",
    meaning: "return something to the place where it is normally kept",
    priority: 2
  },
  {
    word: "put back",
    meaning: "return something to its previous place",
    priority: 2
  },
  {
    word: "take out",
    meaning: "remove something from inside another thing",
    priority: 2
  },
  {
    word: "bring in",
    meaning: "carry or introduce something into a place",
    priority: 2
  },
  {
    word: "let in",
    meaning: "allow someone to enter a place",
    priority: 2
  },
  {
    word: "let out",
    meaning: "allow someone to leave an enclosed place",
    priority: 2
  },
  {
    word: "lock up",
    meaning: "secure a building by locking its doors",
    priority: 2
  },
  {
    word: "shut down",
    meaning: "stop a machine or computer from operating",
    priority: 2
  },
  {
    word: "start up",
    meaning: "begin operating a machine or computer",
    priority: 2
  },
  {
    word: "plug in",
    meaning: "connect a device to an electrical supply",
    priority: 2
  },
  {
    word: "pull out",
    meaning: "remove something by pulling it from its position",
    priority: 2
  },
  {
    word: "hand in",
    meaning: "give completed work to the person responsible for it",
    priority: 2
  },
  {
    word: "hand out",
    meaning: "give something to each person in a group",
    priority: 2
  },
  {
    word: "send back",
    meaning: "return something by sending it to its original place",
    priority: 2
  },
  {
    word: "send out",
    meaning: "send something to several people or places",
    priority: 2
  },
  {
    word: "pay back",
    meaning: "return money that you borrowed",
    priority: 2
  },
  {
    word: "pay off",
    meaning: "finish paying all the money that you owe",
    priority: 2
  },
  {
    word: "save up",
    meaning: "keep money over time so you can buy something",
    priority: 2
  },
  {
    word: "cut down on",
    meaning: "reduce the amount of something you use or do",
    priority: 2
  },
  {
    word: "cut out",
    meaning: "stop consuming or doing something completely",
    priority: 2
  },
  {
    word: "get over",
    meaning: "recover from an illness or an upsetting experience",
    priority: 2
  },
  {
    word: "go through",
    meaning: "experience a difficult situation",
    priority: 2
  },
  {
    word: "sign in",
    meaning: "record your arrival or access an account",
    priority: 2
  },
  {
    word: "sign out",
    meaning: "record your departure or leave an account",
    priority: 2
  },
  {
    word: "come out",
    meaning: "become available to the public",
    priority: 2
  },
  {
    word: "ask for",
    meaning: "request something from someone",
    priority: 2
  },
  {
    word: "ask out",
    meaning: "invite someone on a romantic date",
    priority: 2
  },
  {
    word: "back up",
    meaning: "make an extra copy of digital information",
    priority: 2
  },
  {
    word: "back out",
    meaning: "decide not to do something you had agreed to do",
    priority: 2
  },
  {
    word: "break in",
    meaning: "enter a building by force",
    priority: 3
  },
  {
    word: "break into",
    meaning: "enter a place illegally by force",
    priority: 3
  },
  {
    word: "break out",
    meaning: "start suddenly, especially a fire or conflict",
    priority: 3
  },
  {
    word: "bring along",
    meaning: "take someone or something with you when you go somewhere",
    priority: 3
  },
  {
    word: "bring out",
    meaning: "release a new product or publication",
    priority: 3
  },
  {
    word: "bump into",
    meaning: "meet someone unexpectedly",
    priority: 3
  },
  {
    word: "burn out",
    meaning: "become exhausted after working too hard",
    priority: 3
  },
  {
    word: "carry out",
    meaning: "perform a task or follow a plan",
    priority: 3
  },
  {
    word: "catch on",
    meaning: "begin to understand something",
    priority: 3
  },
  {
    word: "check over",
    meaning: "examine something to make sure it is correct",
    priority: 3
  },
  {
    word: "cheer up",
    meaning: "become happier after feeling sad",
    priority: 3
  },
  {
    word: "chop up",
    meaning: "cut food into small pieces",
    priority: 3
  },
  {
    word: "come across",
    meaning: "find or meet something by chance",
    priority: 3
  },
  {
    word: "come down with",
    meaning: "begin to feel ill with a particular illness",
    priority: 3
  },
  {
    word: "come up",
    meaning: "arise as a subject or an unexpected issue",
    priority: 3
  },
  {
    word: "come up with",
    meaning: "think of an idea or solution",
    priority: 3
  },
  {
    word: "count on",
    meaning: "rely on someone or something",
    priority: 3
  },
  {
    word: "cross out",
    meaning: "draw a line through written text to remove it",
    priority: 3
  },
  {
    word: "cut back on",
    meaning: "reduce the amount of something you spend or use",
    priority: 3
  },
  {
    word: "dress up",
    meaning: "wear formal or special clothes",
    priority: 3
  },
  {
    word: "drop out",
    meaning: "leave a course or organised activity before finishing",
    priority: 3
  },
  {
    word: "fall apart",
    meaning: "break into pieces or stop holding together",
    priority: 3
  },
  {
    word: "fall behind",
    meaning: "make less progress than other people",
    priority: 3
  },
  {
    word: "fall out",
    meaning: "have an argument and stop being friendly",
    priority: 3
  },
  {
    word: "follow up",
    meaning: "take further action after an earlier conversation or event",
    priority: 3
  },
  {
    word: "get along with",
    meaning: "have a friendly relationship with someone",
    priority: 3
  },
  {
    word: "get around",
    meaning: "travel from place to place",
    priority: 3
  },
  {
    word: "get away",
    meaning: "leave your usual surroundings for a short break",
    priority: 3
  },
  {
    word: "get away with",
    meaning: "avoid punishment for something wrong you did",
    priority: 3
  },
  {
    word: "get back to",
    meaning: "contact someone again with a reply",
    priority: 3
  },
  {
    word: "get by",
    meaning: "manage despite having limited money or resources",
    priority: 3
  },
  {
    word: "get down to",
    meaning: "begin giving serious attention to a task",
    priority: 3
  },
  {
    word: "get together",
    meaning: "meet socially with other people",
    priority: 3
  },
  {
    word: "give away",
    meaning: "give something to someone without asking for payment",
    priority: 3
  },
  {
    word: "go ahead",
    meaning: "start or continue after getting permission",
    priority: 3
  },
  {
    word: "go away",
    meaning: "leave a place or disappear",
    priority: 3
  },
  {
    word: "go off",
    meaning: "make a sudden warning sound",
    priority: 3
  },
  {
    word: "go over",
    meaning: "review information carefully",
    priority: 3
  },
  {
    word: "go without",
    meaning: "manage while not having something you normally need",
    priority: 3
  },
  {
    word: "head back",
    meaning: "start returning to a place",
    priority: 3
  },
  {
    word: "head out",
    meaning: "leave a place to go somewhere",
    priority: 3
  },
  {
    word: "help out",
    meaning: "give someone practical help",
    priority: 3
  },
  {
    word: "hold up",
    meaning: "delay a person or activity",
    priority: 3
  },
  {
    word: "keep on",
    meaning: "continue doing an action",
    priority: 3
  },
  {
    word: "leave out",
    meaning: "fail to include someone or something",
    priority: 3
  },
  {
    word: "let down",
    meaning: "disappoint someone who trusted or expected help from you",
    priority: 3
  },
  {
    word: "look back on",
    meaning: "think about something that happened in the past",
    priority: 3
  },
  {
    word: "look forward to",
    meaning: "feel pleased about something that will happen",
    priority: 3
  },
  {
    word: "look through",
    meaning: "examine a group of things or read something quickly",
    priority: 3
  },
  {
    word: "make out",
    meaning: "see or hear something with difficulty",
    priority: 3
  },
  {
    word: "make up for",
    meaning: "do something good to compensate for a problem",
    priority: 3
  },
  {
    word: "miss out on",
    meaning: "lose an opportunity to enjoy or benefit from something",
    priority: 3
  },
  {
    word: "pass on",
    meaning: "give information or an item to another person",
    priority: 3
  },
  {
    word: "point out",
    meaning: "draw someone's attention to a fact or detail",
    priority: 3
  },
  {
    word: "put together",
    meaning: "assemble parts or prepare a complete piece of work",
    priority: 3
  },
  {
    word: "put up with",
    meaning: "accept an unpleasant situation without stopping it",
    priority: 3
  },
  {
    word: "reach out",
    meaning: "contact someone to offer or ask for help",
    priority: 3
  },
  {
    word: "rule out",
    meaning: "decide that something is not possible or suitable",
    priority: 3
  },
  {
    word: "run into",
    meaning: "meet someone unexpectedly",
    priority: 3
  },
  {
    word: "see off",
    meaning: "go with someone to say goodbye when they leave",
    priority: 3
  },
  {
    word: "settle down",
    meaning: "become calm and comfortable in one place or routine",
    priority: 3
  },
  {
    word: "show around",
    meaning: "take someone through a place and explain what is there",
    priority: 3
  },
  {
    word: "speak up",
    meaning: "speak more loudly so people can hear you",
    priority: 3
  },
  {
    word: "stick to",
    meaning: "continue following a plan or rule",
    priority: 3
  },
  {
    word: "switch on",
    meaning: "make a device start operating",
    priority: 3
  },
  {
    word: "switch off",
    meaning: "make a device stop operating",
    priority: 3
  },
  {
    word: "take after",
    meaning: "resemble an older family member",
    priority: 3
  },
  {
    word: "take over",
    meaning: "begin having control or responsibility for something",
    priority: 3
  },
  {
    word: "take up",
    meaning: "start a new hobby or regular activity",
    priority: 3
  },
  {
    word: "think over",
    meaning: "consider a decision carefully",
    priority: 3
  },
  {
    word: "use up",
    meaning: "consume all of something",
    priority: 3
  },
  {
    word: "wear out",
    meaning: "become too damaged or tired to be used",
    priority: 3
  },
  {
    word: "wind down",
    meaning: "relax gradually after being busy",
    priority: 3
  },
  {
    word: "work on",
    meaning: "spend time trying to improve or complete something",
    priority: 3
  }
];

// ../web/src/services/phrasalVerbPractice.js
var normalized2 = (word) => String(word ?? "").trim().toLowerCase();
var phrasalVerbs = new Set(phrasalVerbs_default.map(({ word }) => normalized2(word)));
function isPhrasalVerbExercise(exercise2) {
  return exercise2?.focus === "word" && phrasalVerbs.has(normalized2(exercise2.target?.word));
}
function vocabularyExerciseInstruction(exercise2) {
  return isPhrasalVerbExercise(exercise2) ? ["\u0412\u0438\u043A\u043E\u0440\u0438\u0441\u0442\u0430\u0439 \u0444\u0440\u0430\u0437\u043E\u0432\u0435 \u0434\u0456\u0454\u0441\u043B\u043E\u0432\u043E.", "Use a phrasal verb."] : ["", ""];
}
function hasUnusedTargetPhrasalVerb(exercise2, assessment) {
  return isPhrasalVerbExercise(exercise2) && !assessment?.revealed && ["correct", "incorrect"].includes(assessment?.meaning) && assessment.word === "untested" && !assessment.usedWords?.some(({ word }) => normalized2(word) === normalized2(exercise2.target.word));
}

// ../web/src/services/translationPractice.js
var STORAGE_KEY2 = "goodlang_translation_practice_v1";
var GRAMMAR_RULES = new Set(Object.values(GrammarRule));
var wordId = (word, meaning) => `${word}:${meaning}`;
function dueVocabularyRecords(knownWords, now) {
  return mergeVocabularyRecords(knownWords).filter((record) => record.word && !isVocabularyExcluded(record) && (record.definition || record.meaning)?.trim()).map((record) => ({ ...record, mastery: getVocabularyMastery(record) })).filter(({ mastery }) => mastery.dueAt === null ? mastery.status === "needsPractice" : mastery.dueAt <= now);
}
function vocabularyTarget(record) {
  const meaning = record.definition || record.meaning;
  return {
    id: record.senseId || wordId(record.word, meaning),
    word: record.word,
    meaning,
    ...getVocabularyLevelMetadata(record)
  };
}
function vocabularyCandidates({ state, knownWords, phrasalVerbs: phrasalVerbs2 = [], excluded = [], now }) {
  const available = ({ target }) => !(state.generationDeferrals?.[target.id] > now) && !excluded.some((item) => item.focus === "word" && item.target.id === target.id);
  const personal = dueVocabularyRecords(knownWords, now).map((record) => ({
    target: vocabularyTarget(record),
    record,
    reason: "review",
    weak: record.mastery.status === "needsPractice",
    priorSentences: (record.usageHistory ?? []).slice(-5).reverse().map((attempt) => attempt.sentence).filter(Boolean)
  })).filter(available);
  if (personal.length) return personal;
  const records = mergeVocabularyRecords(knownWords);
  const seen = /* @__PURE__ */ new Set();
  return (Array.isArray(phrasalVerbs2) ? phrasalVerbs2 : []).flatMap((entry) => {
    const word = String(entry?.word ?? "").trim().toLowerCase();
    const meaning = String(entry?.meaning ?? "").trim();
    if (!/^[a-z]+(?:[ '-][a-z]+)+$/.test(word) || word.length > 60 || !meaning || meaning.length > 160 || isVocabularyExcluded(entry) || seen.has(word)) return [];
    seen.add(word);
    const existing = records.filter((record2) => record2.word.toLowerCase() === word);
    if (existing.some((record2) => getVocabularyMastery(record2).status !== "inProgress")) return [];
    const record = findVocabularyRecord(existing, { word, definition: meaning }) || (existing.length === 1 ? existing[0] : null);
    return [{
      target: record ? vocabularyTarget(record) : { id: wordId(word, meaning), word, meaning },
      record,
      reason: "new",
      weak: false,
      priority: Math.max(1, Number(entry.priority) || 3),
      priorSentences: (record?.usageHistory ?? []).slice(-5).reverse().map((attempt) => attempt.sentence).filter(Boolean)
    }];
  }).filter(available);
}
var empty = () => ({ grammar: {}, vocabulary: {}, recent: [], position: 0, nextFocus: "grammar", generationDeferrals: {} });
function readTranslationPractice() {
  let state;
  try {
    state = { ...empty(), ...JSON.parse(localStorage.getItem(STORAGE_KEY2)) };
  } catch {
    state = empty();
  }
  return { ...state, grammar: getGrammarMasteries(void 0, state) };
}
function savePractice(state) {
  try {
    localStorage.setItem(STORAGE_KEY2, JSON.stringify(state));
  } catch {
  }
}
function recordTranslationShown({ id, focus = "grammar", rule, variantId, target, sentence }, now = Date.now()) {
  const state = readTranslationPractice();
  const existing = state.recent.find((item) => item.id === id);
  if (existing) return existing.help;
  state.recent = [...state.recent, {
    id,
    focus,
    rule: focus === "grammar" ? rule : null,
    variantId: focus === "grammar" ? variantId : null,
    targetId: focus === "word" ? target.id : null,
    sentence,
    shownAt: now
  }].slice(-16);
  state.position += 1;
  state.nextFocus = focus === "grammar" ? "word" : "grammar";
  savePractice(state);
}
function grammarCandidates({ state, rulePool = [], fixedRule, grammarStats = [], excluded = [], now }) {
  const stats = new Map(grammarStats.map((item) => [item.rule, item]));
  return availablePracticalGrammar(rulePool.filter((rule) => !fixedRule || rule === fixedRule).map((rule) => {
    const skill = state.grammar[rule] ?? stats.get(rule)?.mastery ?? getGrammarMastery({ rule });
    const parts = (skill.variants || getGrammarVariants(rule).map((part) => ({
      ...part,
      status: skill.status === "in progress" ? "not defined" : skill.status || "not defined",
      dueAt: skill.dueAt ?? null
    }))).filter(({ id }) => !excluded.some((item) => item.focus === "grammar" && item.rule === rule && (!item.variantId || item.variantId === id))).map((part) => {
      const weak = part.status === "needs practice" || skill.legacyReview === true;
      const due = part.dueAt != null && part.dueAt <= now;
      const isNew = part.status === "not defined";
      return {
        ...part,
        eligible: Boolean(fixedRule) || weak || due || isNew,
        priority: weak ? 0 : due ? 1 : isNew ? 2 : 3
      };
    }).filter(({ eligible }) => eligible);
    const priority = Math.min(...parts.map((part) => part.priority));
    return {
      rule,
      eligible: parts.length > 0,
      priority: skill.status === "needs practice" && priority === 2 ? 0 : priority,
      reason: priority < 2 || skill.status === "needs practice" ? "review" : priority === 2 ? "new" : "consolidate",
      variants: parts.filter((part) => part.priority === priority)
    };
  }));
}
function getCalibrationSettings(state = readTranslationPractice()) {
  const levels = Object.keys(LEVEL_RULES);
  const excluded = new Set(state.recent.filter((item) => item.focus === "grammar").map((item) => item.rule));
  const scores = [];
  for (const [rule, skill] of Object.entries(state.grammar)) {
    const history = skill.history || [];
    if (history.length) excluded.add(rule);
    for (const attempt of history) {
      if (["correct", "incorrect"].includes(attempt.outcome)) scores.push({ rule, ...attempt });
    }
  }
  const shownIds = new Set(state.recent.map((item) => item.id));
  const last = state.recent.slice().reverse().map(
    (item) => scores.find((score) => score.id === item.id && score.rule === item.rule)
  ).find(Boolean) || scores.filter((score) => !shownIds.has(score.id)).sort((a, b) => b.at - a.at)[0];
  const previousLevel = last && levels.findIndex((level) => LEVEL_RULES[level].includes(last.rule));
  const direction = last?.outcome === "incorrect" ? -1 : 1;
  const desired = last && previousLevel >= 0 ? Math.max(0, Math.min(levels.length - 1, previousLevel + direction)) : levels.indexOf("B1");
  const available = levels.map((level, index) => ({
    level,
    index,
    rulePool: LEVEL_RULES[level].filter((rule) => !excluded.has(rule))
  })).filter((item) => item.rulePool.length);
  available.sort((a, b) => Math.abs(a.index - desired) - Math.abs(b.index - desired) || direction * (b.index - a.index));
  return { level: available[0]?.level || levels[desired], rulePool: available[0]?.rulePool || [] };
}
function canUseTranslationExercise(exercise2, state = readTranslationPractice(), {
  knownWords = getLocalVocabularyWords(),
  phrasalVerbs: phrasalVerbs2 = [],
  now = Date.now(),
  fixedRule,
  ruleOnly = false,
  rulePool = [...GRAMMAR_RULES],
  resume = false,
  displayed = false
} = {}) {
  if (!["grammar", "word"].includes(exercise2?.focus)) return false;
  if (ruleOnly && (exercise2.focus !== "grammar" || exercise2.rule !== fixedRule)) return false;
  if (exercise2.focus === "word" && (typeof exercise2.target?.word !== "string" || !exercise2.target.word.trim() || typeof exercise2.target.meaning !== "string" || !exercise2.target.meaning.trim())) return false;
  if (exercise2.serverSelected) {
    const record = exercise2.focus === "word" ? findVocabularyRecord(knownWords, {
      word: exercise2.target.word,
      senseId: exercise2.target.id,
      definition: exercise2.target.meaning
    }) : null;
    const history2 = exercise2.focus === "grammar" ? state.grammar[exercise2.rule]?.history || [] : [...record?.usageHistory || [], ...state.vocabulary[exercise2.target.id]?.history || []];
    return !history2.some((attempt) => attempt.id === exercise2.id && ["correct", "incorrect", "untested", "seen"].includes(attempt.outcome));
  }
  if (exercise2.focus === "word" && (isVocabularyExcluded(exercise2.target) || legacyVocabularyTargetCorrection(exercise2.target))) return false;
  const shown = state.recent.find(({ id }) => id === exercise2.id);
  if (resume && (shown || displayed)) {
    if (exercise2.focus === "grammar" && (!GRAMMAR_RULES.has(exercise2.rule) || exercise2.variantId != null && !getGrammarVariant(exercise2.rule, exercise2.variantId))) return false;
    const record = exercise2.focus === "word" ? findVocabularyRecord(knownWords, {
      word: exercise2.target?.word,
      senseId: exercise2.target?.id,
      definition: exercise2.target?.meaning
    }) : null;
    const history2 = exercise2.focus === "grammar" ? state.grammar[exercise2.rule]?.history || [] : [...record?.usageHistory || [], ...state.vocabulary[exercise2.target?.id]?.history || []];
    return !history2.some((attempt) => attempt.id === exercise2.id && ["correct", "incorrect", "untested", "seen"].includes(attempt.outcome));
  }
  if (exercise2.focus === "grammar" && (!GRAMMAR_RULES.has(exercise2.rule) || !getGrammarVariant(exercise2.rule, exercise2.variantId))) return false;
  const lexical = vocabularyCandidates({ state, knownWords, phrasalVerbs: phrasalVerbs2, now });
  const probe = { word: exercise2.target?.word, senseId: exercise2.target?.id, definition: exercise2.target?.meaning };
  const word = exercise2.focus === "word" ? lexical.find(({ target, record }) => record ? findVocabularyRecord([record], probe) : target.word === probe.word && target.id === probe.senseId && target.meaning === probe.definition) : null;
  if (exercise2.focus === "word" && !word) return false;
  const history = exercise2.focus === "word" ? word.record?.usageHistory : state.grammar[exercise2.rule]?.history;
  if (history?.some((attempt) => attempt.id === exercise2.id && ["correct", "incorrect", "untested", "seen"].includes(attempt.outcome))) return false;
  if (shown) return state.recent.at(-1)?.id === exercise2.id;
  if (exercise2.focus === "grammar" && rulePool) {
    const candidates = grammarCandidates({ state, rulePool, fixedRule, now });
    const target = candidates.find(({ rule }) => rule === exercise2.rule);
    if (!target || !target.variants.some(({ id }) => id === exercise2.variantId)) return false;
    const group = grammarPriorityGroup(target.rule);
    const priority = Math.min(...candidates.filter(({ rule }) => grammarPriorityGroup(rule) === group).map(({ priority: priority2 }) => priority2));
    if (target.priority > priority) return false;
  }
  if (exercise2.focus === "grammar" && fixedRule !== exercise2.rule) {
    const skill = state.grammar[exercise2.rule];
    if (skill?.status === "learned" && (skill.dueAt === null || skill.dueAt > now)) return false;
  }
  const nextFocus = rulePool ? chooseTranslationTargets({ state, rulePool, fixedRule, ruleOnly, knownWords, phrasalVerbs: phrasalVerbs2, now })?.focus : state.nextFocus === "word" && lexical.length ? "word" : "grammar";
  return exercise2.focus === nextFocus;
}
function recordTranslationHelp(id, help) {
  const state = readTranslationPractice();
  const shown = state.recent.find((item) => item.id === id);
  if (!shown) return;
  shown.help = help;
  savePractice(state);
}
function recordTranslationOutcome(task, result, {
  assisted = false,
  wordHint = false,
  grammarHint = false,
  now = Date.now(),
  locale = "uk-UA"
} = {}) {
  const state = readTranslationPractice();
  const updated = {};
  if (task.focus === "word") {
    const legacyTarget = legacyVocabularyTargetCorrection(task.target);
    const target = result.target || legacyTarget;
    if (target?.word && target.word !== task.target.word) {
      correctLocalVocabularyTarget(task.target, target, { locale, now });
      task = { ...task, target };
      if (legacyTarget && result.word === "untested" && result.meaning === "correct" && result.usedWords?.some((item) => item.word === target.word)) result = { ...result, word: "correct" };
    }
  }
  if (task.focus === "word" && result.word) {
    const observed = result.usedWords?.find((item2) => item2.word === task.target.word);
    const unusedPhrasalVerb = hasUnusedTargetPhrasalVerb(task, result);
    const item = recordVocabularyPracticeOutcome(task, unusedPhrasalVerb ? "incorrect" : result.word, {
      assisted: assisted || wordHint,
      now,
      locale,
      translation: observed?.translation || result.wordTranslation || task.target.translation,
      recordId: observed?.recordId,
      level: Object.hasOwn(result, "wordLevel") ? result.wordLevel : observed && (!Object.hasOwn(observed, "levelVersion") || hasVocabularyLevelAssessment(observed)) ? observed.level : void 0
    });
    if (item) {
      if (state.generationDeferrals) delete state.generationDeferrals[task.target.id];
      state.vocabulary[task.target.id] = {
        ...item.mastery,
        stage: item.mastery.successfulUses,
        target: task.target,
        history: item.usageHistory.slice(-16).map((entry) => ({
          ...entry,
          at: Date.parse(entry.occurredAt)
        }))
      };
      updated.word = true;
      if (unusedPhrasalVerb && !assisted && !wordHint && item.status === "needsPractice") updated.queuedPhrasalVerb = true;
    }
  }
  const observedWords = (result.meaning === "uncertain" ? [] : result.usedWords || []).filter((item) => task.focus !== "word" || item.word !== task.target.word);
  if (observedWords.length) {
    recordObservedVocabulary(task, observedWords, { assisted, now, locale });
    updated.vocabulary = true;
  }
  const grammarResults = /* @__PURE__ */ new Map();
  if (task.focus === "grammar" && GRAMMAR_RULES.has(task.rule) && result.grammar) {
    grammarResults.set(task.rule, { outcome: result.grammar, assisted: assisted || grammarHint });
  }
  if (!assisted && result.meaning !== "uncertain") {
    for (const item of result.otherGrammar ?? []) {
      if (GRAMMAR_RULES.has(item?.rule) && item.outcome === "incorrect") {
        grammarResults.set(item.rule, { outcome: "incorrect", assisted: grammarHint || wordHint });
      }
    }
    for (const item of result.usedGrammar ?? []) {
      if (GRAMMAR_RULES.has(item?.rule) && item.outcome === "correct" && !grammarResults.has(item.rule)) {
        grammarResults.set(item.rule, { outcome: "correct", assisted: grammarHint || wordHint });
      }
    }
    for (const check of result.grammarChecks ?? []) {
      if (!getGrammarVariant(check?.rule, check.variantId) || !["correct", "incorrect"].includes(check.outcome)) continue;
      const previous = grammarResults.get(check.rule);
      const outcome = previous?.outcome === "incorrect" || check.outcome === "incorrect" ? "incorrect" : "correct";
      grammarResults.set(check.rule, { outcome, assisted: grammarHint || wordHint });
    }
  }
  for (const [rule, evaluation] of grammarResults) {
    const history = state.grammar[rule]?.history ?? [];
    if (history.some(({ id, outcome }) => id === task.id && outcome !== "uncertain")) continue;
    const variants = normalizeGrammarVariants((result.meaning === "uncertain" ? [] : result.grammarChecks || []).filter((check) => check.rule === rule).map((check) => ({ id: check.variantId, outcome: check.outcome })), rule);
    state.grammar[rule] = getGrammarMastery({ rule, history: [
      ...history,
      { id: task.id, at: now, sentence: task.sentence, ...evaluation, ...variants.length ? { variants } : {} }
    ] });
    if (variants.length) {
      updated.grammarResults ??= {};
      updated.grammarResults[rule] = { outcome: evaluation.outcome, variants };
    }
    if (task.focus === "grammar" && rule === task.rule) updated.grammar = true;
    else if (evaluation.outcome === "incorrect") (updated.otherGrammar ??= []).push(rule);
    else if (evaluation.outcome === "correct") (updated.usedGrammar ??= []).push(rule);
  }
  if (!assisted && result.meaning !== "uncertain") {
    for (const item of result.otherWords ?? []) {
      const matching = findVocabularyRecord(getLocalVocabularyWords(locale), { word: item.word, definition: item.meaning });
      const target = vocabularyTarget(matching || { word: item.word, meaning: item.meaning });
      const previous = state.vocabulary[target.id];
      if (previous?.history.some(({ id }) => id === task.id)) continue;
      const observation = recordVocabularyPracticeOutcome(
        { ...task, target },
        ["word_fit", "spelling", "omission"].includes(item.kind) ? "incorrect" : "untested",
        {
          now,
          targeted: false,
          locale,
          level: item.level,
          translation: item.translation
        }
      );
      if (observation) state.vocabulary[target.id] = {
        ...observation.mastery,
        stage: observation.mastery.successfulUses,
        target,
        history: observation.usageHistory.slice(-16).map((entry) => ({ ...entry, at: Date.parse(entry.occurredAt) }))
      };
    }
  }
  savePractice(state);
  return updated;
}
function chooseTranslationTargets({
  state = readTranslationPractice(),
  rulePool = [...GRAMMAR_RULES],
  fixedRule,
  ruleOnly = false,
  grammarStats = [],
  knownWords = getLocalVocabularyWords(),
  phrasalVerbs: phrasalVerbs2 = [],
  previous = "",
  excluded = [],
  now = Date.now(),
  random = Math.random
}) {
  const lexical = ruleOnly ? [] : vocabularyCandidates({ state, knownWords, phrasalVerbs: phrasalVerbs2, excluded, now });
  const recentWords = new Set(state.recent.filter(({ targetId }) => targetId).slice(-3).map(({ targetId }) => targetId));
  const recentRules = state.recent.filter(({ rule }) => rule).slice(-3).map(({ rule }) => rule);
  const pick = (items) => items[Math.floor(random() * items.length)];
  const recentSentences = [...new Set([previous, ...state.recent.slice(-4).reverse().map(({ sentence }) => sentence)].filter(Boolean))];
  const grammar = grammarCandidates({ state, rulePool, fixedRule, grammarStats, excluded, now });
  const focus = lexical.length && (state.nextFocus === "word" || !grammar.length) ? "word" : "grammar";
  if (focus === "grammar") {
    const selected2 = selectPracticalGrammar(grammar, { recentRules, random });
    if (!selected2) return null;
    const recentVariants = state.recent.filter((item) => item.rule === selected2.rule).slice(-3).map((item) => item.variantId);
    const fresh2 = selected2.variants.filter(({ id }) => !recentVariants.includes(id));
    const variant = pick(fresh2.length ? fresh2 : selected2.variants);
    const seenSentences = [...new Set((state.grammar[selected2.rule]?.history || []).slice().reverse().map(({ sentence }) => sentence).filter(Boolean))].slice(0, 64);
    return { focus, rule: selected2.rule, variantId: variant.id, target: null, reason: selected2.reason, recentSentences, seenSentences };
  }
  const weak = lexical.filter((item) => item.weak);
  const priority = Math.min(...lexical.map((item) => item.priority ?? 0));
  const urgent = weak.length ? weak : lexical.filter((item) => (item.priority ?? 0) === priority);
  const fresh = urgent.filter(({ target }) => !recentWords.has(target.id) && !recentWords.has(wordId(target.word, target.meaning)));
  const selected = pick(fresh.length ? fresh : urgent);
  return selected ? {
    focus,
    rule: null,
    target: selected.target,
    reason: selected.reason,
    seenSentences: [...new Set((selected.record?.usageHistory || []).slice().reverse().map(({ sentence }) => sentence).filter(Boolean))].slice(0, 64),
    recentSentences: [.../* @__PURE__ */ new Set([...selected.priorSentences, ...recentSentences])].slice(0, 5)
  } : null;
}
async function requestTranslationExercise(settings, generate, { now = settings.now ?? Date.now() } = {}) {
  const practice = chooseTranslationTargets({ ...settings, now });
  if (!practice) throw Object.assign(new Error("No exercise targets are available."), { code: "PRACTICE_QUEUE_EMPTY" });
  const result = await generate(practice);
  const correction = result?.exercise?.targetCorrection;
  if (correction) correctLocalVocabularyTarget(correction.from, correction.to, { locale: settings.locale, now });
  return result;
}

// ../../shared/grammarLevel.mjs
var GRAMMAR_LEVEL_LABELS = Object.freeze({
  A1: "Beginner",
  A2: "Beginner",
  B1: "Intermediate",
  B2: "Intermediate",
  C1: "Advanced",
  C2: "Advanced"
});
function grammarLevelSummary(inferred = {}, overall = {}) {
  const value = String(inferred?.level || "").toUpperCase();
  const cefrLevel = Object.hasOwn(GRAMMAR_LEVEL_LABELS, value) ? value : null;
  const attemptsLeft = Math.max(0, Math.ceil(Number(overall?.attemptsLeft) || 0));
  const isAssessing = attemptsLeft > 0 || !cefrLevel;
  return { cefrLevel, label: isAssessing ? "Still assessing" : GRAMMAR_LEVEL_LABELS[cefrLevel], attemptsLeft, isAssessing };
}

// ../web/src/services/dataService.js
import { callDataSyncApi } from "../services/learningPlatform.mjs";

// ../web/src/services/events.js
var listeners = {};
function emit(event, payload) {
  (listeners[event] || []).forEach((fn) => fn(payload));
}

// ../web/src/services/dataService.js
var STORAGE_KEY3 = "answers_data";
var STORAGE_KEY_SEED = "samples_seed";
var STORAGE_KEY_SKIP = "samples_skip";
var STORAGE_KEY_LAST_SYNC = "answers_lastSync";
var STORAGE_KEY_SEED_UPDATED = "seed_updatedAt";
var STORAGE_KEY_DEVICE_ID = "device_id";
var STORAGE_KEY_PAYMENT_INTENT_ENABLED = "payment_intent_enabled";
var STORAGE_KEY_PROMO_CODE = "promo_code";
var STORAGE_KEY_PDF_DOWNLOADS = "pdf_downloads";
var CHUNK_SIZE = 100;
function setPdfDownloads(number2) {
  localStorage.setItem(STORAGE_KEY_PDF_DOWNLOADS, String(number2));
}
function getPdfDownloads() {
  const raw = localStorage.getItem(STORAGE_KEY_PDF_DOWNLOADS);
  if (raw === null) return 0;
  const parsed = parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}
function setPromoCode(code) {
  const normalized3 = code.trim().toUpperCase();
  localStorage.setItem(STORAGE_KEY_PROMO_CODE, normalized3);
}
function getPromoCode() {
  const value = localStorage.getItem(STORAGE_KEY_PROMO_CODE);
  return value || null;
}
function clearPromoCode() {
  localStorage.removeItem(STORAGE_KEY_PROMO_CODE);
}
function setPaymentIntent(value) {
  localStorage.setItem(STORAGE_KEY_PAYMENT_INTENT_ENABLED, value);
}
function getPaymentIntent() {
  const value = localStorage.getItem(STORAGE_KEY_PAYMENT_INTENT_ENABLED);
  return value === "true";
}
function chunkArray(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}
function mergeAnswersById(localAll, serverAnswers, serverTime) {
  const map = /* @__PURE__ */ new Map();
  for (const a of localAll) {
    if (a?.id) map.set(a.id, a);
  }
  for (const a of serverAnswers || []) {
    if (!a?.id) continue;
    map.set(a.id, {
      id: a.id,
      rule: a.rule,
      score: a.score,
      level: a.level ?? null,
      date: a.date,
      deviceId: a.deviceId ?? null,
      _serverUpdatedAt: serverTime ?? null,
      ...grammarAnswerMetadata(map.get(a.id)),
      ...grammarAnswerMetadata(a),
      assisted: a.assisted === true || map.get(a.id)?.assisted === true
    });
  }
  return [...map.values()].sort((x, y) => new Date(x.date) - new Date(y.date));
}
async function syncWithServer() {
  let lastServerSync = localStorage.getItem(STORAGE_KEY_LAST_SYNC) || "1970-01-01T00:00:00.000Z";
  const all = getAnswers();
  const recentLocal = all.filter((a) => !a._serverUpdatedAt);
  const seedLocal = {
    seed: Number(localStorage.getItem(STORAGE_KEY_SEED)) || 0,
    skip: Number(localStorage.getItem(STORAGE_KEY_SKIP)) || 0,
    updatedAt: localStorage.getItem(STORAGE_KEY_SEED_UPDATED) || null
  };
  const localVocabulary = getLocalVocabularyRecords().filter((word) => word._synced !== true);
  const chunks = chunkArray(recentLocal, CHUNK_SIZE);
  let mergedAll = all;
  if (chunks.length === 0) {
    const payload = {
      since: lastServerSync,
      deviceId: getDeviceId(),
      answers: [],
      seedState: seedLocal,
      vocabulary: localVocabulary
    };
    const server = await callDataSyncApi(payload);
    if (!server?.isSuccess) return;
    mergedAll = mergeAnswersById(getAnswers(), server.answers, server.serverTime);
    saveAnswers(mergedAll);
    if (localVocabulary.length) markLocalVocabularySynced(localVocabulary);
    if (server.vocabulary) mergeVocabularyWords(server.vocabulary);
    if (server.seedState?.updatedAt) {
      const serverUpdated = new Date(server.seedState.updatedAt);
      const localUpdated = localStorage.getItem(STORAGE_KEY_SEED_UPDATED) ? new Date(localStorage.getItem(STORAGE_KEY_SEED_UPDATED)) : null;
      if (!localUpdated || serverUpdated > localUpdated) {
        saveSeed({ seed: server.seedState.seed, skip: server.seedState.skip }, true);
        localStorage.setItem(STORAGE_KEY_SEED_UPDATED, server.seedState.updatedAt);
      }
    }
    if (server.serverTime) {
      localStorage.setItem(STORAGE_KEY_LAST_SYNC, server.serverTime);
    }
    return;
  }
  for (const answersChunk of chunks) {
    const payload = {
      since: lastServerSync,
      deviceId: getDeviceId(),
      answers: answersChunk,
      seedState: seedLocal,
      vocabulary: localVocabulary
    };
    const server = await callDataSyncApi(payload);
    if (!server?.isSuccess) return;
    mergedAll = mergeAnswersById(getAnswers(), server.answers, server.serverTime);
    saveAnswers(mergedAll);
    if (localVocabulary.length) markLocalVocabularySynced(localVocabulary);
    if (server.vocabulary) mergeVocabularyWords(server.vocabulary);
    if (server.serverTime) {
      lastServerSync = server.serverTime;
      localStorage.setItem(STORAGE_KEY_LAST_SYNC, server.serverTime);
    }
    if (server.seedState?.updatedAt) {
      const serverUpdated = new Date(server.seedState.updatedAt);
      const localUpdated = localStorage.getItem(STORAGE_KEY_SEED_UPDATED) ? new Date(localStorage.getItem(STORAGE_KEY_SEED_UPDATED)) : null;
      if (!localUpdated || serverUpdated > localUpdated) {
        saveSeed({ seed: server.seedState.seed, skip: server.seedState.skip }, true);
        localStorage.setItem(STORAGE_KEY_SEED_UPDATED, server.seedState.updatedAt);
      }
    }
  }
  emit("weeklyProgressUpdate");
}
function uuidv4() {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = Math.random() * 16 | 0;
    const v2 = c === "x" ? r : r & 3 | 8;
    return v2.toString(16);
  });
}
function getDeviceId() {
  let id = localStorage.getItem(STORAGE_KEY_DEVICE_ID);
  if (!id) {
    id = uuidv4();
    localStorage.setItem(STORAGE_KEY_DEVICE_ID, id);
  }
  return id;
}
function saveAnswers(data) {
  localStorage.setItem(STORAGE_KEY3, JSON.stringify(data));
}
function saveSeed({ seed, skip }, keepTimestamp = false) {
  localStorage.setItem(STORAGE_KEY_SEED, seed);
  localStorage.setItem(STORAGE_KEY_SKIP, skip);
  if (!keepTimestamp) {
    const updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    localStorage.setItem(STORAGE_KEY_SEED_UPDATED, updatedAt);
  }
}
function getSeed() {
  let seed = localStorage.getItem(STORAGE_KEY_SEED);
  let skip = localStorage.getItem(STORAGE_KEY_SKIP);
  if (seed == null) {
    seed = Math.floor(Math.random() * 1e6);
    localStorage.setItem(STORAGE_KEY_SEED, seed);
    localStorage.setItem(STORAGE_KEY_SEED_UPDATED, (/* @__PURE__ */ new Date()).toISOString());
  }
  if (skip == null) skip = 0;
  return { seed: Number(seed), skip: Number(skip) };
}
function addAnswer(scores, rules, level, { now = Date.now(), ...context } = {}) {
  const deviceId = getDeviceId();
  const date = new Date(now).toISOString();
  const data = [...getAnswers()];
  for (let i = 0; i < rules.length; i++) {
    if (context.practiceId && data.some((answer2) => answer2.rule === rules[i] && answer2.practiceId === context.practiceId)) continue;
    const answer = {
      id: uuidv4(),
      // stable unique id for this answer
      rule: rules[i],
      score: Number(scores[i]) * 100,
      level: level ?? null,
      date,
      deviceId,
      ...grammarAnswerMetadata({ ...context, rule: rules[i] })
    };
    data.push(answer);
  }
  saveAnswers(data);
}
function getAnswers() {
  try {
    const data = localStorage.getItem(STORAGE_KEY3);
    const stored = JSON.parse(data) ?? [];
    const answers = repairGrammarAnswers(stored);
    if (answers !== stored) {
      try {
        saveAnswers(answers);
      } catch {
      }
    }
    return answers;
  } catch {
    return [];
  }
}
function averageAccuracyPercent(items) {
  if (!items.length) return 0;
  const correctAttempts = items.filter((item) => item?.score === 100).length;
  return Math.round(correctAttempts / items.length * 1e4) / 100;
}
function latestDateISO(items) {
  if (!items.length) return null;
  const ts = items.map((x) => x?.date ? new Date(x.date).getTime() : NaN).filter((n) => Number.isFinite(n));
  if (!ts.length) return null;
  return new Date(Math.max(...ts)).toISOString();
}
function statusFor(answers, history = []) {
  return getGrammarMastery({ answers, history }).status;
}
function allRulesFromLevels(LEVEL_RULES2) {
  const s = /* @__PURE__ */ new Set();
  Object.values(LEVEL_RULES2 || {}).forEach((arr) => (arr || []).forEach((r) => s.add(r)));
  return s;
}
function levelsForRule(rule, LEVEL_RULES2) {
  return Object.entries(LEVEL_RULES2 || {}).reduce((acc, [lvl, rules]) => {
    if ((rules || []).includes(rule)) acc.push(lvl);
    return acc;
  }, []);
}
function getAllStatistics() {
  const allAnswers = getAnswers();
  const KNOWN_RULES = new Set(allRulesFromLevels(LEVEL_RULES));
  const validAnswers = allAnswers.filter(
    (a) => a && a.rule && KNOWN_RULES.has(a.rule)
  );
  const masteries = getGrammarMasteries(validAnswers);
  const ruleIds = [...KNOWN_RULES];
  const attemptsForRule = (ruleId) => validAnswers.filter((a) => a.rule === ruleId);
  const primaryLevelFor = (ruleId) => {
    const lvls = levelsForRule(ruleId, LEVEL_RULES);
    return lvls[0] || null;
  };
  const now = Date.now();
  const MS7 = 7 * 24 * 60 * 60 * 1e3;
  const attemptsLast7DaysForRule = (ruleId) => validAnswers.filter(
    (a) => a.rule === ruleId && a.date && now - new Date(a.date).getTime() <= MS7
  );
  return ruleIds.map((ruleId) => {
    const attempts = attemptsForRule(ruleId);
    const attemptsNumber = attempts.length;
    const accuracy = averageAccuracyPercent(attempts);
    const lastAttemptDate = latestDateISO(attempts);
    const primaryLevel = primaryLevelFor(ruleId);
    return {
      rule: ruleId,
      ruleName: RULE_LABELS?.[ruleId] ?? ruleId,
      level: primaryLevel,
      levelName: primaryLevel ?? "\u2014",
      accuracy,
      attemptsNumber,
      lastAttemptDate,
      attemptsLast7Days: attemptsLast7DaysForRule(ruleId),
      mastery: masteries[ruleId] ?? getGrammarMastery({ rule: ruleId }),
      status: masteries[ruleId]?.status ?? "not defined"
    };
  }).sort(
    (a, b) => String(a.ruleName).localeCompare(String(b.ruleName))
  );
}
function getOverallAccuracy() {
  const activeRules = allRulesFromLevels(LEVEL_RULES);
  const answers = getAnswers().filter((answer) => activeRules.has(answer.rule));
  const uniqueAttempts = new Set(
    answers.map((a) => a.date).filter(Boolean)
  );
  const total = uniqueAttempts.size;
  const required = 7;
  if (total < required) {
    return {
      attemptsLeft: Math.max(0, required - total),
      accuracy: 0
    };
  }
  const inf = inferUserLevel();
  const curLvl = String(inf?.level ?? "a1").toLowerCase();
  const accOf = (lvl, withCoverage = false) => {
    const want = String(lvl).toLowerCase();
    const hit = (inf?.levels ?? []).find(
      (x) => String(x?.level ?? "").toLowerCase() === want
    );
    return Number.isFinite(hit?.accuracy) ? hit.accuracy * (withCoverage ? hit.coverage : 1) : 0;
  };
  const levelAcc = accOf(curLvl);
  const BANDS = {
    a1: { low: 0, cap: 30 },
    a2: { low: 30, cap: 55 },
    b1: { low: 55, cap: 80 },
    b2: { low: 80, cap: 100 },
    c1: { low: 80, cap: 100 }
  };
  const band = BANDS[curLvl] ?? BANDS.a1;
  const bandWidth = band.cap - band.low;
  let bandAcc = band.low;
  const effectiveWidth = bandWidth * 0.75;
  bandAcc += clamp01(levelAcc / 100) * effectiveWidth;
  const ABOVE = {
    a1: ["b2", "b1", "a2"],
    a2: ["b2", "b1"],
    b1: ["b2"],
    b2: ["c1"],
    c1: []
  };
  for (const lvlAbove of ABOVE[curLvl] ?? []) {
    const band2 = BANDS[lvlAbove];
    const bandWidth2 = band2.cap - band2.low;
    const effectiveWidth2 = bandWidth2 * 0.75;
    const accFull = accOf(lvlAbove, false);
    const accCoverage = accOf(lvlAbove, true);
    const accCombined = accFull * 0.6 + accCoverage * 0.4;
    bandAcc += clamp01(accCombined / 100) * effectiveWidth2;
  }
  bandAcc = Math.min(bandAcc, 100);
  bandAcc = Math.max(band.low, bandAcc);
  return {
    attemptsLeft: 0,
    accuracy: Math.round(bandAcc * 100) / 100
  };
}
function getAllAnswersCount() {
  const activeRules = allRulesFromLevels(LEVEL_RULES);
  return getAnswers().filter((answer) => activeRules.has(answer.rule)).length;
}
function getLearnedRulesCount() {
  const masteries = getGrammarMasteries(getAnswers());
  return [...new Set(Object.values(LEVEL_RULES).flat())].filter((rule) => masteries[rule]?.status === "learned").length;
}
function inferUserLevel() {
  const {
    // Map GoodLang levels → CEFR bands
    levelBands = {
      beginner: ["A1"],
      intermediate: ["A2", "B1"],
      advanced: ["B2", "C1"]
    },
    // Minimum total attempts required to "trust" a level
    minTotalAttemptsPerLevel = 4,
    // A rule counts toward coverage if it has at least this many attempts
    minAttemptsPerRule = 1,
    // Need at least this many covered rules in a level
    minRulesWithAttempts = 4,
    // Minimum overall accuracy (percent) in the level to consider it "proficient"
    minAccuracy = 70,
    // Composite scoring weights (tune as you like)
    weights = {
      accuracy: 0.5,
      // accuracy in the level (0..100 → normalized)
      coverage: 0.25,
      // fraction of rules with >= minAttemptsPerRule
      learned: 0.2,
      // share of rules with status "learned"
      volumeBonus: 0.05
      // bonus for more attempts (log-scaled)
    }
  } = {};
  const pickLevelKey = (name) => stepLevels.find((l) => String(l).toLowerCase() === String(name).toLowerCase()) ?? null;
  const maybeOverrideA1WithA2 = (result, levelStats2) => {
    const cur = String(result?.level ?? "").toLowerCase();
    const a1Key = pickLevelKey("a1");
    const a2Key = pickLevelKey("a2");
    const b1Key = pickLevelKey("b1");
    if (!a1Key || !a2Key || !b1Key) return result;
    if (cur !== String(a1Key).toLowerCase()) return result;
    const a2 = levelStats2.find((s) => String(s.level).toLowerCase() === String(a2Key).toLowerCase());
    const b1 = levelStats2.find((s) => String(s.level).toLowerCase() === String(b1Key).toLowerCase());
    if (!a2 || !b1) return result;
    const combinedAttempts = (a2.attempts ?? 0) + (b1.attempts ?? 0);
    const combinedRulesWithAttempts = (a2.rulesWithMinAttempts ?? 0) + (b1.rulesWithMinAttempts ?? 0);
    const eligibleForEstimate = combinedAttempts >= minTotalAttemptsPerLevel && combinedRulesWithAttempts >= minRulesWithAttempts;
    if (!eligibleForEstimate) return result;
    const avgAccuracy = combinedAttempts > 0 ? ((a2.accuracy ?? 0) * (a2.attempts ?? 0) + (b1.accuracy ?? 0) * (b1.attempts ?? 0)) / combinedAttempts : 0;
    if (avgAccuracy >= minAccuracy) {
      const conf = clamp01((avgAccuracy - minAccuracy) / (100 - minAccuracy));
      return {
        ...result,
        level: a2Key,
        decidedBy: "a1_overridden_by_a2b1_accuracy",
        confidence: Math.max(result?.confidence ?? 0, conf),
        levels: levelStats2
      };
    }
    return result;
  };
  const stepLevels = Object.keys(LEVEL_RULES || {});
  if (!stepLevels.length) {
    return { level: null, decidedBy: "noData", confidence: 0, levels: [] };
  }
  const cefrToStep = {};
  for (const [step, bands] of Object.entries(levelBands || {})) {
    (bands || []).forEach((b) => {
      cefrToStep[b] = step;
    });
  }
  const activeRules = allRulesFromLevels(LEVEL_RULES);
  const answers = getAnswers().filter((answer) => activeRules.has(answer.rule));
  const grammarMasteries = getGrammarMasteries(answers);
  if (!answers.length) {
    return {
      level: "a1",
      decidedBy: "noData",
      confidence: 0,
      levels: stepLevels.map((l) => ({
        level: l,
        attempts: 0,
        accuracy: 0,
        rulesWithMinAttempts: 0,
        coverage: 0,
        learnedShare: 0,
        score: 0,
        eligible: false
      }))
    };
  }
  const ruleToLevels = /* @__PURE__ */ new Map();
  for (const [lvl, rules] of Object.entries(LEVEL_RULES || {})) {
    (rules || []).forEach((r) => {
      if (!ruleToLevels.has(r)) ruleToLevels.set(r, []);
      ruleToLevels.get(r).push(lvl);
    });
  }
  const byLevel = new Map(stepLevels.map((l) => [l, []]));
  for (const a of answers) {
    const catalogueLevels = ruleToLevels.get(a?.rule);
    if (catalogueLevels?.length) {
      for (const level of catalogueLevels) byLevel.get(level)?.push(a);
      continue;
    }
    const raw = a?.level;
    let targetLevel = null;
    if (raw && byLevel.has(raw)) {
      targetLevel = raw;
      byLevel.get(targetLevel).push(a);
      continue;
    }
    if (raw && cefrToStep[raw]) {
      targetLevel = cefrToStep[raw];
      if (byLevel.has(targetLevel)) byLevel.get(targetLevel).push(a);
      continue;
    }
    if (a?.rule && ruleToLevels.has(a.rule)) {
      for (const l of ruleToLevels.get(a.rule)) {
        if (byLevel.has(l)) byLevel.get(l).push(a);
      }
    }
  }
  const levelStats = (() => {
    const wAcc = weights.prevToNextAccuracy ?? 0.2;
    const wScore = weights.prevToNextScore ?? 0.15;
    const wEligAcc = weights.prevToNextEligibilityAccuracy ?? wAcc;
    const raw = stepLevels.map((lvl) => {
      const lvlAnswers = byLevel.get(lvl) || [];
      const rulesInLevel = LEVEL_RULES[lvl] || [];
      const byRule = /* @__PURE__ */ new Map();
      for (const a of lvlAnswers) {
        const r = a.rule;
        if (!r || !rulesInLevel.includes(r)) continue;
        if (!byRule.has(r)) byRule.set(r, []);
        byRule.get(r).push(a);
      }
      let rulesWithMinAttempts = 0;
      let learnedCount = 0;
      for (const r of rulesInLevel) {
        const attempts2 = byRule.get(r) || [];
        if (attempts2.length >= minAttemptsPerRule) rulesWithMinAttempts++;
        if (grammarMasteries[r]?.status === "learned") learnedCount++;
      }
      const attempts = lvlAnswers.length;
      const accuracy = averageAccuracyPercent(lvlAnswers);
      const coverage = rulesInLevel.length ? rulesWithMinAttempts / rulesInLevel.length : 0;
      const learnedShare = rulesInLevel.length ? learnedCount / rulesInLevel.length : 0;
      const volume = Math.log10(Math.max(1, attempts)) / 2;
      const acc01 = Math.max(0, Math.min(1, accuracy / 100));
      const score = weights.accuracy * acc01 + weights.coverage * coverage + weights.learned * learnedShare + weights.volumeBonus * volume;
      const eligible2 = attempts >= minTotalAttemptsPerLevel && rulesWithMinAttempts >= minRulesWithAttempts && accuracy >= minAccuracy;
      return { level: lvl, attempts, accuracy, rulesWithMinAttempts, coverage, learnedShare, score, eligible: eligible2 };
    });
    for (let i = 1; i < raw.length; i++) {
      const prev = raw[i - 1];
      const cur = raw[i];
      const prevAcc = Number.isFinite(prev.accuracy) ? prev.accuracy : 0;
      const prevAcc01 = clamp01(prevAcc / 100);
      const penaltyStrength = clamp01((0.75 - prevAcc01) / 0.75);
      const curAcc0 = cur.accuracy ?? 0;
      const blendedAcc = (1 - wAcc) * curAcc0 + wAcc * prevAcc;
      cur.accuracy = Math.max(
        0,
        Math.min(100, Math.min(curAcc0, blendedAcc))
      );
      cur.score = clamp01((cur.score ?? 0) - wScore * penaltyStrength);
      const eligBlended = (1 - wEligAcc) * curAcc0 + wEligAcc * prevAcc;
      const eligAcc = Math.max(0, Math.min(100, Math.min(curAcc0, eligBlended)));
      cur.eligible = cur.attempts >= minTotalAttemptsPerLevel && cur.rulesWithMinAttempts >= minRulesWithAttempts && eligAcc >= minAccuracy;
    }
    return raw;
  })();
  const eligible = levelStats.filter((s) => s.eligible);
  if (eligible.length) {
    eligible.sort(
      (a, b) => stepLevels.indexOf(b.level) - stepLevels.indexOf(a.level) || b.score - a.score
    );
    const best = eligible[0];
    const res2 = {
      level: best.level,
      decidedBy: "eligibility",
      confidence: clamp01(best.score),
      levels: levelStats
    };
    return maybeOverrideA1WithA2(res2, levelStats);
  }
  const bestOverall = [...levelStats].sort(
    (a, b) => b.accuracy * b.score - a.accuracy * a.score || stepLevels.indexOf(b.level) - stepLevels.indexOf(a.level)
  ).filter((x) => x.accuracy >= minAccuracy && x.attempts > minTotalAttemptsPerLevel).find(() => true);
  const res = {
    level: bestOverall?.level ?? "A1",
    decidedBy: "highest_accuracy",
    confidence: clamp01(bestOverall?.score ?? 0),
    levels: levelStats
  };
  return maybeOverrideA1WithA2(res, levelStats);
}
function clamp01(x) {
  return Math.max(0, Math.min(1, Number.isFinite(x) ? x : 0));
}
function getGrammarLevelSummary() {
  return grammarLevelSummary(inferUserLevel(), getOverallAccuracy());
}

// ../web/src/services/vocabularyMetadata.js
async function refreshVocabularyMetadata(items, {
  locale = "uk-UA",
  request,
  requested = /* @__PURE__ */ new Set(),
  onUpdate = () => {
  },
  isCancelled = () => false
} = {}) {
  const key = (item) => `${locale}:${item.senseId || item.word}`;
  const needsMetadata = (item) => (item.definition || item.meaning) && (!hasVocabularyLevelAssessment(item) || !getVocabularyTranslation(item, locale));
  const pending = items.filter((item) => needsMetadata(item) && !requested.has(key(item))).sort((a, b) => Number(Boolean(getVocabularyTranslation(a, locale))) - Number(Boolean(getVocabularyTranslation(b, locale))) || Number(b.status === "needsPractice") - Number(a.status === "needsPractice"));
  for (const item of pending) requested.add(key(item));
  const completed = /* @__PURE__ */ new Set();
  try {
    for (let index = 0; index < pending.length && !isCancelled(); index += 24) {
      const batch = pending.slice(index, index + 24);
      const response = await request({ locale, includeLevels: true, senses: batch.map((item) => ({
        senseId: item.senseId || item.word,
        word: item.word,
        meaning: item.definition || item.meaning,
        ...getVocabularyTranslation(item, locale) && { translation: getVocabularyTranslation(item, locale) },
        ...hasVocabularyLevelAssessment(item) && vocabularyLevelMetadata(item.level),
        existing: items.filter((other) => other.word === item.word && other.senseId !== item.senseId).map((other) => ({
          recordId: other.senseId || other.word,
          meaning: other.definition || other.meaning,
          translation: getVocabularyTranslation(other, locale)
        }))
      })) });
      if (isCancelled() || !response.isSuccess || !response.senseTranslations) break;
      const updated = saveVocabularySenseTranslations(response.senseTranslations, locale);
      for (const item of batch) {
        const record = updated.find((word) => key(word) === key(item) || word.identityAliases?.includes(item.senseId || item.word));
        const result = response.senseTranslations[item.senseId || item.word];
        const assessedThisVisit = result && typeof result === "object" && Object.hasOwn(result, "level");
        if (record && (!needsMetadata(record) || assessedThisVisit && getVocabularyTranslation(record, locale))) completed.add(key(item));
      }
      if (!isCancelled()) onUpdate(updated);
    }
  } finally {
    for (const item of pending) if (!completed.has(key(item))) requested.delete(key(item));
  }
  return getLocalVocabularyWords(locale);
}

// ../web/src/utils/grammarConstructions.js
var GRAMMAR_CONSTRUCTIONS = Object.freeze({
  TO_BE: "am / is / are \u2026",
  THERE_IS_ARE: "There is \u2026 / There are \u2026",
  HAVE_HAVE_GOT: "have / has \u2026 / have got / has got \u2026",
  POSSESSIVE_S: "\u2026's \u2026 / \u2026s' \u2026",
  POSSESSIVE_ADJECTIVES: "my / your / his / her / its / our / their \u2026",
  ARTICLES: "a / an / the",
  DEMONSTRATIVES: "this / that / these / those \u2026",
  PERSONAL_PRONOUNS: "I / you / he / she / it / we / they",
  SIMPLE_ADJ: "a big \u2026 / \u2026 is happy",
  PRESENT_SIMPLE_FREQ: "I work \u2026 / she works \u2026",
  YES_NO_Q: "Do / Does \u2026? / Is / Are \u2026?",
  WH_Q: "Who / What / Where / When / Why / How \u2026?",
  IMPERATIVES: "Do \u2026 / Don't \u2026",
  CAN_CANT: "can / can't + \u2026",
  COUNT_UNCOUNT: "a / an \u2026 / some \u2026",
  BE_FROM_NATIONALITY: "am / is / are from \u2026",
  PRESENT_CONT_NOW: "am / is / are + \u2026ing",
  PREP_PLACE: "in / on / under / next to / between \u2026",
  PREP_TIME: "at / on / in \u2026",
  ORDINALS_DATES: "the first / second / third \u2026 / on the \u2026 of \u2026",
  WOULD_LIKE_TO: "would like to \u2026",
  LETS: "Let's \u2026",
  TOO_VERY: "too \u2026 / very \u2026",
  PAST_SIMPLE: "\u2026 worked / went \u2026",
  WAS_WERE: "was / were \u2026",
  PAST_CONTINUOUS: "was / were + \u2026ing",
  GOING_TO_PLANS: "am / is / are going to \u2026",
  WILL_PREDICTIONS: "will / won't \u2026",
  BE_GOING_TO_VS_WILL: "am / is / are going to \u2026 / will \u2026",
  MUST_MUSTNT: "must / mustn't \u2026",
  SHOULD_SHOULDNT: "should / shouldn't \u2026",
  HAVE_TO_DONT_HAVE_TO: "have to / has to \u2026 / don't have to \u2026",
  MAY_MIGHT: "may / might \u2026",
  COMPARATIVES: "\u2026er than \u2026 / more \u2026 than \u2026",
  SUPERLATIVES: "the \u2026est \u2026 / the most \u2026",
  ADVERBS_FREQUENCY_OFTEN_NEVER: "\u2026 often / usually / never \u2026",
  QUANTIFIERS_SOME_ANY_A_LOT_MUCH_MANY: "some / any / a lot of / much / many \u2026",
  LIKE_LOVE_HATE_ING: "like / love / hate + \u2026ing",
  ZERO_CONDITIONAL: "If \u2026 happens, \u2026 happens",
  FIRST_CONDITIONAL: "If \u2026 happens, \u2026 will \u2026",
  TIME_CLAUSE_FUTURE: "When / As soon as \u2026 happens, \u2026 will \u2026",
  HOW_OFTEN_LONG_MUCH: "How often / How long / How much \u2026?",
  BECAUSE_SO_BUT_ALTHOUGH: "\u2026 because \u2026 / \u2026 so \u2026 / \u2026 but \u2026 / Although \u2026, \u2026",
  BEFORE_AFTER_ING: "before / after + \u2026ing",
  BE_GOOD_AT_INTERESTED_IN_ING: "am / is / are good at / interested in + \u2026ing",
  MAKE_DO_DIFFERENCE: "make / do / take + \u2026",
  PRESENT_PERFECT: "have / has + done / seen / been \u2026",
  SINCE_FOR: "since \u2026 / for \u2026",
  PRESENT_PERFECT_CONT: "have / has been + \u2026ing",
  ALREADY_YET_JUST: "have / has already / just \u2026 / haven't / hasn't \u2026 yet",
  PAST_PERFECT: "had + done / seen / been \u2026",
  USED_TO: "used to \u2026",
  BE_USED_TO_GET_USED_TO: "am / is / are used to + \u2026ing / get used to + \u2026ing",
  SECOND_CONDITIONAL: "If \u2026 were / knew \u2026, \u2026 would \u2026",
  THIRD_CONDITIONAL: "If \u2026 had done \u2026, \u2026 would have done \u2026",
  WISH_PAST_PAST_PERFECT: "I wish \u2026 were / knew \u2026 / I wish \u2026 had done \u2026",
  MODAL_PERFECTS: "should / could / might have + done / seen / been \u2026",
  GERUND_VS_INFINITIVE: "enjoy + \u2026ing / decide to \u2026",
  PASSIVE_VOICE_ALL_TENSES: "am / is / are / was / were + made / done / built \u2026",
  GET_PAST_PARTICIPLE: "get / got + hurt / lost / invited \u2026",
  REPORTED_SPEECH: "\u2026 said (that) \u2026 / \u2026 told \u2026 (that) \u2026",
  QUESTION_TAGS: "\u2026, isn't it? / \u2026, don't you?",
  TOO_ENOUGH_SO_SUCH: "too \u2026 / \u2026 enough / so \u2026 / such a \u2026",
  RELATIVE_CLAUSES: "\u2026 who / which / that / where \u2026",
  REFLEXIVE_PRONOUNS: "myself / yourself / himself / herself / itself / ourselves / yourselves / themselves",
  ADVERBS_OF_MANNER: "\u2026 slowly / carefully / well",
  IN_ORDER_TO_SO_THAT: "in order to \u2026 / so that \u2026 can / could \u2026",
  MODALS_OF_PROBABILITY: "must / might / can't be \u2026",
  BE_SUPPOSED_TO: "am / is / are supposed to \u2026",
  LET_MAKE_ALLOW: "let / make someone \u2026 / allow someone to \u2026",
  REPORTED_QUESTIONS: "\u2026 asked if / whether \u2026 / \u2026 asked where / why \u2026",
  CAUSATIVE_HAVE_GET: "have / get something done",
  EACH_OTHER_ONE_ANOTHER: "each other / one another",
  SO_DO_I_NEITHER_DO_I: "So do I / Neither do I",
  ENOUGH_TOO_MUCH_MANY: "enough \u2026 / too much \u2026 / too many \u2026",
  CLEFT_SENTENCES: "It is \u2026 that \u2026 / What \u2026 is \u2026",
  MIXED_CONDITIONALS: "If \u2026 had done \u2026, \u2026 would be \u2026 now / If \u2026 were \u2026, \u2026 would have done \u2026",
  THIRD_CONDITIONAL_VARIATIONS: "If \u2026 had done \u2026, \u2026 could / might have done \u2026 / Had \u2026 done \u2026, \u2026 would have done \u2026",
  ADV_PASSIVES_REPORTING_VERBS: "It is said that \u2026 / \u2026 is believed to \u2026",
  PARTICIPLE_CLAUSES: "\u2026ing \u2026, \u2026 / Having done \u2026, \u2026",
  REDUCED_RELATIVE_CLAUSES: "the \u2026 standing \u2026 / the \u2026 made \u2026",
  COMPLEX_PREPOSITIONS: "because of / due to / thanks to \u2026",
  DESPITE_IN_SPITE_OF_ING: "despite / in spite of + \u2026ing",
  WOULD_RATHER_PREFER: "would rather \u2026 / would prefer to \u2026",
  HAD_BETTER: "had better \u2026 / had better not \u2026",
  ADVANCED_MODALS_OF_DEDUCTION: "must / might / can't have + done / seen / been \u2026",
  COMPLEX_NOUN_PHRASES: "a beautiful old \u2026 / the \u2026 with \u2026 / the \u2026 of \u2026",
  INDIRECT_SPEECH_QUESTION_FORMS: "Could you tell me \u2026? / I was wondering if \u2026",
  PREP_DIRECTION: "to / into / onto / through / across / towards \u2026",
  CORRELATIVE_CONJUNCTIONS: "either \u2026 or \u2026 / neither \u2026 nor \u2026 / both \u2026 and \u2026"
});
var VARIANTS = {
  PRESENT_SIMPLE_FREQ: [[/\b(?:do|does)\b[^.!]*\?/i, "Do / Does \u2026?"], [/\b(?:don't|doesn't|do not|does not)\b/i, "don't / doesn't + \u2026"]],
  PAST_SIMPLE: [[/\bdid\b[^.!]*\?/i, "Did \u2026?"], [/\b(?:didn't|did not)\b/i, "didn't + \u2026"]],
  PRESENT_PERFECT: [[/\b(?:haven't|hasn't|have not|has not)\b/i, "haven't / hasn't + done / seen / been \u2026"]],
  COMPLEX_PREPOSITIONS: [[/\bbecause of\b/i, "because of \u2026"], [/\bdue to\b/i, "due to \u2026"], [/\bthanks to\b/i, "thanks to \u2026"]],
  THIRD_CONDITIONAL_VARIATIONS: [[/^had\b/i, "Had \u2026 done \u2026, \u2026 would / could / might have done \u2026"]],
  PARTICIPLE_CLAUSES: [[/^having\b/i, "Having done \u2026, \u2026"], [/^not knowing\b/i, "Not knowing \u2026, \u2026"]],
  CAUSATIVE_HAVE_GET: [[/\b(?:got|had)\b/i, "had / got something done"]],
  CLEFT_SENTENCES: [[/^what\b/i, "What \u2026 is / was \u2026"], [/^it was\b/i, "It was \u2026 that \u2026"]],
  DESPITE_IN_SPITE_OF_ING: [[/\bin spite of\b/i, "in spite of + \u2026ing"], [/\bdespite\b/i, "despite + \u2026ing"]],
  WOULD_RATHER_PREFER: [[/\bwould rather\b/i, "would rather \u2026"], [/\bwould prefer\b/i, "would prefer to \u2026"]],
  CORRELATIVE_CONJUNCTIONS: [[/\bneither\b.*\bnor\b/i, "neither \u2026 nor \u2026"], [/\beither\b.*\bor\b/i, "either \u2026 or \u2026"], [/\bboth\b.*\band\b/i, "both \u2026 and \u2026"]]
};
function getGrammarConstruction(rule, examples = []) {
  const fallback = typeof GRAMMAR_CONSTRUCTIONS[rule] === "string" ? GRAMMAR_CONSTRUCTIONS[rule] : "";
  if (!fallback) return "";
  const example = (Array.isArray(examples) ? examples : []).find((value) => typeof value === "string" && value.trim())?.trim().replace(/[’‘]/g, "'") ?? "";
  if (rule === "ADV_PASSIVES_REPORTING_VERBS") {
    const impersonal = example.match(/\bit (?:is|was|has been|had been|will be) (?:said|thought|believed|reported|expected|known|considered|assumed|understood) that\b/i);
    if (impersonal) return `${impersonal[0].replace(/^it/i, "It")} \u2026`;
    const personal = example.match(/\b(?:is|are|was|were|has been|have been|had been|will be) (?:said|thought|believed|reported|expected|known|considered|assumed|understood) to(?: have)?\b/i);
    if (personal) return `\u2026 ${personal[0]} \u2026`;
  }
  return VARIANTS[rule]?.find(([pattern]) => pattern.test(example))?.[1] ?? fallback;
}

// ../web/src/utils/grammarHintPolicy.js
var REQUIRED_RULES = /* @__PURE__ */ new Set([
  "CLEFT_SENTENCES",
  "PARTICIPLE_CLAUSES",
  "REDUCED_RELATIVE_CLAUSES",
  "ADV_PASSIVES_REPORTING_VERBS",
  "PASSIVE_VOICE_ALL_TENSES",
  "GET_PAST_PARTICIPLE",
  "CAUSATIVE_HAVE_GET",
  "IN_ORDER_TO_SO_THAT",
  "BEFORE_AFTER_ING",
  "DESPITE_IN_SPITE_OF_ING",
  "COMPLEX_PREPOSITIONS",
  "SO_DO_I_NEITHER_DO_I",
  "CORRELATIVE_CONJUNCTIONS",
  "COMPLEX_NOUN_PHRASES",
  "INDIRECT_SPEECH_QUESTION_FORMS",
  // Context in a source language does not always select one English tense or modal.
  "BE_SUPPOSED_TO",
  "HAD_BETTER",
  "MUST_MUSTNT",
  "HAVE_TO_DONT_HAVE_TO",
  "GOING_TO_PLANS",
  "WILL_PREDICTIONS",
  "BE_GOING_TO_VS_WILL",
  "USED_TO",
  "PRESENT_PERFECT",
  "PRESENT_PERFECT_CONT",
  "PAST_PERFECT"
]);
var REQUIRED_WHEN_SPECIFIC = /* @__PURE__ */ new Set(["HAVE_HAVE_GOT", "EACH_OTHER_ONE_ANOTHER", "WOULD_RATHER_PREFER", "MAY_MIGHT"]);
var SHORT_PATTERNS = {
  PASSIVE_VOICE_ALL_TENSES: "be + past participle",
  GET_PAST_PARTICIPLE: "get + past participle",
  PRESENT_PERFECT: "have / has + past participle",
  PRESENT_PERFECT_CONT: "have / has been + \u2026ing",
  PAST_PERFECT: "had + past participle",
  BE_SUPPOSED_TO: "be supposed to \u2026",
  COMPLEX_NOUN_PHRASES: "noun + noun / noun + preposition + \u2026",
  REDUCED_RELATIVE_CLAUSES: "noun + \u2026ing / past participle"
};
var VARIANT_PATTERNS = {
  HAVE_HAVE_GOT: { have: "have / has \u2026", have_got: "have / has got \u2026" },
  EACH_OTHER_ONE_ANOTHER: { each_other: "each other", one_another: "one another" },
  WOULD_RATHER_PREFER: { rather: "would rather \u2026", prefer: "would prefer to \u2026" },
  MAY_MIGHT: { may: "may \u2026", might: "might \u2026" },
  CLEFT_SENTENCES: { it: "It is / was \u2026 that \u2026", what: "What \u2026 is / was \u2026" },
  PARTICIPLE_CLAUSES: { passive: "past participle \u2026, \u2026" },
  COMPLEX_PREPOSITIONS: { due_to: "due to \u2026", thanks_to: "thanks to \u2026", instead_of: "instead of \u2026" },
  CAUSATIVE_HAVE_GET: { have: "have something done", get: "get something done" },
  IN_ORDER_TO_SO_THAT: { in_order_to: "in order to \u2026", so_that: "so that \u2026" },
  BEFORE_AFTER_ING: { before: "before + \u2026ing", after: "after + \u2026ing" },
  DESPITE_IN_SPITE_OF_ING: { despite: "despite + noun / \u2026ing", in_spite_of: "in spite of + noun / \u2026ing" },
  SO_DO_I_NEITHER_DO_I: { so: "So + auxiliary + subject", neither: "Neither + auxiliary + subject" },
  CORRELATIVE_CONJUNCTIONS: { either_or: "either \u2026 or \u2026", neither_nor: "neither \u2026 nor \u2026", both_and: "both \u2026 and \u2026" },
  COMPLEX_NOUN_PHRASES: { noun_modifier: "noun + noun", postmodifier: "noun + preposition + \u2026" },
  INDIRECT_SPEECH_QUESTION_FORMS: { wh: "Could you tell me + wh-word \u2026?", yes_no: "I was wondering if / whether \u2026" },
  REDUCED_RELATIVE_CLAUSES: { active: "noun + \u2026ing", passive: "noun + past participle" },
  GET_PAST_PARTICIPLE: { event: "get + past participle", negative: "not get + past participle" },
  PASSIVE_VOICE_ALL_TENSES: {
    present: "am / is / are + past participle",
    past: "was / were + past participle",
    future: "will be + past participle",
    perfect: "have / has been + past participle",
    modal: "modal + be + past participle"
  },
  BE_GOING_TO_VS_WILL: { plan: "be going to \u2026", decision: "will \u2026", evidence: "be going to \u2026" },
  MUST_MUSTNT: { obligation: "must \u2026", prohibition: "mustn't \u2026" },
  HAVE_TO_DONT_HAVE_TO: { obligation: "have to / has to \u2026", no_obligation: "don't / doesn't have to \u2026", question: "Do / Does \u2026 have to \u2026?" },
  HAD_BETTER: { positive: "had better \u2026", negative: "had better not \u2026" }
};
function getGrammarHintPolicy(rule, { variantId, examples } = {}) {
  const construction = getGrammarConstruction(rule, examples);
  if (!construction) return { required: false, construction: "" };
  const variants = Object.hasOwn(VARIANT_PATTERNS, rule) ? VARIANT_PATTERNS[rule] : null;
  const specific = variants && Object.hasOwn(variants, variantId) ? variants[variantId] : "";
  return {
    required: REQUIRED_RULES.has(rule) || REQUIRED_WHEN_SPECIFIC.has(rule) && Boolean(specific),
    construction: specific || (Object.hasOwn(SHORT_PATTERNS, rule) ? SHORT_PATTERNS[rule] : construction)
  };
}

// ../../shared/sentenceFormatting.mjs
var LEADING_TURN = /^\s*[—–―-][\t \u00a0]+(?=[\p{L}«“"'])/u;
var TURN = /(?:^|[\r\n.!?…。！？])[\t \u00a0]*[—–―-][\t \u00a0]+(?=[\p{L}«“"'])/gu;
function normalizeSentenceFormatting(text) {
  if (typeof text !== "string" || !LEADING_TURN.test(text)) return text;
  if ([...text.matchAll(TURN)].length > 1) return text;
  return text.replace(LEADING_TURN, "");
}
function normalizeTranslationSample(sample) {
  if (!sample || typeof sample !== "object") return sample;
  const text = normalizeSentenceFormatting(sample.text);
  const en = Array.isArray(sample.en) ? sample.en.map(normalizeSentenceFormatting) : sample.en;
  if (text === sample.text && (!Array.isArray(en) || en.every((value, index) => value === sample.en[index]))) return sample;
  const evidence = Array.isArray(sample.exampleEvidence) ? sample.exampleEvidence.map((item) => item && typeof item === "object" ? {
    ...item,
    ...Object.fromEntries(["grammarChecks", "usedWords"].filter((key) => Array.isArray(item[key])).map((key) => [key, item[key].map((entry) => entry && typeof entry === "object" ? { ...entry, fragment: normalizeSentenceFormatting(entry.fragment) } : entry)]))
  } : item) : null;
  return { ...sample, text, ...Array.isArray(en) && { en }, ...evidence && { exampleEvidence: evidence } };
}
function normalizeTrainingTask(task) {
  if (!task || typeof task !== "object" || Number(task.taskType ?? 0) !== 0) return task;
  const textToTranslate = normalizeSentenceFormatting(task.textToTranslate);
  const textToTranslateOriginal = normalizeSentenceFormatting(task.textToTranslateOriginal);
  const examples = Array.isArray(task.exercise?.examples) ? task.exercise.examples.map(normalizeSentenceFormatting) : null;
  if (textToTranslate === task.textToTranslate && textToTranslateOriginal === task.textToTranslateOriginal && (!examples || examples.every((value, index) => value === task.exercise.examples[index]))) return task;
  return {
    ...task,
    textToTranslate,
    ...Object.hasOwn(task, "textToTranslateOriginal") && { textToTranslateOriginal },
    ...examples && { exercise: { ...task.exercise, examples } }
  };
}

// ../../shared/initialTranslationTask.mjs
var INITIAL_TRANSLATION_VERSION = 2;
var LEGACY_SOURCES = Object.freeze({
  "uk-UA": "\u0412\u0447\u043E\u0440\u0430 \u044F \u043F\u0456\u0448\u043E\u0432 \u0443 \u043C\u0430\u0433\u0430\u0437\u0438\u043D.",
  "ru-RU": "\u0412\u0447\u0435\u0440\u0430 \u044F \u043F\u043E\u0448\u0451\u043B \u0432 \u043C\u0430\u0433\u0430\u0437\u0438\u043D.",
  "pl-PL": "Wczoraj poszed\u0142em do sklepu.",
  "de-DE": "Gestern bin ich in den Laden gegangen.",
  "fr-FR": "Hier, je suis all\xE9 au magasin.",
  "es-ES": "Ayer fui a la tienda.",
  "it-IT": "Ieri sono andato al negozio.",
  "pt-PT": "Ontem fui \xE0 loja.",
  "nl-NL": "Gisteren ging ik naar de winkel.",
  "sv-SE": "Ig\xE5r gick jag till aff\xE4ren.",
  "no-NO": "I g\xE5r dro jeg til butikken.",
  "da-DK": "I g\xE5r gik jeg i butikken.",
  "fi-FI": "Menin eilen kauppaan.",
  "cs-CZ": "V\u010Dera jsem \u0161el do obchodu.",
  "sk-SK": "V\u010Dera som i\u0161iel do obchodu.",
  "hu-HU": "Tegnap elmentem a boltba.",
  "ro-RO": "Ieri am mers la magazin.",
  "bg-BG": "\u0412\u0447\u0435\u0440\u0430 \u043E\u0442\u0438\u0434\u043E\u0445 \u0434\u043E \u043C\u0430\u0433\u0430\u0437\u0438\u043D\u0430.",
  "el-GR": "\u03A7\u03B8\u03B5\u03C2 \u03C0\u03AE\u03B3\u03B1 \u03C3\u03C4\u03BF \u03BC\u03B1\u03B3\u03B1\u03B6\u03AF.",
  "tr-TR": "D\xFCn d\xFCkk\xE2na gittim.",
  "zh-CN": "\u6211\u6628\u5929\u53BB\u4E86\u5546\u5E97\u3002",
  "ja-JP": "\u6628\u65E5\u3001\u304A\u5E97\u306B\u884C\u304D\u307E\u3057\u305F\u3002",
  "ko-KR": "\uC5B4\uC81C \uAC00\uAC8C\uC5D0 \uAC14\uC5B4\uC694.",
  "th-TH": "\u0E40\u0E21\u0E37\u0E48\u0E2D\u0E27\u0E32\u0E19\u0E09\u0E31\u0E19\u0E44\u0E1B\u0E23\u0E49\u0E32\u0E19\u0E04\u0E49\u0E32",
  "vi-VN": "H\xF4m qua t\xF4i \u0111\xE3 \u0111\u1EBFn c\u1EEDa h\xE0ng.",
  "id-ID": "Kemarin saya pergi ke toko.",
  "ms-MY": "Semalam saya pergi ke kedai.",
  "he-IL": "\u05D0\u05EA\u05DE\u05D5\u05DC \u05D4\u05DC\u05DB\u05EA\u05D9 \u05DC\u05D7\u05E0\u05D5\u05EA.",
  "ar-SA": "\u0630\u0647\u0628\u062A \u0625\u0644\u0649 \u0627\u0644\u0645\u062A\u062C\u0631 \u0623\u0645\u0633."
});
var LEGACY_EXAMPLES = Object.freeze(["I went to the shop yesterday.", "I went to the store yesterday."]);
var SOURCES = Object.freeze({
  "uk-UA": "\u042F \u043D\u0456\u043A\u043E\u043B\u0438 \u043D\u0435 \u0431\u0443\u0432 \u0443 \u041B\u043E\u043D\u0434\u043E\u043D\u0456.",
  "ru-RU": "\u042F \u043D\u0438\u043A\u043E\u0433\u0434\u0430 \u043D\u0435 \u0431\u044B\u043B \u0432 \u041B\u043E\u043D\u0434\u043E\u043D\u0435.",
  "pl-PL": "Nigdy nie by\u0142em w Londynie.",
  "de-DE": "Ich war noch nie in London.",
  "fr-FR": "Je ne suis jamais all\xE9 \xE0 Londres.",
  "es-ES": "Nunca he estado en Londres.",
  "it-IT": "Non sono mai stato a Londra.",
  "pt-PT": "Nunca estive em Londres.",
  "nl-NL": "Ik ben nog nooit in Londen geweest.",
  "sv-SE": "Jag har aldrig varit i London.",
  "no-NO": "Jeg har aldri v\xE6rt i London.",
  "da-DK": "Jeg har aldrig v\xE6ret i London.",
  "fi-FI": "En ole koskaan k\xE4ynyt Lontoossa.",
  "cs-CZ": "Nikdy jsem nebyl v Lond\xFDn\u011B.",
  "sk-SK": "Nikdy som nebol v Lond\xFDne.",
  "hu-HU": "M\xE9g soha nem j\xE1rtam Londonban.",
  "ro-RO": "Nu am fost niciodat\u0103 la Londra.",
  "bg-BG": "\u041D\u0438\u043A\u043E\u0433\u0430 \u043D\u0435 \u0441\u044A\u043C \u0431\u0438\u043B \u0432 \u041B\u043E\u043D\u0434\u043E\u043D.",
  "el-GR": "\u0394\u03B5\u03BD \u03AD\u03C7\u03C9 \u03C0\u03AC\u03B5\u03B9 \u03C0\u03BF\u03C4\u03AD \u03C3\u03C4\u03BF \u039B\u03BF\u03BD\u03B4\u03AF\u03BD\u03BF.",
  "tr-TR": "Hi\xE7 Londra'da bulunmad\u0131m.",
  "zh-CN": "\u6211\u4ECE\u672A\u53BB\u8FC7\u4F26\u6566\u3002",
  "ja-JP": "\u30ED\u30F3\u30C9\u30F3\u306B\u884C\u3063\u305F\u3053\u3068\u304C\u3042\u308A\u307E\u305B\u3093\u3002",
  "ko-KR": "\uB7F0\uB358\uC5D0 \uAC00 \uBCF8 \uC801\uC774 \uC5C6\uC5B4\uC694.",
  "th-TH": "\u0E09\u0E31\u0E19\u0E44\u0E21\u0E48\u0E40\u0E04\u0E22\u0E44\u0E1B\u0E25\u0E2D\u0E19\u0E14\u0E2D\u0E19",
  "vi-VN": "T\xF4i ch\u01B0a bao gi\u1EDD \u0111\u1EBFn London.",
  "id-ID": "Saya belum pernah ke London.",
  "ms-MY": "Saya tidak pernah ke London.",
  "he-IL": "\u05DE\u05E2\u05D5\u05DC\u05DD \u05DC\u05D0 \u05D4\u05D9\u05D9\u05EA\u05D9 \u05D1\u05DC\u05D5\u05E0\u05D3\u05D5\u05DF.",
  "ar-SA": "\u0644\u0645 \u0623\u0632\u0631 \u0644\u0646\u062F\u0646 \u0642\u0637."
});
var EXAMPLES = Object.freeze(["I have never been to London.", "I've never been to London."]);
function canonicalLocale(locale) {
  try {
    return Intl.getCanonicalLocales(locale || "uk-UA")[0];
  } catch {
    return null;
  }
}
function createInitialTranslationTask({ locale, id, skip, version = INITIAL_TRANSLATION_VERSION } = {}) {
  locale = canonicalLocale(locale);
  if (![1, INITIAL_TRANSLATION_VERSION].includes(version)) return null;
  const legacy = version === 1;
  const source = (legacy ? LEGACY_SOURCES : SOURCES)[locale];
  if (!source || typeof id !== "string" || !id) return null;
  const rule = legacy ? "PAST_SIMPLE" : "PRESENT_PERFECT";
  const variantId = legacy ? "irregular" : "negative";
  const level = legacy ? "A2" : "B1";
  return {
    taskType: 0,
    textToTranslate: source,
    textToTranslateOriginal: source,
    rules: [rule],
    hint: legacy ? "Past Simple: go \u2192 went." : "Present Perfect: have/has + never + past participle.",
    allowed: true,
    waitTimeSeconds: 0,
    ...skip !== void 0 && { skip },
    exercise: {
      id,
      focus: "grammar",
      rule,
      variantId,
      target: null,
      generationLevel: level,
      level,
      reason: "new",
      context: "",
      examples: [...legacy ? LEGACY_EXAMPLES : EXAMPLES],
      initialVersion: version
    }
  };
}
function getVerifiedInitialTranslationSample({ exercise: exercise2, source, locale } = {}) {
  if (![1, INITIAL_TRANSLATION_VERSION].includes(exercise2?.initialVersion) || exercise2.focus !== "grammar" || (exercise2.context || "") !== "" || typeof source !== "string") return null;
  const task = createInitialTranslationTask({ locale, id: exercise2.id, version: exercise2.initialVersion });
  if (!task || task.textToTranslate !== source.trim() || exercise2.rule !== task.exercise.rule || exercise2.variantId !== task.exercise.variantId || exercise2.generationLevel !== task.exercise.generationLevel) return null;
  return {
    rules: task.rules,
    variantId: task.exercise.variantId,
    text: task.textToTranslate,
    en: task.exercise.examples,
    hint: task.hint,
    context: "",
    exampleEvidence: task.exercise.examples.map((example) => ({
      grammarChecks: [{
        rule: task.exercise.rule,
        variantId: task.exercise.variantId,
        outcome: "correct",
        fragment: exercise2.initialVersion === 1 ? "went" : example.split(" to London")[0]
      }],
      usedWords: []
    }))
  };
}

// ../../shared/campaignExercises.mjs
var CAMPAIGN_EXERCISE_VERSION = 2;
var exercise = (id, source, examples, hint, feedback) => Object.freeze({
  id,
  source,
  locale: "uk-UA",
  examples: Object.freeze(examples),
  hint,
  feedback
});
var UKRAINIAN_EXERCISES = Object.freeze([
  exercise("toilet-paper", "\u0423 \u043D\u0430\u0441 \u0437\u0430\u043A\u0456\u043D\u0447\u0438\u0432\u0441\u044F \u0442\u0443\u0430\u043B\u0435\u0442\u043D\u0438\u0439 \u043F\u0430\u043F\u0456\u0440.", [
    "We've run out of toilet paper.",
    "We have run out of toilet paper.",
    "We're out of toilet paper.",
    "We are out of toilet paper.",
    "We ran out of toilet paper.",
    "There's no toilet paper left.",
    "There is no toilet paper left."
  ], "\u042F\u043A \u0441\u043A\u0430\u0437\u0430\u0442\u0438, \u0449\u043E \u0437\u0430\u043F\u0430\u0441 \u0447\u043E\u0433\u043E\u0441\u044C \u0437\u0430\u043A\u0456\u043D\u0447\u0438\u0432\u0441\u044F?", "Run out of \u2014 \u043A\u043E\u043B\u0438 \u0449\u043E\u0441\u044C \u0437\u0430\u043A\u0456\u043D\u0447\u0438\u043B\u043E\u0441\u044F. We\u2019re out of\u2026 \u0442\u0435\u0436 \u043F\u0440\u0438\u0440\u043E\u0434\u043D\u0438\u0439 \u0432\u0430\u0440\u0456\u0430\u043D\u0442."),
  exercise(
    "phone-battery",
    "\u0423 \u043C\u0435\u043D\u0435 \u0440\u043E\u0437\u0440\u044F\u0434\u0438\u0432\u0441\u044F \u0442\u0435\u043B\u0435\u0444\u043E\u043D.",
    [
      "My phone died.",
      "My phone's battery died.",
      "My phone battery died.",
      "My phone ran out of battery.",
      "My phone has run out of battery.",
      "My phone is out of battery.",
      "My phone is dead.",
      "My phone's dead.",
      "My phone's battery is dead.",
      "My phone has died."
    ],
    "\u0412 \u0430\u043D\u0433\u043B\u0456\u0439\u0441\u044C\u043A\u0456\u0439 \u043F\u0440\u043E \u0440\u043E\u0437\u0440\u044F\u0434\u0436\u0435\u043D\u0438\u0439 \u0442\u0435\u043B\u0435\u0444\u043E\u043D \u0447\u0430\u0441\u0442\u043E \u043A\u0430\u0436\u0443\u0442\u044C \u0442\u0430\u043A \u0441\u0430\u043C\u043E, \u044F\u043A \u043F\u0440\u043E \u0449\u043E\u0441\u044C, \u0449\u043E \u043F\u0435\u0440\u0435\u0441\u0442\u0430\u043B\u043E \u043F\u0440\u0430\u0446\u044E\u0432\u0430\u0442\u0438.",
    "My phone died \u2014 \u043F\u0440\u0438\u0440\u043E\u0434\u043D\u0438\u0439 \u043F\u043E\u0431\u0443\u0442\u043E\u0432\u0438\u0439 \u0441\u043F\u043E\u0441\u0456\u0431 \u0441\u043A\u0430\u0437\u0430\u0442\u0438, \u0449\u043E \u0442\u0435\u043B\u0435\u0444\u043E\u043D \u0440\u043E\u0437\u0440\u044F\u0434\u0438\u0432\u0441\u044F. \u0412\u0430\u0440\u0456\u0430\u043D\u0442 \u0456\u0437 ran out of battery \u0442\u0435\u0436 \u043F\u0456\u0434\u0445\u043E\u0434\u0438\u0442\u044C."
  ),
  exercise(
    "kettle",
    "\u041F\u043E\u0441\u0442\u0430\u0432 \u0447\u0430\u0439\u043D\u0438\u043A.",
    ["Put the kettle on.", "Put on the kettle."],
    "\u0419\u0434\u0435\u0442\u044C\u0441\u044F \u043F\u0440\u043E \u0442\u0435, \u0449\u043E\u0431 \u043F\u043E\u0447\u0430\u0442\u0438 \u043A\u0438\u043F\u2019\u044F\u0442\u0438\u0442\u0438 \u0432\u043E\u0434\u0443, \u0430 \u043D\u0435 \u043F\u0440\u043E\u0441\u0442\u043E \u043F\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u0438 \u043F\u0440\u0435\u0434\u043C\u0435\u0442 \u043D\u0430 \u043F\u043E\u0432\u0435\u0440\u0445\u043D\u044E.",
    "Put the kettle on \u043E\u0437\u043D\u0430\u0447\u0430\u0454 \u043F\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u0438 \u0447\u0430\u0439\u043D\u0438\u043A \u0433\u0440\u0456\u0442\u0438\u0441\u044F."
  ),
  exercise(
    "plant-windowsill",
    "\u041A\u0432\u0456\u0442\u043A\u0430 \u043D\u0430 \u043F\u0456\u0434\u0432\u0456\u043A\u043E\u043D\u043D\u0456.",
    [
      "The flower is on the windowsill.",
      "The plant is on the windowsill.",
      "There's a flower on the windowsill.",
      "There is a flower on the windowsill.",
      "There's a plant on the windowsill.",
      "There is a plant on the windowsill.",
      "The flower is on the window sill.",
      "The plant is on the window sill."
    ],
    "\u0412 \u0430\u043D\u0433\u043B\u0456\u0439\u0441\u044C\u043A\u043E\u043C\u0443 \u0440\u0435\u0447\u0435\u043D\u043D\u0456 \u043F\u043E\u0442\u0440\u0456\u0431\u043D\u0435 \u0434\u0456\u0454\u0441\u043B\u043E\u0432\u043E, \u043D\u0430\u0432\u0456\u0442\u044C \u044F\u043A\u0449\u043E \u0432 \u0443\u043A\u0440\u0430\u0457\u043D\u0441\u044C\u043A\u043E\u043C\u0443 \u0439\u043E\u0433\u043E \u043D\u0435\u043C\u0430\u0454.",
    "Windowsill \u2014 \u043F\u0456\u0434\u0432\u0456\u043A\u043E\u043D\u043D\u044F. \u0414\u043B\u044F \u043A\u0456\u043C\u043D\u0430\u0442\u043D\u043E\u0457 \u043A\u0432\u0456\u0442\u043A\u0438 \u0442\u0430\u043A\u043E\u0436 \u043F\u0440\u0438\u0440\u043E\u0434\u043D\u043E \u0441\u043A\u0430\u0437\u0430\u0442\u0438 plant."
  ),
  exercise("take-off-hat", "\u0417\u043D\u0456\u043C\u0438 \u0448\u0430\u043F\u043A\u0443.", [
    "Take off your hat.",
    "Take your hat off.",
    "Remove your hat.",
    "Take off your cap.",
    "Take your cap off.",
    "Remove your cap.",
    "Take off your beanie.",
    "Take your beanie off."
  ], "\u041F\u043E\u0434\u0443\u043C\u0430\u0439 \u043F\u0440\u043E \u0434\u0456\u0454\u0441\u043B\u043E\u0432\u043E, \u044F\u043A\u0438\u043C \u043E\u043F\u0438\u0441\u0443\u044E\u0442\u044C \u0437\u043D\u0456\u043C\u0430\u043D\u043D\u044F \u043E\u0434\u044F\u0433\u0443.", "Take off \u2014 \u0437\u043D\u0456\u043C\u0430\u0442\u0438 \u043E\u0434\u044F\u0433. \u041C\u043E\u0436\u043D\u0430 \u0441\u043A\u0430\u0437\u0430\u0442\u0438 \u0456 take off your hat, \u0456 take your hat off."),
  exercise(
    "queue",
    "\u042F \u0437\u0430 \u0442\u043E\u0431\u043E\u044E \u0432 \u0447\u0435\u0440\u0437\u0456.",
    [
      "I'm behind you in the queue.",
      "I am behind you in the queue.",
      "I'm behind you in line.",
      "I am behind you in line.",
      "I'm after you in the queue.",
      "I am after you in the queue."
    ],
    "\u0423 \u0431\u0440\u0438\u0442\u0430\u043D\u0441\u044C\u043A\u0456\u0439 \u0442\u0430 \u0430\u043C\u0435\u0440\u0438\u043A\u0430\u043D\u0441\u044C\u043A\u0456\u0439 \u0430\u043D\u0433\u043B\u0456\u0439\u0441\u044C\u043A\u0456\u0439 \u0434\u043B\u044F \u0447\u0435\u0440\u0433\u0438 \u0454 \u0440\u0456\u0437\u043D\u0456 \u043F\u043E\u0448\u0438\u0440\u0435\u043D\u0456 \u0441\u043B\u043E\u0432\u0430.",
    "In the queue \u2014 \u0431\u0440\u0438\u0442\u0430\u043D\u0441\u044C\u043A\u0438\u0439 \u0432\u0430\u0440\u0456\u0430\u043D\u0442, in line \u2014 \u0430\u043C\u0435\u0440\u0438\u043A\u0430\u043D\u0441\u044C\u043A\u0438\u0439. \u041E\u0431\u0438\u0434\u0432\u0430 \u043F\u0456\u0434\u0445\u043E\u0434\u044F\u0442\u044C."
  ),
  exercise("on-my-way", "\u042F \u0432\u0436\u0435 \u0432 \u0434\u043E\u0440\u043E\u0437\u0456.", [
    "I'm already on my way.",
    "I am already on my way.",
    "I'm on my way already.",
    "I am on my way already.",
    "I'm on my way.",
    "I am on my way."
  ], "\u0422\u0443\u0442 \u0434\u043E\u0440\u0435\u0447\u043D\u0438\u0439 \u0441\u0442\u0430\u043B\u0438\u0439 \u0432\u0438\u0440\u0430\u0437 \u0437\u0456 \u0441\u043B\u043E\u0432\u043E\u043C way.", "On my way \u043E\u0437\u043D\u0430\u0447\u0430\u0454, \u0449\u043E \u044F \u0432\u0436\u0435 \u0432\u0438\u0440\u0443\u0448\u0438\u043B\u0430 \u0430\u0431\u043E \u0432\u0438\u0440\u0443\u0448\u0438\u0432 \u0456 \u043F\u0440\u044F\u043C\u0443\u044E \u0434\u043E \u043C\u0456\u0441\u0446\u044F \u043F\u0440\u0438\u0437\u043D\u0430\u0447\u0435\u043D\u043D\u044F."),
  exercise("thanks-reminder", "\u0414\u043E\u0431\u0440\u0435, \u0449\u043E \u0442\u0438 \u043D\u0430\u0433\u0430\u0434\u0430\u0432.", [
    "I'm glad you reminded me.",
    "I am glad you reminded me.",
    "It's a good thing you reminded me.",
    "It is a good thing you reminded me.",
    "Good thing you reminded me.",
    "Thanks for reminding me.",
    "Thank you for reminding me.",
    "It's good that you reminded me."
  ], "\u041D\u0430\u0433\u0430\u0434\u0430\u0432 \u043A\u043E\u043C\u0443\u0441\u044C \u2014 reminded someone.", "\u041F\u0456\u0441\u043B\u044F remind \u0437\u0430\u0437\u0432\u0438\u0447\u0430\u0439 \u043D\u0430\u0437\u0438\u0432\u0430\u0454\u043C\u043E \u043B\u044E\u0434\u0438\u043D\u0443: you reminded me. Thanks for reminding me \u0442\u0435\u0436 \u043F\u0440\u0438\u0440\u043E\u0434\u043D\u043E \u043F\u0435\u0440\u0435\u0434\u0430\u0454 \u0446\u044E \u0434\u0443\u043C\u043A\u0443."),
  exercise("not-on-purpose", "\u042F \u043D\u0435 \u043D\u0430\u0432\u043C\u0438\u0441\u043D\u043E.", [
    "I didn't mean to.",
    "I did not mean to.",
    "I didn't do it on purpose.",
    "I did not do it on purpose.",
    "It wasn't on purpose.",
    "It was not on purpose.",
    "I didn't mean it.",
    "I did not mean it.",
    "I didn't do it intentionally.",
    "I did not do it intentionally.",
    "It was an accident."
  ], "\u041C\u043E\u0436\u043D\u0430 \u0441\u043A\u0430\u0437\u0430\u0442\u0438, \u0449\u043E \u0442\u0438 \u043D\u0435 \u043C\u0430\u043B\u0430 \u0430\u0431\u043E \u043D\u0435 \u043C\u0430\u0432 \u043D\u0430\u043C\u0456\u0440\u0443 \u0446\u0435 \u0440\u043E\u0431\u0438\u0442\u0438.", "I didn\u2019t mean to \u2014 \u043A\u043E\u0440\u043E\u0442\u043A\u0430 \u043F\u0440\u0438\u0440\u043E\u0434\u043D\u0430 \u0444\u0440\u0430\u0437\u0430. On purpose \u043E\u0437\u043D\u0430\u0447\u0430\u0454 \u043D\u0430\u0432\u043C\u0438\u0441\u043D\u043E."),
  exercise(
    "zip-jacket",
    "\u0417\u0430\u0441\u0442\u0435\u0431\u043D\u0438 \u043A\u0443\u0440\u0442\u043A\u0443.",
    [
      "Zip up your jacket.",
      "Zip your jacket up.",
      "Do up your jacket.",
      "Do your jacket up.",
      "Fasten your jacket.",
      "Button up your jacket.",
      "Button your jacket up."
    ],
    "\u0421\u043F\u043E\u0441\u0456\u0431 \u0437\u0430\u0441\u0442\u0456\u0431\u0430\u043D\u043D\u044F \u043C\u043E\u0436\u0435 \u0431\u0443\u0442\u0438 \u0440\u0456\u0437\u043D\u0438\u043C: \u0431\u043B\u0438\u0441\u043A\u0430\u0432\u043A\u0430 \u0430\u0431\u043E \u0491\u0443\u0434\u0437\u0438\u043A\u0438.",
    "Zip up \u2014 \u0437\u0430\u0441\u0442\u0435\u0431\u043D\u0443\u0442\u0438 \u043D\u0430 \u0431\u043B\u0438\u0441\u043A\u0430\u0432\u043A\u0443, button up \u2014 \u043D\u0430 \u0491\u0443\u0434\u0437\u0438\u043A\u0438. \u0423\u043A\u0440\u0430\u0457\u043D\u0441\u044C\u043A\u0435 \u0440\u0435\u0447\u0435\u043D\u043D\u044F \u043D\u0435 \u0443\u0442\u043E\u0447\u043D\u044E\u0454 \u0437\u0430\u0441\u0442\u0456\u0431\u043A\u0443, \u0442\u043E\u043C\u0443 \u043F\u0456\u0434\u0445\u043E\u0434\u044F\u0442\u044C \u043E\u0431\u0438\u0434\u0432\u0430 \u0432\u0430\u0440\u0456\u0430\u043D\u0442\u0438."
  ),
  exercise("lost-voice", "\u0423 \u043C\u0435\u043D\u0435 \u0441\u0456\u0432 \u0433\u043E\u043B\u043E\u0441.", [
    "I've lost my voice.",
    "I have lost my voice.",
    "I lost my voice.",
    "My voice is hoarse.",
    "I'm hoarse.",
    "I am hoarse."
  ], "\u0413\u043E\u043B\u043E\u0441 \u043C\u043E\u0436\u043D\u0430 \xAB\u0432\u0442\u0440\u0430\u0442\u0438\u0442\u0438\xBB, \u0430 \u043E\u0441\u0438\u043F\u043B\u0438\u0439 \u0433\u043E\u043B\u043E\u0441 \u043E\u043F\u0438\u0441\u0443\u044E\u0442\u044C \u0441\u043B\u043E\u0432\u043E\u043C hoarse.", "I\u2019ve lost my voice \u2014 \u0437\u0432\u0438\u0447\u043D\u0438\u0439 \u0432\u0438\u0440\u0430\u0437. \u042F\u043A\u0449\u043E \u0433\u043E\u043B\u043E\u0441 \u043B\u0438\u0448\u0435 \u043E\u0441\u0438\u043F, \u043F\u0440\u0438\u0440\u043E\u0434\u043D\u043E \u0441\u043A\u0430\u0437\u0430\u0442\u0438 my voice is hoarse."),
  exercise("sour-milk", "\u041C\u043E\u043B\u043E\u043A\u043E \u0441\u043A\u0438\u0441\u043B\u043E.", [
    "The milk has gone sour.",
    "The milk's gone sour.",
    "The milk went sour.",
    "The milk is sour.",
    "The milk has turned sour.",
    "The milk turned sour.",
    "The milk has gone off.",
    "The milk's gone off.",
    "The milk has spoiled.",
    "The milk is spoiled."
  ], "Sour \u043E\u0437\u043D\u0430\u0447\u0430\u0454 \u043A\u0438\u0441\u043B\u0438\u0439. \u041F\u043E\u0434\u0443\u043C\u0430\u0439, \u044F\u043A \u043E\u043F\u0438\u0441\u0430\u0442\u0438 \u0437\u043C\u0456\u043D\u0443 \u0441\u0442\u0430\u043D\u0443.", "Go sour \u0430\u0431\u043E turn sour \u2014 \u0441\u043A\u0438\u0441\u043D\u0443\u0442\u0438. Go off \u0442\u0430\u043A\u043E\u0436 \u0443\u0436\u0438\u0432\u0430\u044E\u0442\u044C \u043F\u0440\u043E \u0437\u0456\u043F\u0441\u043E\u0432\u0430\u043D\u0456 \u043F\u0440\u043E\u0434\u0443\u043A\u0442\u0438."),
  exercise("move-over", "\u041F\u043E\u0441\u0443\u043D\u044C\u0441\u044F \u0442\u0440\u043E\u0445\u0438.", [
    "Move over a little.",
    "Move over a bit.",
    "Move a little.",
    "Move a bit.",
    "Scoot over a little.",
    "Scoot over a bit.",
    "Could you move over a little?",
    "Can you move over a bit?"
  ], "\u041F\u043E\u043F\u0440\u043E\u0441\u0438 \u043B\u044E\u0434\u0438\u043D\u0443 \u0442\u0440\u043E\u0445\u0438 \u043F\u043E\u0441\u0443\u043D\u0443\u0442\u0438\u0441\u044F, \u0449\u043E\u0431 \u0437\u0432\u0456\u043B\u044C\u043D\u0438\u0442\u0438 \u043C\u0456\u0441\u0446\u0435.", "Move over \u2014 \u043F\u043E\u0441\u0443\u043D\u0443\u0442\u0438\u0441\u044F, \u0437\u0432\u0456\u043B\u044C\u043D\u044F\u044E\u0447\u0438 \u043C\u0456\u0441\u0446\u0435. A little \u0442\u0430 a bit \u043E\u0437\u043D\u0430\u0447\u0430\u044E\u0442\u044C \u0442\u0440\u043E\u0445\u0438."),
  exercise(
    "overslept",
    "\u042F \u043F\u0440\u043E\u0441\u043F\u0430\u043B\u0430.",
    ["I overslept.", "I've overslept.", "I have overslept."],
    "\u0404 \u043E\u043A\u0440\u0435\u043C\u0435 \u0434\u0456\u0454\u0441\u043B\u043E\u0432\u043E \u0434\u043B\u044F \u0441\u0438\u0442\u0443\u0430\u0446\u0456\u0457, \u043A\u043E\u043B\u0438 \u043F\u0440\u043E\u043A\u0438\u043D\u0443\u043B\u0430\u0441\u044F \u043F\u0456\u0437\u043D\u0456\u0448\u0435, \u043D\u0456\u0436 \u043F\u043E\u0442\u0440\u0456\u0431\u043D\u043E.",
    "Overslept \u2014 \u043C\u0438\u043D\u0443\u043B\u0430 \u0444\u043E\u0440\u043C\u0430 oversleep: \u043F\u0440\u043E\u0441\u043F\u0430\u0442\u0438, \u043F\u0440\u043E\u043A\u0438\u043D\u0443\u0442\u0438\u0441\u044F \u0437\u0430\u043F\u0456\u0437\u043D\u043E."
  ),
  exercise("water-boiled", "\u0412\u043E\u0434\u0430 \u0437\u0430\u043A\u0438\u043F\u0456\u043B\u0430.", [
    "The water has boiled.",
    "The water's boiled.",
    "The water is boiling.",
    "The water has come to a boil.",
    "The water came to a boil.",
    "The water has started boiling.",
    "The water started boiling."
  ], "Boil \u2014 \u043A\u0438\u043F\u0456\u0442\u0438. \u041C\u043E\u0436\u043D\u0430 \u043F\u0435\u0440\u0435\u0434\u0430\u0442\u0438 \u0456 \u043F\u043E\u0447\u0430\u0442\u043E\u043A \u043A\u0438\u043F\u0456\u043D\u043D\u044F, \u0456 \u0442\u0435\u043F\u0435\u0440\u0456\u0448\u043D\u0456\u0439 \u0440\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442.", "Come to a boil \u2014 \u0437\u0430\u043A\u0438\u043F\u0456\u0442\u0438. The water is boiling \u043F\u0440\u0438\u0440\u043E\u0434\u043D\u043E \u043E\u043F\u0438\u0441\u0443\u0454 \u0440\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442: \u0432\u043E\u0434\u0430 \u0432\u0436\u0435 \u043A\u0438\u043F\u0438\u0442\u044C."),
  exercise("mixed-up-days", "\u042F \u043F\u0435\u0440\u0435\u043F\u043B\u0443\u0442\u0430\u043B\u0430 \u0434\u043D\u0456.", [
    "I mixed up the days.",
    "I've mixed up the days.",
    "I have mixed up the days.",
    "I got the days mixed up.",
    "I've got the days mixed up.",
    "I have got the days mixed up.",
    "I got my days mixed up.",
    "I mixed the days up.",
    "I confused the days."
  ], "\u0422\u0443\u0442 \u043C\u043E\u0436\u043D\u0430 \u0432\u0438\u043A\u043E\u0440\u0438\u0441\u0442\u0430\u0442\u0438 \u0432\u0438\u0440\u0430\u0437, \u044F\u043A\u0438\u0439 \u0431\u0443\u043A\u0432\u0430\u043B\u044C\u043D\u043E \u043E\u0437\u043D\u0430\u0447\u0430\u0454 \u0437\u043C\u0456\u0448\u0430\u0442\u0438 \u0449\u043E\u0441\u044C \u043C\u0456\u0436 \u0441\u043E\u0431\u043E\u044E.", "Mix up \u2014 \u043F\u0435\u0440\u0435\u043F\u043B\u0443\u0442\u0430\u0442\u0438. I got the days mixed up \u2014 \u0449\u0435 \u043E\u0434\u0438\u043D \u043F\u0440\u0438\u0440\u043E\u0434\u043D\u0438\u0439 \u0432\u0430\u0440\u0456\u0430\u043D\u0442."),
  exercise("door-ajar", "\u0417\u0430\u043B\u0438\u0448 \u0434\u0432\u0435\u0440\u0456 \u043F\u0440\u043E\u0447\u0438\u043D\u0435\u043D\u0438\u043C\u0438.", [
    "Leave the door ajar.",
    "Leave the door slightly open.",
    "Leave the door a little open.",
    "Leave the door open a little.",
    "Leave the door open a crack.",
    "Leave the door cracked open.",
    "Leave the doors ajar."
  ], "\u0419\u0434\u0435\u0442\u044C\u0441\u044F \u043F\u0440\u043E \u0434\u0432\u0435\u0440\u0456, \u044F\u043A\u0456 \u0437\u0430\u043B\u0438\u0448\u0430\u044E\u0442\u044C \u0442\u0440\u043E\u0445\u0438 \u0432\u0456\u0434\u0447\u0438\u043D\u0435\u043D\u0438\u043C\u0438.", "Ajar \u043E\u0437\u043D\u0430\u0447\u0430\u0454 \u043F\u0440\u043E\u0447\u0438\u043D\u0435\u043D\u0438\u0439. \u0422\u0430\u043A\u043E\u0436 \u043C\u043E\u0436\u043D\u0430 \u0441\u043A\u0430\u0437\u0430\u0442\u0438 slightly open \u0430\u0431\u043E open a crack.")
]);
var localizedExercise = (baseId, language, locale, source, hint, feedback) => Object.freeze({
  ...UKRAINIAN_EXERCISES.find((item) => item.id === baseId),
  id: `${baseId}-${language}`,
  locale,
  source,
  hint,
  feedback
});
var CAMPAIGN_EXERCISES = Object.freeze([
  ...UKRAINIAN_EXERCISES,
  localizedExercise(
    "phone-battery",
    "ko",
    "ko-KR",
    "\uD734\uB300\uD3F0 \uBC30\uD130\uB9AC\uAC00 \uB2E4 \uB410\uC5B4\uC694.",
    "\uBC30\uD130\uB9AC\uAC00 \uB2E4 \uB41C \uD734\uB300\uD3F0\uC744 \uC601\uC5B4\uC5D0\uC11C\uB294 \uC791\uB3D9\uC744 \uBA48\uCD98 \uAC83\uCC98\uB7FC \uD45C\uD604\uD558\uAE30\uB3C4 \uD574\uC694.",
    "My phone died\uB294 \uD734\uB300\uD3F0 \uBC30\uD130\uB9AC\uAC00 \uB2E4 \uB410\uB2E4\uB294 \uB73B\uC73C\uB85C \uC790\uC8FC \uC4F0\uB294 \uC790\uC5F0\uC2A4\uB7EC\uC6B4 \uD45C\uD604\uC774\uC5D0\uC694. My phone ran out of battery\uB3C4 \uAC00\uB2A5\uD574\uC694."
  ),
  localizedExercise(
    "on-my-way",
    "ko",
    "ko-KR",
    "\uBC8C\uC368 \uAC00\uACE0 \uC788\uC5B4\uC694.",
    "way\uAC00 \uB4E4\uC5B4\uAC00\uB294 \uAD00\uC6A9 \uD45C\uD604\uC744 \uC0DD\uAC01\uD574 \uBCF4\uC138\uC694.",
    "On my way\uB294 \uBAA9\uC801\uC9C0\uB97C \uD5A5\uD574 \uAC00\uACE0 \uC788\uB2E4\uB294 \uB73B\uC774\uC5D0\uC694. I'm already on my way\uB77C\uACE0 \uD558\uBA74 \uC774\uBBF8 \uCD9C\uBC1C\uD574\uC11C \uAC00\uACE0 \uC788\uB2E4\uB294 \uC758\uBBF8\uC608\uC694."
  ),
  localizedExercise(
    "not-on-purpose",
    "es",
    "es-ES",
    "No lo hice a prop\xF3sito.",
    "Puedes decir que no ten\xEDas intenci\xF3n de hacerlo.",
    "I didn't mean to es una forma breve y natural de decirlo. On purpose significa a prop\xF3sito."
  ),
  localizedExercise(
    "thanks-reminder",
    "es",
    "es-ES",
    "Menos mal que me lo has recordado.",
    "Para decir que alguien te record\xF3 algo, usa reminded me.",
    "Despu\xE9s de remind suele indicarse la persona: you reminded me. Thanks for reminding me tambi\xE9n transmite esta idea de forma natural."
  ),
  localizedExercise(
    "kettle",
    "it",
    "it-IT",
    "Metti su il bollitore.",
    "Si tratta di iniziare a scaldare l'acqua, non soltanto di appoggiare un oggetto su una superficie.",
    "Put the kettle on significa mettere a scaldare il bollitore."
  ),
  localizedExercise(
    "queue",
    "it",
    "it-IT",
    "Sono dietro di te in fila.",
    "Nell'inglese britannico e in quello americano si usano parole diverse per indicare la fila.",
    "In the queue \xE8 la variante britannica, in line quella americana. Entrambe vanno bene."
  )
]);
var getCampaignExercise = (id) => CAMPAIGN_EXERCISES.find((item) => item.id === id) || null;
function getNextCampaignExercise(id) {
  const current = getCampaignExercise(id);
  if (!current) return null;
  const exercises = CAMPAIGN_EXERCISES.filter((item) => item.locale === current.locale);
  return exercises[(exercises.findIndex((item) => item.id === id) + 1) % exercises.length];
}
export {
  CAMPAIGN_EXERCISES,
  CAMPAIGN_EXERCISE_VERSION,
  CATALOGUE_LEVEL_FILTERS,
  GRAMMAR_MASTERY_VERSION,
  GRAMMAR_VARIANTS,
  GrammarRule,
  INITIAL_TRANSLATION_VERSION,
  LEVEL_RULES,
  RULE_LABELS,
  VOCABULARY_LEVEL_GUIDANCE,
  VOCABULARY_LEVEL_VERSION,
  addAnswer,
  averageAccuracyPercent,
  buildLocalVocabularySummary,
  buildVocabularyContext,
  canUseTranslationExercise,
  chooseTranslationTargets,
  clearPromoCode,
  correctLocalVocabularyTarget,
  createInitialTranslationTask,
  getAllAnswersCount,
  getAllStatistics,
  getAnswers,
  getCalibrationSettings,
  getCampaignExercise,
  getGrammarHintPolicy,
  getGrammarLevelSummary,
  getGrammarMasteries,
  getGrammarMastery,
  getGrammarVariant,
  getGrammarVariants,
  getLearnedRulesCount,
  getLocalVocabularyRecords,
  getLocalVocabularyWords,
  getMissingGrammarAnswers,
  getNextCampaignExercise,
  getOverallAccuracy,
  getPaymentIntent,
  getPdfDownloads,
  getPromoCode,
  getSeed,
  getVerifiedInitialTranslationSample,
  getVocabularyLevelMetadata,
  grammarAnswerMetadata,
  grammarVariantEvidenceFits,
  grammarVariantLabel,
  hasUnusedTargetPhrasalVerb,
  hasVocabularyLevelAssessment,
  inferUserLevel,
  isPhrasalVerbExercise,
  markLocalVocabularySynced,
  matchesCatalogueLevel,
  mergeGrammarHistory,
  mergeVocabularyWords,
  normalizeGrammarVariants,
  normalizeSentenceFormatting,
  normalizeTrainingTask,
  normalizeTranslationSample,
  normalizeVocabularyLevel,
  phrasalVerbs_default as phrasalVerbs,
  readTranslationPractice,
  recordObservedVocabulary,
  recordTranslationHelp,
  recordTranslationOutcome,
  recordTranslationShown,
  recordVocabularyPracticeOutcome,
  refreshVocabularyMetadata,
  repairGrammarAnswers,
  requestTranslationExercise,
  saveAnswers,
  saveLocalVocabularyCandidates,
  saveLocalVocabularyEvaluation,
  saveLocalVocabularyTranslations,
  saveSeed,
  saveVocabularySenseTranslations,
  setPaymentIntent,
  setPdfDownloads,
  setPromoCode,
  statusFor,
  syncWithServer,
  uuidv4,
  vocabularyExerciseInstruction,
  vocabularyLevelMetadata
};
