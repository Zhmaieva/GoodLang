import assert from 'node:assert/strict';
import {test} from 'node:test';
import {grammarLevelSummary} from './grammarLevel.mjs';

test('Grammar labels match catalogue bands and accuracy cannot promote or demote CEFR evidence', () => {
    for (const [level, label] of [['A1','Beginner'], ['A2','Beginner'], ['B1','Intermediate'], ['B2','Intermediate'], ['C1','Advanced'], ['C2','Advanced']]) {
        for (const accuracy of [0, 41, 86, 100]) {
            assert.deepEqual(grammarLevelSummary({level}, {accuracy, attemptsLeft: 0}),
                {cefrLevel: level, label, attemptsLeft: 0, isAssessing: false});
        }
    }
});
test('Grammar stays in calibration until enough sentences are checked and handles missing estimates', () => {
    assert.deepEqual(grammarLevelSummary({level: 'a1'}, {attemptsLeft: 7}),
        {cefrLevel: 'A1', label: 'Still assessing', attemptsLeft: 7, isAssessing: true});
    assert.equal(grammarLevelSummary({level: 'B2'}, {attemptsLeft: 1, accuracy: 100}).label, 'Still assessing');
    assert.equal(grammarLevelSummary({level: 'B2'}, {attemptsLeft: 0}).label, 'Intermediate');
    assert.equal(grammarLevelSummary({level: 'unknown'}).label, 'Still assessing');
});
