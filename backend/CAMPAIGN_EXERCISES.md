# Curated advertising exercises

Use `/try/<exercise-id>` as the ad destination. The source appears immediately from the bundled catalogue;
there is no generation, quality-review call, language picker, email form or required login screen before the
first answer. The existing background anonymous session supplies the authenticated API and normal free
practice limits. This is a new web route; deploy the frontend and backend before using production links.

| Exercise ID / URL suffix | Ukrainian source |
| --- | --- |
| `/try/toilet-paper` | У нас закінчився туалетний папір. |
| `/try/phone-battery` | У мене розрядився телефон. |
| `/try/kettle` | Постав чайник. |
| `/try/plant-windowsill` | Квітка на підвіконні. |
| `/try/take-off-hat` | Зніми шапку. |
| `/try/queue` | Я за тобою в черзі. |
| `/try/on-my-way` | Я вже в дорозі. |
| `/try/thanks-reminder` | Добре, що ти нагадав. |
| `/try/not-on-purpose` | Я не навмисно. |
| `/try/zip-jacket` | Застебни куртку. |
| `/try/lost-voice` | У мене сів голос. |
| `/try/sour-milk` | Молоко скисло. |
| `/try/move-over` | Посунься трохи. |
| `/try/overslept` | Я проспала. |
| `/try/water-boiled` | Вода закипіла. |
| `/try/mixed-up-days` | Я переплутала дні. |
| `/try/door-ajar` | Залиш двері прочиненими. |

For example, locally: `http://127.0.0.1:5173/try/phone-battery?utm_source=meta&utm_medium=paid_social&utm_campaign=phone`.
For production, replace the local origin with the deployed app origin. The web host must serve the SPA
entry HTML on `/try/*`, using the same fallback as `/trainer` and `/rule/*`.

## Localized advertising links

These IDs open directly in the indicated source language, regardless of browser language or saved preferences.
Hints, teaching notes and assessment explanations use that language too. UI controls remain English.
Publish both frontend and backend before using these links in ads.

| Market | Source | Production URL |
| --- | --- | --- |
| Korea | 휴대폰 배터리가 다 됐어요. | https://goodlang.app/try/phone-battery-ko |
| Korea | 벌써 가고 있어요. | https://goodlang.app/try/on-my-way-ko |
| Spain | No lo hice a propósito. | https://goodlang.app/try/not-on-purpose-es |
| Spain | Menos mal que me lo has recordado. | https://goodlang.app/try/thanks-reminder-es |
| Italy | Metti su il bollitore. | https://goodlang.app/try/kettle-it |
| Italy | Sono dietro di te in fila. | https://goodlang.app/try/queue-it |

`Try another sentence` cycles within the same source language. Continue defaults new learners to that
language; an existing saved language remains unchanged. Each localized ID has separate drafts, assessment
cache identity and purchase attribution. The original Ukrainian links retain their source and order.

## Content and checking

`shared/campaignExercises.mjs` contains stable IDs, localized sources, optional hints, accepted examples and
short teaching notes. There is deliberately no required grammar rule or target word. The examples include
natural alternatives (for example, both British `in the queue` and American `in line`, or either jacket
fastener). They are not an exhaustive whitelist.

`POST /translations/campaign` accepts only `{id, answer, version}`. Source, accepted examples, locale and exercise
identity always come from the server catalogue; browser-supplied source/examples/targets are ignored.
A stale catalogue version returns HTTP 409 before quota or model work, so an old page cannot be checked
against an updated sentence. Keep published ad IDs attached to their original source; use a new ID for a different creative.
Approved examples are checked locally using the existing conservative answer normalization: whitespace,
typographic apostrophes and one optional final period. Negation, internal punctuation and capitalization
are not discarded. Matching them makes no model call. Showing an example or another curated sentence
also makes no model call.

Other answers receive one combined meaning/grammar assessment with the existing evaluation model.
Any natural equivalent can be accepted. Completed correct/incorrect assessments and feedback use the
existing permanent shared assessment cache, keyed by catalogue version, exercise, exact answer, locale
and model. Duplicate in-flight checks share work within one process. Uncertainty, malformed judgments
and transport failures are retryable, not saved as completed assessments. Existing storage fallback and
per-account quota rules still apply. No dictionary enrichment or generation request is added to this flow.

Bump `CAMPAIGN_EXERCISE_VERSION` for source/example/teaching-note or campaign prompt/schema changes so
old drafts and cached judgments do not survive incompatible edits.

## Journey and measurement

The optional hint stays collapsed initially. After checking, the learner can retry with the draft intact or
continue to ordinary adaptive practice. Continue sets the exercise language only if no translation language has been
chosen already; an existing learner's language is preserved. The next ordinary exercise is generated or
reused by the normal trainer, after this explicit Continue action. Registration remains available through
the existing profile flow and never gates the trial.

Drafts/feedback are retained in session storage per exercise and catalogue version. The last 32 trial
outcomes are saved locally under `goodlang_campaign_practice_v1`. They are separate from grammar/vocabulary
mastery: a free translation has no hidden coverage target and must not falsely mark a grammar part learned.
These local trial records are not a new account-sync or server analytics database.

`Try another sentence` opens the next curated exercise. It and Continue preserve the URL query (including
UTM attribution). Unknown IDs show an unavailable screen with a link to the phone exercise, without AI.

The existing Meta integration receives consent-gated custom events:
`CampaignExerciseViewed`, `CampaignExerciseHintOpened`, `CampaignExerciseRevealed`,
`CampaignExerciseAnswered`, `CampaignExerciseContinued`. They include `exercise_id`; Answered also includes
meaning/grammar outcomes. No learner answer or feedback text is sent in these events. Tracking requires
the existing `VITE_META_PIXEL_ID` configuration, cookie consent and native tracking permission where
applicable; this change does not create/configure a Pixel or publish an ad. Existing GA route tracking
continues to honor its consent settings.

## Validation and release

Tests use stubbed model clients and temporary caches, never the application's API balance. Browser QA
mocks authentication, campaign checking and ordinary generation. Deploy both parts and restart the backend
for the new endpoint; the Expo web payload is rebuilt with the same exercise routes.
