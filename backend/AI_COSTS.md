# AI calls in the active trainer

| Operation | Model calls |
| --- | --- |
| Suitable generated exercise already in the shared sentence bank | 0 |
| New exercise | 1 generation + 1 quality review |
| Answer matches a server-approved example | 0 checking calls |
| Previously evaluated answer to the same trusted exercise content and target | 0 checking calls |
| New non-matching answer | 1 combined evaluation |
| Known dictionary sense, native translation and lexical level | 0 dictionary calls |
| Missing dictionary metadata | 1 nano request per batch of at most 24 missing senses |
| Quota exhausted or retired training route | 0 generation/evaluation calls |

The table counts application-level requests; provider SDK transport retries are outside these cache counters.
There is no paid prewarming on deployment. The banks fill during ordinary use.

## Shared dictionary

`core/vocabularyDictionary.js` stores headwords with separate English senses/aliases, native translations and
versioned lexical CEFR metadata. Different senses such as physical `lie` and telling an untruth remain distinct.
CEFR is shared across locales; switching native locale only needs the missing translation. The curated seed
in `shared/vocabularyDictionary.json` supplies common Ukrainian/Russian equivalents and existing calibrated
levels. Unknown metadata uses the existing nano translator once; it is not guessed from the exercise level.

The evaluator and quality reviewer receive existing dictionary senses. For a known sense they can return a
compact numeric `dictionarySense` reference instead of repeating definitions, translations and levels. The
server expands the reference and maps used words back to the requesting user's current vocabulary record IDs.
Only validated model results or the server seed enter the shared dictionary. Client-provided translations,
levels and local record IDs cannot populate another user's dictionary data. Existing lexical metadata is not
regenerated or rewritten on every use. The vocabulary metadata UI keeps its original practice history.

## Local confirmation and shared assessments

The generated exercise includes a content-bank key and its actual generation level. These are references,
not secrets: the server independently verifies the bank key, source, target rule/part or word sense, native
locale, level and context. It uses its own stored examples, not the browser's copy.

Local matching only normalizes whitespace, typographic apostrophes and one optional final period. Articles,
word order, internal punctuation, capitalization, question marks and negation are preserved. Other answers
are checked normally. Grammar part evidence is retained, so one correct `might` answer yields 1 of 2 tested
parts instead of incorrectly mastering `may` as well. Quality-review annotations retain confidently verified
incidental grammar and vocabulary uses without a second checking request. Missing annotations are never
invented; the verified target remains assessable.

The shared assessment cache keys include source, context, target and part/sense, answer, feedback locale,
cache version and model. They omit user IDs, exercise IDs, assistance and personal vocabulary IDs. Hints,
deduplication of practice results and all learning progress are applied separately by the existing per-user
recording flow. The evaluator's semantic input does not depend on a user's private word list. Personal record
IDs are attached only after retrieving the shared semantic result.

Transient failures, uncertain judgments and dictionary-target repairs are not cached as completed assessments.
Cache storage failures fall back to normal evaluation, and parallel identical requests within one backend
process share their in-flight work.

## Limits and retired paths

Access/quota is checked before preparing an exercise, selecting its generation model or sending any AI call.
Checking a completed answer still uses the existing account quota and marathon flow.

Trainer uses one combined `/translations/practice` assessment request. The old quick + coach + vocabulary
branch and its speculative backend continuation generation have been removed from the active flow.
`GET /translations/`, `/translations/quick`, and `/vocabulary/evaluate` return HTTP 410 without AI calls.
Old open clients should refresh. `/vocabulary/translations` handles only the requested native locale;
the obsolete `allLocales` flag no longer triggers automatic translation into all supported languages.
Standalone legacy helper exports remain for offline compatibility/tests, but current HTTP training routes
do not call them.

## Persistence and invalidation

The dictionary and assessment banks use MongoDB collections `good_lang_vocabulary_dictionary_v1` and
`good_lang_practice_assessments_v1`, with bounded in-memory/file fallback. Dictionary entries expire after
one year (10,000 headword keys); assessments after 14 days (3,000 keys). Local snapshots live under
`backend/.cache`, which is ignored by Git. MongoDB storage is shared across backend instances; in-flight
locks and word-update serialization are per process. As with the sentence bank, simultaneous cold misses
on separate processes may still result in an extra generation/metadata call.

- `AI_CACHE_DIR`: a writable snapshot directory; use a persistent volume in deployment.
- `AI_CACHE_MONGO=false`: disable MongoDB for dictionary/assessment banks. File and memory fallback remain.
- If unset, the MongoDB flag inherits `SENTENCE_CACHE_MONGO`.

Bump `VOCABULARY_DICTIONARY_VERSION` when dictionary semantics/lexical calibration change, and
`ASSESSMENT_CACHE_VERSION` when evaluation rules or response schema change. Sentence generation/quality
changes use `SENTENCE_CACHE_VERSION` (now 2). The API key is loaded lazily when a model request is actually
needed; reading existing dictionary data and confirming approved examples does not require an AI call.

All automated checks use stubbed model responses, temporary files and fake database boundaries. No test
spends the application's API balance.
