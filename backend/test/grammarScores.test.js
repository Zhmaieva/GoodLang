import assert from "node:assert/strict";
import {after, mock, test} from "node:test";
import {MongoClient} from "mongodb";
import {getAnswersSince, upsertAnswers} from "../database/repositories/scoresRepository.js";
import {getGrammarMastery} from "../../shared/grammarMastery.mjs";

const documents = new Map();
const collection = {
    initializeUnorderedBulkOp() {
        const pending = [];
        return {
            get length() {return pending.length;},
            find(filter) {
                return {upsert() {return this;}, updateOne(update) {pending.push({filter, update});}};
            },
            async execute() {
                for (const {filter, update} of pending) {
                    const key = `${filter.userId}:${filter.id}`;
                    const doc = documents.get(key) ?? {...filter, ...update.$setOnInsert};
                    Object.assign(doc, update.$set);
                    documents.set(key, doc);
                }
            },
        };
    },
    find({userId, updatedAt}) {
        return {async toArray() {
            return [...documents.values()].filter((doc) => doc.userId === userId && doc.updatedAt > updatedAt.$gt);
        }};
    },
};
mock.method(MongoClient.prototype, "connect", async function () {return this;});
mock.method(MongoClient.prototype, "db", () => ({collection: () => collection}));
after(() => mock.restoreAll());

const DAY = 86400000;
const start = Date.UTC(2026, 10, 1);
const answer = (id, day, score, extra = {}) => ({id: `score-${id}`, practiceId: id, rule: "PAST_SIMPLE", level: "A2",
    sentence: `Sentence ${id}`, score, date: new Date(start + day * DAY).toISOString(), assisted: false, ...extra});

test("score storage round-trips the sentence, exercise ID and assistance needed by grammar mastery", async () => {
    const answers = [answer("error", 0, 0), answer("hint", 1, 100, {assisted: true}),
        answer("first", 2, 100), answer("review", 16, 100)];
    await upsertAnswers("grammar-account", "device-one", answers, new Date(start + 17 * DAY));
    const restored = await getAnswersSince("grammar-account", 0);
    assert.equal(restored.length, 4);
    assert.equal(restored.find((item) => item.practiceId === "hint").assisted, true);
    assert.equal(restored.find((item) => item.practiceId === "first").sentence, "Sentence first");
    const mastery = getGrammarMastery({answers: restored});
    assert.equal(mastery.status, "learned");
    assert.equal(mastery.learnedAt, start + 2 * DAY);
    assert.equal(mastery.reviewedAt, start + 16 * DAY);
    assert.equal(mastery.dueAt, null);
});

test("an old client re-sending a score does not erase stored practice metadata or create another answer", async () => {
    const original = answer("hint-only", 0, 100, {assisted: true});
    await upsertAnswers("old-client-account", "device-one", [original], new Date(start));
    const {practiceId, sentence, assisted, ...oldShape} = original;
    await upsertAnswers("old-client-account", "old-device", [oldShape], new Date(start + DAY));
    const restored = await getAnswersSince("old-client-account", 0);
    assert.equal(restored.length, 1);
    assert.equal(restored[0].practiceId, practiceId);
    assert.equal(restored[0].sentence, sentence);
    assert.equal(restored[0].assisted, assisted);
    assert.equal(getGrammarMastery({answers: restored}).status, "not defined");
});

test("a newer synced mistake restarts a completed rule rather than its historical percentage keeping it learned", async () => {
    await upsertAnswers("reset-account", "device-one", [answer("first", 0, 100), answer("review", 14, 100)], new Date(start + 14 * DAY));
    await upsertAnswers("reset-account", "device-two", [answer("error", 20, 0)], new Date(start + 20 * DAY));
    const mastery = getGrammarMastery({answers: await getAnswersSince("reset-account", 0)});
    assert.equal(mastery.status, "needs practice");
    assert.equal(mastery.learnedAt, null);
    assert.equal(mastery.dueAt, start + 20 * DAY);
});
