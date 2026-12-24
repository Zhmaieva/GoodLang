# AI calls in the active trainer

| Operation | Model calls |
| --- | --- |
| First managed calibration task from the bundled initial catalogue | 0 |
| Suitable generated exercise already in the shared sentence bank | 0 |
| Newly generated exercise without an exact approved match in the sentence bank | 1 generation + 1 quality review |
| Generated exercise exactly matches an approved pair in the same sentence-bank target | 1 generation, 0 quality-review calls |
| Answer matches a server-approved example | 0 checking calls |
| Previously evaluated answer to the same trusted exercise content and target | 0 checking calls |
| New non-matching answer | 1 combined evaluation |
| Known dictionary sense, native translation and lexical level | 0 dictionary calls |
| Missing dictionary metadata | 1 nano request per batch of at most 24 missing senses |
| Quota exhausted or retired training route | 0 generation/evaluation calls |

The table counts application-level requests; provider SDK transport retries are outside these cache counters.
There is no paid prewarming on deployment. The banks fill during ordinary use.
The first calibration task is available from a reviewed, bundled catalogue in all supported source languages;
it renders before session creation or network work. The exact server-owned examples can be confirmed locally.
Regular history, grammar-part progress and quota checking still apply; subsequent exercises use the ordinary
adaptive queue. See [SENTENCE_CACHE.md](SENTENCE_CACHE.md) for proof binding and versioning.
Runtime model-budget SQL queries are deferred until an actual sentence-generation miss. A local sentence
bank hit is served without waiting for MongoDB connectivity.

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

## Exercise quality checks

After generation, the backend looks for an exact approved pair in the existing sentence bank. Source text,
every English answer and context must match within the same cache version, language, level, target and
grammar part or word sense. A match reuses stored target-use and grammar/vocabulary evidence without
another quality-review call. Changed or unknown pairs receive a fresh review. Corrected dictionary targets
continue through their own review rather than borrowing approval for a different target.
Review verdicts are not stored in a separate collection or local cache. Rejected or invalid pairs are not
delivered or added to the sentence bank. Approved evidence stays with the approved exercise and receipt.
Serving a suitable exercise directly from the bank still needs neither generation nor quality review.

The former `good_lang_translation_quality_v1` collection and local `translation_quality_v1.json` snapshot
and archive are no longer used. Deploying this change does not delete existing stored data.

## Local confirmation and shared assessments

Each delivered exercise now also carries `receiptKey`, a content-addressed reference to a server-stored,
quality-approved receipt in `exercise_receipts_v1`. Receipts bind the exact source, context, locale, target
and part/meaning, generation level, sentence-cache version and original server examples/evidence. They
omit user IDs, exercise IDs, personal record IDs, learner answers and feedback. Browser examples are not
trusted. This includes corrected dictionary targets that cannot join the shared generation pool. Receipt
lookup remains possible after the hot sentence pool has evicted the pair or the backend has restarted.

The generated exercise also includes a content-bank key and its actual generation level. These are references,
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
`good_lang_practice_assessments_v1`, with bounded in-memory/file fallback. Dictionary translations and
lexical metadata have no time-based expiry (10,000 headword keys), as do completed assessments and
feedback (3,000 keys). The assessment bank stores both correct answers and confirmed errors. Existing
compatible records remain reusable after their former annual dictionary or 14-day assessment expiry.
The receipt bank also has no time-based expiry and uses an append-only archive for local
persistence. Bounded hot pools do not prune their durable records. On first access, each permanent bank
removes its former `expiresAt_1` TTL index and unsets legacy
`expiresAt` fields. New records have no expiry field. Other cache collections retain their configured
expiry policies.
Local snapshots live under
`backend/.cache`, which is ignored by Git. MongoDB storage is shared across backend instances; in-flight
locks and word-update serialization are per process. As with the sentence bank, simultaneous cold misses
on separate processes may still result in an extra generation/metadata call.

