## Environment configuration

Backend credentials belong in `backend/.env`. The existing OpenAI key has been
moved there locally. For a fresh checkout, copy `backend/.env.example` to
`backend/.env` and fill in the credentials needed by your deployment.
The backend loads this file from any working directory, preserves system
environment variables, and also supports a working-directory `.env` as a fallback.

Frontend configuration belongs in `frontend/web/.env`; use
`frontend/web/.env.example` for a fresh checkout. Every `VITE_*` value is public
and gets embedded in the browser and native bundles.

API key inventory (values omitted):

| Key | Configuration | Where it is used |
| --- | --- | --- |
| OpenAI secret key | `backend/.env`: `OPENAI_API_KEY` | `backend/core/сore.js`; previously hardcoded |
| Stripe test publishable key | `frontend/web/.env`: `VITE_STRIPE_PUBLISHABLE_KEY` | Stripe checkout components and generated web/native bundles; already environment configured |

The Stripe secret key and webhook signing secret already use
`STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` from the backend environment;
no literal values for these were found in the source.

Local `.env` files and their variants are ignored by Git; commit only the empty
`.env.example` templates. Rotate the exposed OpenAI key and update
`backend/.env`: moving it does not remove it from existing Git history.

## Translation practice

Translation practice alternates between grammar and vocabulary only while a known word is due.
If the vocabulary queue is empty, grammar continues. Vocabulary targets come only from the learner's
saved words: confirmed mistakes are due immediately. One independent correct use of the same sense in
a new sentence marks the word "Learned" and schedules one final check 14 days later. A successful final
check ends the cycle; no further reviews are scheduled unless the learner makes a new word error.
There is no built-in starter-word pool or early-review fallback.
Only displaying a new exercise advances the sequence; retries and background generation do not.
Cached vocabulary exercises are revalidated against the current queue before display.
An incorrect word use puts the sense in "Needs practice" and restarts this cycle. Correct uses in grammar
exercises can both learn a word and complete its final review. Early correct uses still increment Attempts
but do not postpone the review. Overdue reviews retain "Learned" status and remain available until completed.
Revealed answers, word hints, valid synonyms leaving the word untested, and uncertain assessments do not
advance the cycle. Unassessed words without mistakes remain "In progress". Old learning histories are
reinterpreted under this policy without deleting events or resetting attempts. Grammar scheduling is separate.
The shared policy in
`shared/vocabularyMastery.mjs` is used by both the client and backend; synchronization
merges dated practice events instead of replacing another device's history.
The attempts counter includes confirmed uses of other words in an answer. Independently assessed
uses of the same sense advance the learning/review cycle, including during grammar exercises. Legacy word records and newer sense records are
reconciled by identity or a matching meaning/translation, retaining old counters and deduplicating
answer IDs. Different word senses remain separate. Missing localized sense translations are
filled once through the existing translation endpoint, using the sense definition as context.
Rejected translation exercises and the model's reason are saved as JSON lines in
`backend/logs/rejected-translations.jsonl` (override with `TRANSLATION_REJECTION_LOG_PATH`).
This log is ignored by Git and contains generated exercises, not learner answers.

## Server commands

sudo -i -u postgres psql

mongosh "mongodb://localhost:27017"

sudo systemctl restart mongod

cd ~/workspace/goodlang/backend

pm2 ls

htop

sudo vi /etc/nginx/nginx.conf

sudo systemctl restart nginx


Start pm2 process
`pm2 flush goodlang-server;pm2 delete goodlang-server;pm2 start ./server.js -i max --name 'goodlang-server' -- -p 3009`

`pm2 flush goodlang-app;pm2 delete goodlang-app;pm2 start npm -i max --name 'goodlang-app' -- run dev -- --host`

Start pm2 process in debug mode
`pm2 flush goodlang-server;pm2 delete goodlang-server;pm2 start ./server.js -i max --name 'goodlang-server' -- --debug -p 3009`
