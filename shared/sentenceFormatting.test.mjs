import assert from 'node:assert/strict';
import {test} from 'node:test';
import {normalizeSentenceFormatting as clean, normalizeTrainingTask, normalizeTranslationSample} from './sentenceFormatting.mjs';

test('standalone source and translation prefixes are removed without changing inner punctuation', () => {
    for (const prefix of ['— ', '– ', '― ', '- ', '  —  ', '\n— ']) {
        assert.equal(clean(prefix + 'Якщо я пізно лягаю, я погано сплю.'), 'Якщо я пізно лягаю, я погано сплю.');
        assert.equal(clean(prefix + 'If I go to bed late, I sleep badly.'), 'If I go to bed late, I sleep badly.');
        assert.equal(clean(prefix + 'Цей варіант — найкращий.'), 'Цей варіант — найкращий.');
    }
});
test('real multiline and inline dialogues, quotations, minus signs and hyphenated words remain unchanged', () => {
    for (const text of ['— Ти йдеш?\n— Так.', '— Ти йдеш? — Так.', '– Coming?\r\n– Yes.',
        '- Hello! - Hi!', '— 行きますか？ — はい。', '«— Я йду», — сказала вона.',
        'Я — вдома.', '-5 degrees', '- 5 + 2 = -3', '− 5', 'well-known', '—', '', null, undefined]) {
        assert.equal(clean(text), text);
    }
});
test('formatting repair preserves cached drafts, feedback, task IDs and receipts', () => {
    const task = {taskType: 0, textToTranslate: '— Я вдома.', textToTranslateOriginal: '— Я вдома.',
        draftAnswer: '— My own draft stays intact', feedbackState: {mode: 'next', assessment: {meaning: 'correct'}},
        exercise: {id: 'same-exercise', receiptKey: 'same-receipt', examples: ['— I am home.']}};
    const repaired = normalizeTrainingTask(task);
    assert.equal(repaired.textToTranslate, 'Я вдома.');assert.equal(repaired.textToTranslateOriginal, 'Я вдома.');
    assert.equal(repaired.exercise.examples[0], 'I am home.');assert.equal(repaired.draftAnswer, task.draftAnswer);
    assert.equal(repaired.feedbackState, task.feedbackState);assert.equal(repaired.exercise.id, task.exercise.id);
    assert.equal(repaired.exercise.receiptKey, task.exercise.receiptKey);
    assert.equal(normalizeTrainingTask(repaired), repaired);
    assert.equal(normalizeTrainingTask({...task, taskType: 1}).textToTranslate, task.textToTranslate);
});
test('cached example evidence follows harmless formatting repair and incomplete records do not crash', () => {
    const sample = normalizeTranslationSample({text: '— Я вдома.', en: ['— I am home.'], exampleEvidence: [{
        grammarChecks: [{fragment: '— I am home.'}], usedWords: [{fragment: 'home'}],
    }]});
    assert.equal(sample.exampleEvidence[0].grammarChecks[0].fragment, 'I am home.');
    assert.equal(sample.exampleEvidence[0].usedWords[0].fragment, 'home');
    assert.doesNotThrow(() => normalizeTranslationSample({text: '— Я вдома.', exampleEvidence: {}}));
    assert.doesNotThrow(() => normalizeTrainingTask({textToTranslate: '— Я вдома.', exercise: {examples: {}}}));
});
