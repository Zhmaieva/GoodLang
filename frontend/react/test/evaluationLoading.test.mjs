import assert from 'node:assert/strict';
import test from 'node:test';
import {withMinimumEvaluationDuration} from '../../resources/animations/minimumEvaluationDuration.mjs';

test('a fast evaluation stays loading for at least one second', async t => {
    t.mock.timers.enable({apis: ['setTimeout']});
    let settled = false;
    const pending = withMinimumEvaluationDuration(() => Promise.resolve('assessment')).then(value => {settled = true; return value;});
    await Promise.resolve();
    t.mock.timers.tick(999);
    await Promise.resolve();
    assert.equal(settled, false);
    t.mock.timers.tick(1);
    assert.equal(await pending, 'assessment');
});

test('a slow evaluation has no additional delay after it finishes', async t => {
    t.mock.timers.enable({apis: ['setTimeout']});
    let finish, settled = false;
    const pending = withMinimumEvaluationDuration(() => new Promise(resolve => {finish = resolve;}))
        .then(value => {settled = true; return value;});
    t.mock.timers.tick(2000);
    await Promise.resolve();
    assert.equal(settled, false);
    finish('assessment');
    assert.equal(await pending, 'assessment');
});

test('an immediate failure also respects the minimum loading duration', async t => {
    t.mock.timers.enable({apis: ['setTimeout']});
    const failure = new Error('Evaluation failed');
    let settled = false;
    const pending = withMinimumEvaluationDuration(() => {throw failure;}).catch(error => {settled = true; return error;});
    t.mock.timers.tick(999);
    await Promise.resolve();
    assert.equal(settled, false);
    t.mock.timers.tick(1);
    assert.equal(await pending, failure);
});
