import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {storage} from '../src/services/storage.mjs';
import * as native from '../src/generated/learning.mjs';

// Exercise both shipped learning engines with identical histories and no network calls.
const dataUrl = source => `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const serviceUrl = new URL('../../web/src/services/dataService.js', import.meta.url);
const network = dataUrl('export async function callDataSyncApi(){throw Error("No network in level tests");}');
const source = (await readFile(serviceUrl, 'utf8')).replace(/from\s+"(\.[^"]+)"/g,
    (_, specifier) => `from "${specifier === './api.js' ? network : new URL(specifier, serviceUrl).href}"`);
const web = await import(dataUrl(source));
function browserStorage() {
    const values = new Map();
    globalThis.localStorage = {getItem: key => values.get(key) ?? null,
        setItem: (key, value) => values.set(key, String(value)), removeItem: key => values.delete(key)};
    globalThis.window = {localStorage};
    return values;
}

test('web and native infer the same Grammar level, label and remaining calibration from identical histories', async () => {
    for (const [cefrLevel, expected] of [['A1','Beginner'], ['A2','Beginner'], ['B1','Intermediate'], ['B2','Intermediate'], ['C1','Advanced']]) {
        const values = browserStorage();
        for (let index = 0; index < 8; index++) {
            web.addAnswer([1], [native.LEVEL_RULES[cefrLevel][index % Math.min(4, native.LEVEL_RULES[cefrLevel].length)]], cefrLevel,
                {now: Date.UTC(2026, 11, 1, 0, index), practiceId: `${cefrLevel}-${index}`});
        }
        await storage.hydrate({read: async () => JSON.stringify(Object.fromEntries(values)), write: async () => {}});
        assert.deepEqual(native.inferUserLevel(), web.inferUserLevel(), cefrLevel);
        assert.deepEqual(native.getGrammarLevelSummary(), web.getGrammarLevelSummary(), cefrLevel);
        assert.equal(web.getGrammarLevelSummary().cefrLevel, cefrLevel);
        assert.equal(web.getGrammarLevelSummary().label, expected);
        assert.equal(web.getGrammarLevelSummary().attemptsLeft, 0);
    }
});
test('new users and partial calibration stay assessing on both platforms', async () => {
    const values = browserStorage();
    for (let index = 0; index < 7; index++) {
        await storage.hydrate({read: async () => JSON.stringify(Object.fromEntries(values)), write: async () => {}});
        assert.deepEqual(native.getGrammarLevelSummary(), web.getGrammarLevelSummary());
        assert.equal(web.getGrammarLevelSummary().attemptsLeft, 7 - index);
        assert.equal(web.getGrammarLevelSummary().label, 'Still assessing');
        web.addAnswer([1], ['TO_BE'], 'A1', {now: Date.UTC(2026, 11, 2, 0, index), practiceId: `calibration-${index}`});
    }
});