- `AI_CACHE_DIR`: a writable snapshot directory; use a persistent volume in deployment.
- `AI_CACHE_MONGO=false`: disable MongoDB for dictionary, assessment and receipt banks. File and memory fallback remain.
- If unset, the MongoDB flag inherits `SENTENCE_CACHE_MONGO`.

Bump `VOCABULARY_DICTIONARY_VERSION` when dictionary semantics/lexical calibration change, and
`ASSESSMENT_CACHE_VERSION` when evaluation prompts, rules or response schema change. Change
`EXERCISE_RECEIPT_VERSION` when
receipt binding/schema changes. Sentence generation/quality changes use `SENTENCE_CACHE_VERSION` (now 2). The API key is loaded lazily when a model request is actually
needed; reading existing dictionary data and confirming approved examples does not require an AI call.

All automated checks use stubbed model responses, temporary files and fake database boundaries. No test
spends the application's API balance.

## Feedback latency and background persistence

Translation assessments return feedback as soon as the assessment is ready. The response reuses lexical metadata already present in the assessment, the warm server dictionary or the bundled seed; it does not wait for dictionary writes or storage lookups after assessment. Dictionary observations, assessment/dictionary cache persistence and marathon progress updates run as tracked background tasks. Hot cache values are immediately reusable, while durable writes retain their order and permanent lifetime. Local learner progress stays available immediately to select the next exercise.

Quota consumption and usage accounting still complete before an accepted response. Background cache writes retry transient failures; marathon updates are not blindly retried because advancing the next task is not idempotent. Failures are logged. SIGINT/SIGTERM stop new HTTP work, wait for in-flight requests and drain queued saves before closing the PDF browser, with a 60-second shutdown deadline. A forced process kill is not a durable job queue.


### Interactive assessment latency

Ordinary practice and campaign evaluation keep `OPENAI_EVALUATION_MODEL` (default
`gpt-5.5`) and now explicitly use low reasoning effort instead of medium.
`OPENAI_EVALUATION_REASONING_EFFORT=medium` (or `high`) can opt back into more
reasoning after a backend restart. Invalid values fall back to `low`. Generation
and independent sentence quality review are unchanged. Assessment prompts,
validation, quota handling and permanent cache identity are unchanged; previously
saved valid assessments remain reusable regardless of reasoning effort.

Each answer response includes `Server-Timing`, and the backend prints one
`[practice timing]` JSON line with millisecond durations for `quota_check`,
`assessment`, `sample_cache`, `dictionary`, `ai`, `quota_consume`, `usage` and
`total` where applicable. `assessment` includes its nested cache/dictionary/AI
work; do not sum overlapping stages. `path` distinguishes `approved_example`,
`cached_assessment` and `ai`. Model, effort, output token count and reasoning token
count are included when available. Source sentences, learner answers and account
identifiers are not logged. Errors still record elapsed stages.

These measurements begin inside the controller, after authentication. They do
not cover browser/network/authentication delays. If the browser takes much longer
than `total`, inspect those separately. SDK retry time, if any, is included in
`ai`. Lower effort is a latency tradeoff, not a measured latency guarantee or a
claim that quality is identical; local tests use fake AI responses and make no
paid API calls.


### Approved have contractions

The local example shortcut recognizes `I've`, `you've`, `we've` and `they've`
against their full `have` forms only when the server-verified example includes
independently approved Present Perfect or Present Perfect Continuous evidence
and a supported participle predicate follows the contraction. For example,
`They've already left` matches the approved `They have already left.` without
an AI request or assessment-cache lookup. This is intentionally conservative;
unsupported predicates, auxiliary ellipsis, ambiguous `'s`/`'d`, other tenses,
and unverified client examples keep the normal assessment path.

Grammar and vocabulary evidence is projected onto actual characters in the
learner's answer, including contractions, spacing and apostrophe style. No
source words are invented and unalignable evidence is omitted. Meaning, grammar
parts and vocabulary still receive the same approved credit. Persistent
assessment-cache keys and versions are unchanged; sentence, feedback and
vocabulary caches retain their permanent lifetime. This shortcut removes an AI
round trip for approved equivalents; it does not promise a fixed latency for
answers that still need model judgment.
