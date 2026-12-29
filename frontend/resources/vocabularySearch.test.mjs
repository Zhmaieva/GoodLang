import test from 'node:test';
import assert from 'node:assert/strict';
import {matchesVocabularySearch} from './vocabularySearch.mjs';
const words = [
    {word:'call off', translation:'скасовувати', definition:'cancel a planned event'},
    {word:'picnic', translation:'пікнік', definition:'a meal eaten outside, often in a park'},
    {word:'cancel', translation:'скасовувати', definition:'stop a planned event'},
];
const search = query => words.filter(item => matchesVocabularySearch(item.word,item.translation,query)).map(item=>item.word);
test('partial searches use visible words and translations, not hidden definitions',()=>{
    assert.deepEqual(search('p'),['picnic']);
    assert.deepEqual(search('pa'),[]);
    assert.deepEqual(search('пік'),['picnic']);
    assert.deepEqual(search('СКАС'),['call off','cancel']);
    assert.deepEqual(search(' CALL   OFF '),['call off']);
    assert.deepEqual(search('  '),words.map(item=>item.word));
});
test('missing translations are safe and fields cannot join to create a match',()=>{
    assert.equal(matchesVocabularySearch('coffee',null,'cof'),true);
    assert.equal(matchesVocabularySearch('coffee',null,'кава'),false);
    assert.equal(matchesVocabularySearch('cold','кава','cold кава'),false);
});
